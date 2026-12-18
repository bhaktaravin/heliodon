import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DOME_RADIUS, SITE_HALF, SITE_SIZE, SITE_Y } from '../data/presets';
import type {
  CameraPreset,
  ExposureState,
  HeatmapData,
  LocationConfig,
  OverlayOptions,
  ProbePoint,
  SiteElement,
  SunPosition,
} from '../types';
import {
  buildElementObject,
  createMaterialLibrary,
  createProbePin,
  createSelectionBracket,
  disposeObjectGeometries,
  elementGeometrySignature,
  type BuiltElement,
  type MaterialLibrary,
  type ProbeHandle,
  type SelectionBracketHandle,
} from './models';
import {
  createAtmosphereState,
  createSkyDome,
  evaluateAtmosphere,
  type SkyDomeHandle,
} from './sky';
import { computeAnalemmaPoints, computeSolarArcSegments, computeSunPosition } from './solar';
import {
  COMPASS_RING_RATIO,
  createHeatmapTexture,
  createTextureLibrary,
  type TextureLibrary,
} from './textures';

export interface EngineCallbacks {
  onSelectElement: (id: string | null) => void;
  onDragStart: () => void;
  onElementMove: (id: string, x: number, z: number) => void;
  onProbeMove: (x: number, z: number, exitPlaceMode?: boolean) => void;
  onFirstFrame: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  perspective: { pos: [29, 25, 44], target: [0, -1.0, 1.5] },
  plan: { pos: [0, 68, 4.5], target: [0, 0, 2.0] },
  south: { pos: [0, 11, 52], target: [0, 2.2, 0] },
  east: { pos: [48, 22, 16], target: [0, 0, 1.5] },
};

// Reusable scratch helpers to prevent per-frame GC allocations
const _ndc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SITE_Y);
const _atmo = createAtmosphereState();
const _dummyMatrix = new THREE.Matrix4();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function clampToSite(val: number, snap: boolean): number {
  const limit = SITE_HALF - 0.8;
  const clamped = Math.max(-limit, Math.min(limit, val));
  if (snap) return Math.max(-limit, Math.min(limit, Math.round(clamped)));
  return Math.round(clamped * 20) / 20;
}

export class HeliodonEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private textures: TextureLibrary;
  private materials: MaterialLibrary;
  private sky: SkyDomeHandle;
  private fog: THREE.FogExp2;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;

  private compassMesh: THREE.Mesh;
  private compassMat: THREE.MeshBasicMaterial;
  private heatmapMesh: THREE.Mesh;
  private heatmapMat: THREE.MeshBasicMaterial;
  private heatmapTexture: THREE.CanvasTexture | null = null;

  private elementsRoot = new THREE.Group();
  private builtElements = new Map<string, BuiltElement>();
  private latestElements = new Map<string, SiteElement>();
  private hitMeshes: THREE.Mesh[] = [];
  private selectionBracket: SelectionBracketHandle;
  private probe: ProbeHandle;

  // Solar dome visualization groups & materials
  private solarRoot = new THREE.Group();
  private activeArcGroup = new THREE.Group();
  private solsticeGroup = new THREE.Group();
  private analemmaGroup = new THREE.Group();
  private hourBeads: THREE.InstancedMesh;
  private hourBeadGeo: THREE.SphereGeometry;
  private hourBeadMat: THREE.MeshStandardMaterial;
  private activeArcMat: THREE.MeshStandardMaterial;
  private juneArcMat: THREE.LineDashedMaterial;
  private eqArcMat: THREE.LineDashedMaterial;
  private decArcMat: THREE.LineDashedMaterial;
  private analemmaMat: THREE.LineBasicMaterial;
  private sunOrbGroup = new THREE.Group();
  private sunOrbMesh: THREE.Mesh;
  private sunOrbMat: THREE.MeshBasicMaterial;
  private sunGlowSprite: THREE.Sprite;
  private sunGlowMat: THREE.SpriteMaterial;
  private plumbLine: THREE.Line;
  private rayLine: THREE.Line;
  private horizonMarker: THREE.Mesh;
  private horizonMarkerMat: THREE.MeshBasicMaterial;

  private lastArcKey = '';
  private lastAnalemmaKey = '';
  private overlays: OverlayOptions = {
    showSolarArc: true,
    showSolstices: true,
    showAnalemma: false,
    showCompass: true,
  };

  // Interaction state
  private raycaster = new THREE.Raycaster();
  private selectedId: string | null = null;
  private snapToGrid = true;
  private probePlaceMode = false;
  private dragMode: 'none' | 'element' | 'probe' = 'none';
  private dragElementId: string | null = null;
  private dragOffsetX = 0;
  private dragOffsetZ = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerMoved = false;
  private lastHoverCheck = 0;
  private lastMoveEmit = 0;

  // On-demand render & smooth damping state
  private frameId = 0;
  private timerId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;
  private hasRenderedFirstFrame = false;
  private lastFrameTime = performance.now();
  private cameraGoal: CameraGoal | null = null;
  private resizeObserver: ResizeObserver;
  private maxAnisotropy: number;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    // Keep shadows active even on software WebGL (at lower cost) because cast shadows are the core simulator feature.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isSoftwareGl
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdbe5ee);
    this.fog = new THREE.FogExp2(0xdbe5ee, 0.0044);
    this.scene.fog = this.fog;

    // Studio environment map via PMREMGenerator for crisp glass and brushed-metal reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.48;
    roomEnv.dispose();
    pmrem.dispose();

    // Architectural perspective camera
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.25, 900);
    const initial = CAMERA_PRESETS.perspective;
    this.camera.position.set(...initial.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initial.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 125;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.minPolarAngle = 0.06;
    this.controls.update();

    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.addEventListener('change', this.handleControlsChange);

    // Procedural textures, PBR materials, and atmospheric sky dome
    this.textures = createTextureLibrary(this.maxAnisotropy);
    this.materials = createMaterialLibrary(this.textures);
    this.sky = createSkyDome(440);
    this.scene.add(this.sky.mesh);

    // Balanced 3-light rig (1 tight shadow caster for the sun + hemisphere sky/ground + subtle opposite fill)
    this.sunLight = new THREE.DirectionalLight(0xfff4e2, 2.5);
    this.sunLight.castShadow = true;
    const shadowSize = this.isSoftwareGl ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    const frustum = 35;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 145;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.038;
    this.sunLight.shadow.radius = this.isSoftwareGl ? 1.5 : 2.5;
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xc2dcf5, 0x85847d, 0.85);
    this.scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0xc8def4, 0.34);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    // Endless outer landscape + raised architectural site terrace + compass dial
    const { compassMesh, compassMat } = this.buildGroundAndSite();
    this.compassMesh = compassMesh;
    this.compassMat = compassMat;

    // Optional ground sun-hours heatmap overlay
    this.heatmapMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.heatmapMesh = new THREE.Mesh(new THREE.PlaneGeometry(41, 41), this.heatmapMat);
    this.heatmapMesh.rotation.x = -Math.PI / 2;
    this.heatmapMesh.position.y = SITE_Y + 0.022;
    this.heatmapMesh.visible = false;
    this.heatmapMesh.renderOrder = 2;
    this.scene.add(this.heatmapMesh);

    // Site structures, selection bracket, and exposure probe pin
    this.elementsRoot.position.y = SITE_Y;
    this.scene.add(this.elementsRoot);

    this.selectionBracket = createSelectionBracket();
    this.scene.add(this.selectionBracket.group);

    this.probe = createProbePin(this.materials.hitProxy);
    this.probe.group.position.y = SITE_Y;
    this.scene.add(this.probe.group);

    // Solar dome overlays
    this.solarRoot.position.y = SITE_Y;
    this.activeArcMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.32,
      metalness: 0.45,
    });
    this.juneArcMat = new THREE.LineDashedMaterial({
      color: 0xf59e0b,
      dashSize: 0.9,
      gapSize: 0.65,
      transparent: true,
      opacity: 0.55,
    });
    this.eqArcMat = new THREE.LineDashedMaterial({
      color: 0x334155,
      dashSize: 0.65,
      gapSize: 0.65,
      transparent: true,
      opacity: 0.42,
    });
    this.decArcMat = new THREE.LineDashedMaterial({
      color: 0x3b82f6,
      dashSize: 0.9,
      gapSize: 0.65,
      transparent: true,
      opacity: 0.58,
    });
    this.analemmaMat = new THREE.LineBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.85,
    });

    this.hourBeadGeo = new THREE.SphereGeometry(0.22, 12, 10);
    this.hourBeadMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.6,
    });
    this.hourBeads = new THREE.InstancedMesh(this.hourBeadGeo, this.hourBeadMat, 24);
    this.hourBeads.count = 0;
    this.hourBeads.frustumCulled = false;

    this.sunOrbMat = new THREE.MeshBasicMaterial({ color: 0xfff7dc, fog: false });
    this.sunOrbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 18), this.sunOrbMat);

    this.sunGlowMat = new THREE.SpriteMaterial({
      map: this.textures.sunGlow,
      color: 0xffd17a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunGlowSprite = new THREE.Sprite(this.sunGlowMat);
    this.sunGlowSprite.scale.set(5.6, 5.6, 1);

    const plumbGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const plumbMat = new THREE.LineDashedMaterial({
      color: 0xd97706,
      dashSize: 0.6,
      gapSize: 0.45,
      transparent: true,
      opacity: 0.65,
    });
    this.plumbLine = new THREE.Line(plumbGeo, plumbMat);

    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const rayMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
    });
    this.rayLine = new THREE.Line(rayGeo, rayMat);

    this.horizonMarkerMat = new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.horizonMarker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.5, 24), this.horizonMarkerMat);
    this.horizonMarker.rotation.x = -Math.PI / 2;
    this.horizonMarker.position.y = 0.04;

    this.sunOrbGroup.add(
      this.sunOrbMesh,
      this.sunGlowSprite,
      this.plumbLine,
      this.rayLine,
      this.horizonMarker,
    );

    this.solarRoot.add(
      this.activeArcGroup,
      this.hourBeads,
      this.solsticeGroup,
      this.analemmaGroup,
      this.sunOrbGroup,
    );
    this.scene.add(this.solarRoot);

    // Pre-warm shaders once on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind pointer, resize, and WebGL context events
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
  }

  private buildGroundAndSite(): { compassMesh: THREE.Mesh; compassMat: THREE.MeshBasicMaterial } {
    // Expansive outer terrain disc fading into horizon fog
    const outerGeo = new THREE.CircleGeometry(430, 72);
    const outerMat = new THREE.MeshStandardMaterial({
      map: this.textures.outerGround,
      roughness: 0.96,
      metalness: 0.0,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0;
    outer.receiveShadow = true;
    this.scene.add(outer);

    // Raised architectural concrete site pad curb
    const curbGeo = new THREE.BoxGeometry(SITE_SIZE + 0.5, SITE_Y, SITE_SIZE + 0.5);
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x8f969e,
      roughness: 0.9,
      metalness: 0.04,
    });
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.y = SITE_Y / 2;
    curb.receiveShadow = true;
    curb.castShadow = true;
    this.scene.add(curb);

    // Engraved drafting grid terrace top surface
    const padGeo = new THREE.PlaneGeometry(SITE_SIZE, SITE_SIZE);
    const padMat = new THREE.MeshStandardMaterial({
      map: this.textures.siteGrid,
      roughness: 0.9,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = SITE_Y + 0.004;
    pad.receiveShadow = true;
    this.scene.add(pad);

    // Calibrated circular azimuth compass dial aligned to DOME_RADIUS
    const dialSize = (DOME_RADIUS / COMPASS_RING_RATIO) * 2;
    const compassGeo = new THREE.PlaneGeometry(dialSize, dialSize);
    const compassMat = new THREE.MeshBasicMaterial({
      map: this.textures.compassDial,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const compassMesh = new THREE.Mesh(compassGeo, compassMat);
    compassMesh.rotation.x = -Math.PI / 2;
    compassMesh.position.y = 0.036;
    compassMesh.renderOrder = 2;
    this.scene.add(compassMesh);

    return { compassMesh, compassMat };
  }

  public syncElements(elements: SiteElement[], selectedId: string | null): void {
    this.selectedId = selectedId;
    const incomingIds = new Set<string>();
    this.latestElements.clear();

    for (const el of elements) {
      incomingIds.add(el.id);
      this.latestElements.set(el.id, el);
      const existing = this.builtElements.get(el.id);
      const sig = elementGeometrySignature(el);

      if (!existing || existing.signature !== sig) {
        if (existing) {
          this.elementsRoot.remove(existing.group);
          disposeObjectGeometries(existing.group);
        }
        const built = buildElementObject(el, this.materials);
        built.group.position.set(el.x, 0, el.z);
        built.group.rotation.y = THREE.MathUtils.degToRad(el.rotationDeg);
        this.elementsRoot.add(built.group);
        this.builtElements.set(el.id, built);
      } else {
        existing.group.position.set(el.x, 0, el.z);
        existing.group.rotation.y = THREE.MathUtils.degToRad(el.rotationDeg);
      }
    }

    for (const [id, built] of this.builtElements.entries()) {
      if (!incomingIds.has(id)) {
        this.elementsRoot.remove(built.group);
        disposeObjectGeometries(built.group);
        this.builtElements.delete(id);
      }
    }

    this.hitMeshes = Array.from(this.builtElements.values()).map((b) => b.hitMesh);
    this.selectionBracket.update(selectedId ? this.latestElements.get(selectedId) ?? null : null, SITE_Y);
    this.requestRender();
  }

  public syncProbe(probe: ProbePoint, state: ExposureState): void {
    this.probe.group.position.set(probe.x, SITE_Y, probe.z);
    if (state === 'sun') {
      this.probe.headMat.color.setHex(0xfbbf24);
      this.probe.headMat.emissive.setHex(0xd97706);
      this.probe.ringMat.color.setHex(0xf59e0b);
    } else if (state === 'shade') {
      this.probe.headMat.color.setHex(0x60a5fa);
      this.probe.headMat.emissive.setHex(0x2563eb);
      this.probe.ringMat.color.setHex(0x3b82f6);
    } else {
      this.probe.headMat.color.setHex(0x94a3b8);
      this.probe.headMat.emissive.setHex(0x334155);
      this.probe.ringMat.color.setHex(0x64748b);
    }
    this.requestRender();
  }

  public syncInteractionOptions(snapToGrid: boolean, probePlaceMode: boolean): void {
    this.snapToGrid = snapToGrid;
    this.probePlaceMode = probePlaceMode;
    this.renderer.domElement.style.cursor = probePlaceMode ? 'crosshair' : 'default';
  }

  public syncOverlays(overlays: OverlayOptions): void {
    this.overlays = { ...overlays };
    this.compassMesh.visible = overlays.showCompass;
    this.activeArcGroup.visible = overlays.showSolarArc;
    this.hourBeads.visible = overlays.showSolarArc;
    this.sunOrbGroup.visible = overlays.showSolarArc;
    this.solsticeGroup.visible = overlays.showSolstices;
    this.analemmaGroup.visible = overlays.showAnalemma;
    this.requestRender();
  }

  public syncHeatmap(data: HeatmapData | null): void {
    if (this.heatmapTexture) {
      this.heatmapTexture.dispose();
      this.heatmapTexture = null;
    }
    if (!data) {
      this.heatmapMat.map = null;
      this.heatmapMesh.visible = false;
      this.requestRender();
      return;
    }
    this.heatmapTexture = createHeatmapTexture(data, this.maxAnisotropy);
    this.heatmapMat.map = this.heatmapTexture;
    this.heatmapMat.needsUpdate = true;
    const span = data.halfExtent * 2;
    this.heatmapMesh.scale.set(span / 41, span / 41, 1);
    this.heatmapMesh.visible = true;
    this.requestRender();
  }

  public syncSun(
    location: LocationConfig,
    dayOfYear: number,
    minutes: number,
    sun: SunPosition,
  ): void {
    // Update atmospheric lighting & sky dome
    evaluateAtmosphere(sun.altitudeDeg, _atmo);
    _sunDir.set(sun.vector.x, sun.vector.y, sun.vector.z).normalize();

    this.fog.color.copy(_atmo.fog);
    (this.scene.background as THREE.Color).copy(_atmo.horizon);
    this.scene.environmentIntensity = _atmo.envIntensity;
    this.sky.update(_atmo, _sunDir);

    const lightDist = 62;
    this.sunLight.position.set(
      _sunDir.x * lightDist,
      Math.max(1.5, _sunDir.y * lightDist),
      _sunDir.z * lightDist,
    );
    this.sunLight.color.copy(_atmo.sunColor);
    this.sunLight.intensity = _atmo.sunIntensity;
    this.sunLight.castShadow = sun.altitudeDeg > 0.25;

    this.hemiLight.color.copy(_atmo.hemiSky);
    this.hemiLight.groundColor.copy(_atmo.hemiGround);
    this.hemiLight.intensity = _atmo.hemiIntensity;

    this.fillLight.color.copy(_atmo.fillColor);
    this.fillLight.intensity = _atmo.fillIntensity;
    this.fillLight.position.set(-_sunDir.x * 38, 28, -_sunDir.z * 38);

    this.compassMat.opacity = _atmo.compassOpacity;

    // Position active sun orb, plumb line, and directional ray
    const sx = _sunDir.x * DOME_RADIUS;
    const sy = _sunDir.y * DOME_RADIUS;
    const sz = _sunDir.z * DOME_RADIUS;
    const horizLen = Math.hypot(_sunDir.x, _sunDir.z);
    const hx = horizLen > 1e-4 ? (_sunDir.x / horizLen) * DOME_RADIUS : 0;
    const hz = horizLen > 1e-4 ? (_sunDir.z / horizLen) * DOME_RADIUS : -DOME_RADIUS;

    if (sun.isAboveHorizon) {
      this.sunOrbMesh.visible = true;
      this.sunGlowSprite.visible = true;
      this.plumbLine.visible = true;
      this.rayLine.visible = true;
      this.horizonMarker.visible = true;

      this.sunOrbMesh.position.set(sx, sy, sz);
      this.sunOrbMat.color.copy(_atmo.sunColor).lerp(new THREE.Color(0xffffff), 0.35);
      this.sunGlowSprite.position.set(sx, sy, sz);
      this.sunGlowMat.color.copy(_atmo.glowColor);
      this.sunGlowMat.opacity = 0.5 + _atmo.glowStrength * 0.65;

      const pAttr = this.plumbLine.geometry.attributes.position as THREE.BufferAttribute;
      pAttr.setXYZ(0, sx, sy, sz);
      pAttr.setXYZ(1, sx, 0.04, sz);
      pAttr.needsUpdate = true;
      this.plumbLine.computeLineDistances();

      const rAttr = this.rayLine.geometry.attributes.position as THREE.BufferAttribute;
      rAttr.setXYZ(0, 0, 0.08, 0);
      rAttr.setXYZ(1, sx, sy, sz);
      rAttr.needsUpdate = true;

      this.horizonMarker.position.set(sx, 0.04, sz);
      this.horizonMarkerMat.opacity = 0.88;
    } else {
      this.sunOrbMesh.visible = false;
      this.sunGlowSprite.visible = false;
      this.plumbLine.visible = false;
      this.rayLine.visible = false;
      this.horizonMarker.visible = sun.altitudeDeg > -12;
      this.horizonMarker.position.set(hx, 0.04, hz);
      this.horizonMarkerMat.opacity = 0.42;
    }

    // Rebuild solar arcs only when location or date changes
    const arcKey = `${location.latitude.toFixed(4)}|${location.longitude.toFixed(4)}|${location.utcOffset}|${dayOfYear}`;
    if (arcKey !== this.lastArcKey) {
      this.lastArcKey = arcKey;
      this.rebuildSolarArcs(location, dayOfYear);
    }

    // Rebuild analemma when visible and time/location changes
    if (this.overlays.showAnalemma) {
      const roundedMin = Math.round(minutes / 5) * 5;
      const anaKey = `${location.latitude.toFixed(3)}|${location.longitude.toFixed(3)}|${location.utcOffset}|${roundedMin}`;
      if (anaKey !== this.lastAnalemmaKey) {
        this.lastAnalemmaKey = anaKey;
        this.rebuildAnalemma(location, roundedMin);
      }
    }

    this.requestRender();
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObjectGeometries(child);
    }
  }

  private rebuildSolarArcs(location: LocationConfig, dayOfYear: number): void {
    this.clearGroup(this.activeArcGroup);
    const activeSegs = computeSolarArcSegments(location, dayOfYear, DOME_RADIUS, 10);
    for (const seg of activeSegs) {
      if (seg.length < 3) continue;
      const pts = seg.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, Math.max(24, seg.length * 2), 0.095, 7, false);
      const mesh = new THREE.Mesh(tubeGeo, this.activeArcMat);
      this.activeArcGroup.add(mesh);
    }

    // Hourly brass tick beads along the current day's path
    let beadIdx = 0;
    for (let hour = 0; hour < 24; hour++) {
      const pos = computeSunPosition(location, dayOfYear, hour * 60);
      if (pos.altitudeDeg > 0.6 && beadIdx < 24) {
        _dummyMatrix.makeTranslation(
          pos.vector.x * DOME_RADIUS,
          pos.vector.y * DOME_RADIUS,
          pos.vector.z * DOME_RADIUS,
        );
        this.hourBeads.setMatrixAt(beadIdx, _dummyMatrix);
        beadIdx++;
      }
    }
    this.hourBeads.count = beadIdx;
    this.hourBeads.instanceMatrix.needsUpdate = true;

    // Seasonal reference arcs (June solstice, equinox, December solstice)
    this.clearGroup(this.solsticeGroup);
    const refs: Array<{ day: number; mat: THREE.LineDashedMaterial }> = [
      { day: 172, mat: this.juneArcMat },
      { day: 79, mat: this.eqArcMat },
      { day: 355, mat: this.decArcMat },
    ];
    for (const ref of refs) {
      const segs = computeSolarArcSegments(location, ref.day, DOME_RADIUS, 14);
      for (const seg of segs) {
        const pts = seg.map((p) => new THREE.Vector3(p.x, p.y, p.z));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, ref.mat);
        line.computeLineDistances();
        this.solsticeGroup.add(line);
      }
    }
  }

  private rebuildAnalemma(location: LocationConfig, minutes: number): void {
    this.clearGroup(this.analemmaGroup);
    const pts = computeAnalemmaPoints(location, minutes, DOME_RADIUS, 5);
    if (pts.length < 3) return;

    // Split if the analemma dips below the horizon
    const segments: THREE.Vector3[][] = [];
    let current: THREE.Vector3[] = [];
    for (const p of pts) {
      const v = new THREE.Vector3(p.x, p.y, p.z);
      if (current.length > 0 && current[current.length - 1].distanceTo(v) > 8) {
        if (current.length >= 2) segments.push(current);
        current = [v];
      } else {
        current.push(v);
      }
    }
    if (current.length >= 2) segments.push(current);

    for (const seg of segments) {
      const geo = new THREE.BufferGeometry().setFromPoints(seg);
      const line = new THREE.Line(geo, this.analemmaMat);
      this.analemmaGroup.add(line);
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    this.cameraGoal = {
      position: new THREE.Vector3(...cfg.pos),
      target: new THREE.Vector3(...cfg.target),
    };
    this.requestRender();
  }

  public exportPngDataUrl(): string {
    // Render synchronously immediately prior to capture so the drawing buffer is populated
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private updateNdc(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.disposed) return;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.pointerMoved = false;

    if (this.probePlaceMode) return;

    this.updateNdc(event);
    this.raycaster.setFromCamera(_ndc, this.camera);

    const targets = [this.probe.hitMesh, ...this.hitMeshes];
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return;

    const first = hits[0].object;
    if (!this.raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) return;

    if (first.userData.isProbe) {
      this.dragMode = 'probe';
      this.dragOffsetX = this.probe.group.position.x - _hitPoint.x;
      this.dragOffsetZ = this.probe.group.position.z - _hitPoint.z;
      this.controls.enabled = false;
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    const hitId = first.userData.elementId as string | undefined;
    if (hitId && hitId === this.selectedId) {
      const built = this.builtElements.get(hitId);
      if (built) {
        this.dragMode = 'element';
        this.dragElementId = hitId;
        this.dragOffsetX = built.group.position.x - _hitPoint.x;
        this.dragOffsetZ = built.group.position.z - _hitPoint.z;
        this.controls.enabled = false;
        this.renderer.domElement.style.cursor = 'grabbing';
        this.callbacks.onDragStart();
      }
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.disposed) return;
    const dx = event.clientX - this.pointerDownX;
    const dy = event.clientY - this.pointerDownY;
    if (dx * dx + dy * dy > 25) {
      this.pointerMoved = true;
    }

    if (this.dragMode !== 'none') {
      this.updateNdc(event);
      this.raycaster.setFromCamera(_ndc, this.camera);
      if (!this.raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) return;

      const nx = clampToSite(_hitPoint.x + this.dragOffsetX, this.snapToGrid);
      const nz = clampToSite(_hitPoint.z + this.dragOffsetZ, this.snapToGrid);
      const now = performance.now();

      if (this.dragMode === 'probe') {
        this.probe.group.position.set(nx, SITE_Y, nz);
        this.requestRender();
        if (now - this.lastMoveEmit > 32) {
          this.lastMoveEmit = now;
          this.callbacks.onProbeMove(nx, nz, false);
        }
      } else if (this.dragMode === 'element' && this.dragElementId) {
        const built = this.builtElements.get(this.dragElementId);
        const data = this.latestElements.get(this.dragElementId);
        if (built && data) {
          built.group.position.set(nx, 0, nz);
          this.selectionBracket.group.position.set(nx, SITE_Y + 0.045, nz);
          this.requestRender();
          if (now - this.lastMoveEmit > 32) {
            this.lastMoveEmit = now;
            this.callbacks.onElementMove(this.dragElementId, nx, nz);
          }
        }
      }
      return;
    }

    // Throttled hover cursor feedback
    if (this.probePlaceMode || event.target !== this.renderer.domElement) return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 50) return;
    this.lastHoverCheck = now;

    this.updateNdc(event);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObjects([this.probe.hitMesh, ...this.hitMeshes], false);
    if (hits.length === 0) {
      this.renderer.domElement.style.cursor = 'default';
      return;
    }
    const obj = hits[0].object;
    if (obj.userData.isProbe || obj.userData.elementId === this.selectedId) {
      this.renderer.domElement.style.cursor = 'grab';
    } else {
      this.renderer.domElement.style.cursor = 'pointer';
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.disposed) return;

    if (this.dragMode !== 'none') {
      const mode = this.dragMode;
      const elId = this.dragElementId;
      this.dragMode = 'none';
      this.dragElementId = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = this.probePlaceMode ? 'crosshair' : 'grab';

      if (mode === 'probe') {
        this.callbacks.onProbeMove(this.probe.group.position.x, this.probe.group.position.z, false);
      } else if (mode === 'element' && elId) {
        const built = this.builtElements.get(elId);
        if (built) {
          this.callbacks.onElementMove(elId, built.group.position.x, built.group.position.z);
        }
      }
      return;
    }

    if (this.pointerMoved || event.target !== this.renderer.domElement || event.button !== 0) return;

    this.updateNdc(event);
    this.raycaster.setFromCamera(_ndc, this.camera);

    if (this.probePlaceMode) {
      if (this.raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
        const nx = clampToSite(_hitPoint.x, this.snapToGrid);
        const nz = clampToSite(_hitPoint.z, this.snapToGrid);
        this.callbacks.onProbeMove(nx, nz, true);
      }
      return;
    }

    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.elementId as string | undefined;
      this.callbacks.onSelectElement(hitId ?? null);
    } else {
      this.callbacks.onSelectElement(null);
    }
  };

  private handleControlsStart = (): void => {
    // Cancel scripted camera transition immediately so it never fights manual orbiting
    this.cameraGoal = null;
  };

  private handleControlsChange = (): void => {
    this.requestRender();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.timerId);
    this.renderBusy = false;
    this.callbacks.onContextLost();
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextRestored();
    this.requestRender();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timerId = window.setTimeout(cb, 80);
        }
      };
      this.timerId = window.setTimeout(poll, 5);
    } else {
      this.timerId = window.setTimeout(cb, 80);
    }
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;

      const now = performance.now();
      const delta = Math.min(0.1, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      let needsFollowUp = false;

      if (this.cameraGoal) {
        const lambda = this.isSoftwareGl ? 14 : 7.0;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.cameraGoal.position.x, lambda, delta);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.cameraGoal.position.y, lambda, delta);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.cameraGoal.position.z, lambda, delta);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.cameraGoal.target.x, lambda, delta);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.cameraGoal.target.y, lambda, delta);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.cameraGoal.target.z, lambda, delta);

        const posDist = this.camera.position.distanceTo(this.cameraGoal.position);
        const tgtDist = this.controls.target.distanceTo(this.cameraGoal.target);
        if (posDist < 0.06 && tgtDist < 0.06) {
          this.camera.position.copy(this.cameraGoal.position);
          this.controls.target.copy(this.cameraGoal.target);
          this.cameraGoal = null;
        } else {
          needsFollowUp = true;
        }
      }

      if (this.controls.update()) {
        needsFollowUp = true;
      }

      this.renderer.render(this.scene, this.camera);

      if (!this.hasRenderedFirstFrame) {
        this.hasRenderedFirstFrame = true;
        this.callbacks.onFirstFrame();
      }

      const done = () => {
        this.renderBusy = false;
        if (!this.disposed && (this.renderDirty || needsFollowUp)) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.timerId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.removeEventListener('change', this.handleControlsChange);
    this.controls.dispose();

    for (const built of this.builtElements.values()) {
      disposeObjectGeometries(built.group);
    }
    this.builtElements.clear();

    this.clearGroup(this.activeArcGroup);
    this.clearGroup(this.solsticeGroup);
    this.clearGroup(this.analemmaGroup);

    this.hourBeadGeo.dispose();
    this.hourBeadMat.dispose();
    this.activeArcMat.dispose();
    this.juneArcMat.dispose();
    this.eqArcMat.dispose();
    this.decArcMat.dispose();
    this.analemmaMat.dispose();
    this.sunOrbMesh.geometry.dispose();
    this.sunOrbMat.dispose();
    this.sunGlowMat.dispose();
    this.plumbLine.geometry.dispose();
    (this.plumbLine.material as THREE.Material).dispose();
    this.rayLine.geometry.dispose();
    (this.rayLine.material as THREE.Material).dispose();
    this.horizonMarker.geometry.dispose();
    this.horizonMarkerMat.dispose();

    if (this.heatmapTexture) this.heatmapTexture.dispose();
    this.heatmapMesh.geometry.dispose();
    this.heatmapMat.dispose();

    this.probe.dispose();
    this.selectionBracket.dispose();
    this.sky.dispose();
    this.materials.dispose();
    this.textures.dispose();
    this.envRenderTarget.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
