import * as THREE from 'three';
import type { FinishId, SiteElement } from '../types';
import {
  getCypressTiers,
  getDeciduousLobes,
  getGableDimensions,
  getPergolaLayout,
} from './shapes';
import type { TextureLibrary } from './textures';

export interface MaterialLibrary {
  finishes: Record<FinishId, THREE.MeshStandardMaterial>;
  plinth: THREE.MeshStandardMaterial;
  coping: THREE.MeshStandardMaterial;
  roofMembrane: THREE.MeshStandardMaterial;
  roofMetal: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  bark: THREE.MeshStandardMaterial;
  foliageDeciduous: THREE.MeshStandardMaterial[];
  foliageCypress: THREE.MeshStandardMaterial[];
  contactShadow: THREE.MeshBasicMaterial;
  hitProxy: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(textures: TextureLibrary): MaterialLibrary {
  const finishes: Record<FinishId, THREE.MeshStandardMaterial> = {
    plaster: new THREE.MeshStandardMaterial({
      map: textures.finishes.plaster,
      roughness: 0.9,
      metalness: 0.0,
    }),
    concrete: new THREE.MeshStandardMaterial({
      map: textures.finishes.concrete,
      roughness: 0.86,
      metalness: 0.02,
    }),
    limestone: new THREE.MeshStandardMaterial({
      map: textures.finishes.limestone,
      roughness: 0.88,
      metalness: 0.0,
    }),
    slate: new THREE.MeshStandardMaterial({
      map: textures.finishes.slate,
      roughness: 0.82,
      metalness: 0.06,
    }),
    cedar: new THREE.MeshStandardMaterial({
      map: textures.finishes.cedar,
      roughness: 0.78,
      metalness: 0.0,
    }),
  };

  const plinth = new THREE.MeshStandardMaterial({
    color: 0x7d848c,
    roughness: 0.94,
    metalness: 0.02,
  });

  const coping = new THREE.MeshStandardMaterial({
    color: 0x454d56,
    roughness: 0.44,
    metalness: 0.58,
  });

  const roofMembrane = new THREE.MeshStandardMaterial({
    color: 0x676f78,
    roughness: 0.96,
    metalness: 0.0,
  });

  const roofMetal = new THREE.MeshStandardMaterial({
    map: textures.roof,
    roughness: 0.42,
    metalness: 0.64,
  });

  const metalDark = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    roughness: 0.32,
    metalness: 0.78,
  });

  // Reflective architectural glazing (no multi-pass transmission so software WebGL stays crisp & fast)
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x2e455c,
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.9,
    envMapIntensity: 1.35,
  });

  const bark = new THREE.MeshStandardMaterial({
    color: 0x625347,
    roughness: 0.95,
    metalness: 0.0,
  });

  const foliageDeciduous = [
    new THREE.MeshStandardMaterial({ color: 0x6e8562, roughness: 0.86, metalness: 0.0, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x5f7655, roughness: 0.88, metalness: 0.0, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x7b906c, roughness: 0.84, metalness: 0.0, flatShading: true }),
  ];

  const foliageCypress = [
    new THREE.MeshStandardMaterial({ color: 0x445e4b, roughness: 0.86, metalness: 0.0, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x3b5241, roughness: 0.88, metalness: 0.0, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x4f6955, roughness: 0.84, metalness: 0.0, flatShading: true }),
  ];

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const hitProxy = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  return {
    finishes,
    plinth,
    coping,
    roofMembrane,
    roofMetal,
    metalDark,
    glass,
    bark,
    foliageDeciduous,
    foliageCypress,
    contactShadow,
    hitProxy,
    dispose: () => {
      Object.values(finishes).forEach((m) => m.dispose());
      plinth.dispose();
      coping.dispose();
      roofMembrane.dispose();
      roofMetal.dispose();
      metalDark.dispose();
      glass.dispose();
      bark.dispose();
      foliageDeciduous.forEach((m) => m.dispose());
      foliageCypress.forEach((m) => m.dispose());
      contactShadow.dispose();
      hitProxy.dispose();
    },
  };
}

function addShadowMesh(
  parent: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function addFacadeWindows(
  group: THREE.Group,
  mats: MaterialLibrary,
  span: number,
  minY: number,
  maxY: number,
  offset: number,
  axis: 'z' | 'x',
  sign: 1 | -1,
): void {
  const usableH = maxY - minY;
  if (span < 2.2 || usableH < 1.6) return;

  const floors = Math.max(1, Math.min(7, Math.floor((usableH + 0.35) / 3.05)));
  const floorH = usableH / floors;
  const winH = Math.min(1.65, floorH * 0.56);
  const cols = Math.max(1, Math.min(8, Math.floor((span - 0.9) / 2.25)));
  const bayW = (span - 1.1) / cols;
  const winW = Math.min(1.35, bayW * 0.62);
  if (winW < 0.45 || winH < 0.55) return;

  const frameGeo = new THREE.BoxGeometry(winW + 0.14, winH + 0.14, 0.05);
  const paneGeo = new THREE.BoxGeometry(winW, winH, 0.02);
  const sillGeo = new THREE.BoxGeometry(winW + 0.24, 0.07, 0.12);

  for (let f = 0; f < floors; f++) {
    const wy = minY + (f + 0.54) * floorH;
    for (let c = 0; c < cols; c++) {
      const along = -span / 2 + 0.55 + (c + 0.5) * bayW;
      const winGroup = new THREE.Group();
      const frame = new THREE.Mesh(frameGeo, mats.metalDark);
      const pane = new THREE.Mesh(paneGeo, mats.glass);
      pane.position.z = 0.024;
      const sill = new THREE.Mesh(sillGeo, mats.plinth);
      sill.position.set(0, -(winH / 2 + 0.07), 0.04);
      sill.castShadow = true;
      winGroup.add(frame, pane, sill);

      if (axis === 'z') {
        winGroup.position.set(along, wy, sign * (offset + 0.015));
        if (sign < 0) winGroup.rotation.y = Math.PI;
      } else {
        winGroup.position.set(sign * (offset + 0.015), wy, along);
        winGroup.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      group.add(winGroup);
    }
  }
}

function buildFlatBuilding(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const plinthH = 0.24;
  const parapetH = 0.34;
  const bodyH = Math.max(1.2, h - plinthH - parapetH * 0.45);
  const wallMat = mats.finishes[el.finish];

  // 1. Recessed concrete plinth
  addShadowMesh(g, new THREE.BoxGeometry(w - 0.12, plinthH, d - 0.12), mats.plinth, 0, plinthH / 2, 0);

  // 2. Primary architectural volume
  addShadowMesh(g, new THREE.BoxGeometry(w, bodyH, d), wallMat, 0, plinthH + bodyH / 2, 0);

  // 3. Recessed roof deck membrane
  const roofDeckY = h - parapetH;
  addShadowMesh(
    g,
    new THREE.BoxGeometry(Math.max(0.4, w - 0.36), 0.14, Math.max(0.4, d - 0.36)),
    mats.roofMembrane,
    0,
    roofDeckY,
    0,
    false,
    true,
  );

  // 4. Four perimeter parapet walls with dark metal coping
  const rimT = 0.24;
  const rimY = h - parapetH / 2;
  addShadowMesh(g, new THREE.BoxGeometry(w + 0.1, parapetH, rimT), mats.coping, 0, rimY, d / 2 - rimT / 2 + 0.03);
  addShadowMesh(g, new THREE.BoxGeometry(w + 0.1, parapetH, rimT), mats.coping, 0, rimY, -(d / 2 - rimT / 2 + 0.03));
  addShadowMesh(
    g,
    new THREE.BoxGeometry(rimT, parapetH, Math.max(0.2, d - rimT * 2 + 0.06)),
    mats.coping,
    w / 2 - rimT / 2 + 0.03,
    rimY,
    0,
  );
  addShadowMesh(
    g,
    new THREE.BoxGeometry(rimT, parapetH, Math.max(0.2, d - rimT * 2 + 0.06)),
    mats.coping,
    -(w / 2 - rimT / 2 + 0.03),
    rimY,
    0,
  );

  // 5. Glazed window bays on all four facades
  const winMin = plinthH + 0.25;
  const winMax = h - parapetH - 0.25;
  addFacadeWindows(g, mats, w, winMin, winMax, d / 2, 'z', 1);
  addFacadeWindows(g, mats, w, winMin, winMax, d / 2, 'z', -1);
  addFacadeWindows(g, mats, d, winMin, winMax, w / 2, 'x', 1);
  addFacadeWindows(g, mats, d, winMin, winMax, w / 2, 'x', -1);

  // 6. Low architectural skylight monitor on larger pavilions
  if (w >= 4.8 && d >= 4.0 && h >= 3.8) {
    const sw = Math.min(3.6, w * 0.28);
    const sd = Math.min(2.2, d * 0.3);
    const sh = 0.28;
    const sx = -w * 0.14;
    addShadowMesh(g, new THREE.BoxGeometry(sw, sh, sd), mats.coping, sx, roofDeckY + sh / 2 + 0.05, 0);
    addShadowMesh(
      g,
      new THREE.BoxGeometry(sw - 0.18, 0.04, sd - 0.18),
      mats.glass,
      sx,
      roofDeckY + sh + 0.06,
      0,
      false,
      false,
    );
  }

  return g;
}

function buildGableHouse(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const dims = getGableDimensions(h);
  const plinthH = 0.26;
  const wallMat = mats.finishes[el.finish];

  // 1. Foundation plinth
  addShadowMesh(g, new THREE.BoxGeometry(w - 0.08, plinthH, d - 0.08), mats.plinth, 0, plinthH / 2, 0);

  // 2. Extruded pentagonal gable body (ridge along local X)
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, plinthH);
  shape.lineTo(d / 2, plinthH);
  shape.lineTo(d / 2, dims.eaveHeight);
  shape.lineTo(0, dims.ridgeHeight - 0.06);
  shape.lineTo(-d / 2, dims.eaveHeight);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: w,
    bevelEnabled: false,
  });
  bodyGeo.translate(0, 0, -w / 2);
  bodyGeo.rotateY(Math.PI / 2);
  const uv = bodyGeo.attributes.uv;
  if (uv) {
    const scale = 1 / Math.max(4, Math.max(w, d, h));
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
    }
    uv.needsUpdate = true;
  }
  addShadowMesh(g, bodyGeo, wallMat, 0, 0, 0);

  // 3. Dual pitched overhanging standing-seam roof planes
  const rise = dims.ridgeHeight - dims.eaveHeight;
  const run = d / 2 + dims.overhangZ;
  const slopeAngle = Math.atan2(rise, d / 2);
  const slopeLen = Math.hypot(run, Math.tan(slopeAngle) * run) + 0.14;
  const roofSpanX = w + dims.overhangX * 2;
  const slabThick = 0.18;

  for (const side of [-1, 1] as const) {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(roofSpanX, slabThick, slopeLen),
      mats.roofMetal,
    );
    const midRun = (run - 0.08) * 0.5;
    const midY = dims.ridgeHeight - midRun * Math.tan(slopeAngle) + slabThick * 0.35;
    slab.position.set(0, midY, side * midRun);
    slab.rotation.x = side * slopeAngle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  }

  // 4. Metal ridge cap beam
  addShadowMesh(
    g,
    new THREE.BoxGeometry(roofSpanX + 0.08, 0.14, 0.24),
    mats.metalDark,
    0,
    dims.ridgeHeight + 0.08,
    0,
  );

  // 5. Offset chimney stack with flue cap
  if (w >= 4.5 && d >= 4.0) {
    const cx = w * 0.26;
    const cz = -d * 0.18;
    const ch = rise * 0.55 + 0.85;
    addShadowMesh(g, new THREE.BoxGeometry(0.62, ch, 0.62), mats.plinth, cx, dims.eaveHeight + ch / 2, cz);
    addShadowMesh(g, new THREE.BoxGeometry(0.76, 0.09, 0.76), mats.metalDark, cx, dims.eaveHeight + ch + 0.04, cz);
  }

  // 6. Facade windows on eaves and gable ends
  addFacadeWindows(g, mats, w, plinthH + 0.2, dims.eaveHeight - 0.22, d / 2, 'z', 1);
  addFacadeWindows(g, mats, w, plinthH + 0.2, dims.eaveHeight - 0.22, d / 2, 'z', -1);
  addFacadeWindows(g, mats, d, plinthH + 0.2, dims.eaveHeight - 0.25, w / 2, 'x', 1);
  addFacadeWindows(g, mats, d, plinthH + 0.2, dims.eaveHeight - 0.25, w / 2, 'x', -1);

  return g;
}

function buildPergola(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const p = getPergolaLayout(w, d, h);
  const woodMat = mats.finishes[el.finish];
  const postH = h - p.slatHeight;

  // 1. Anchored steel/concrete pier footings & 4 vertical posts
  const pierGeo = new THREE.BoxGeometry(p.postSize + 0.1, 0.14, p.postSize + 0.1);
  const postGeo = new THREE.BoxGeometry(p.postSize, postH, p.postSize);
  for (const off of p.postOffsets) {
    addShadowMesh(g, pierGeo, mats.metalDark, off.x, 0.07, off.z);
    addShadowMesh(g, postGeo, woodMat, off.x, postH / 2, off.z);
  }

  // 2. Twin longitudinal carry beams
  const beamY = postH - p.beamHeight / 2;
  const insetZ = Math.abs(p.postOffsets[0].z);
  const beamGeo = new THREE.BoxGeometry(w, p.beamHeight, p.beamWidth);
  addShadowMesh(g, beamGeo, woodMat, 0, beamY, -insetZ);
  addShadowMesh(g, beamGeo, woodMat, 0, beamY, insetZ);

  // 3. Overhead shade louvers (real striped shadow casting)
  const slatGeo = new THREE.BoxGeometry(p.slatWidth, p.slatHeight, d);
  for (const sx of p.slatXs) {
    addShadowMesh(g, slatGeo, woodMat, sx, p.slatYCenter, 0);
  }

  // 4. Slender perimeter tie-bars at front & back edges of slats
  const tieGeo = new THREE.BoxGeometry(w, 0.08, 0.07);
  addShadowMesh(g, tieGeo, mats.metalDark, 0, p.slatYCenter, d / 2 - 0.16);
  addShadowMesh(g, tieGeo, mats.metalDark, 0, p.slatYCenter, -(d / 2 - 0.16));

  return g;
}

function buildWall(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const footingH = 0.12;
  const capH = 0.11;
  const wallH = Math.max(0.4, h - footingH - capH);
  const wallMat = mats.finishes[el.finish];

  // 1. Concrete strip footing
  addShadowMesh(g, new THREE.BoxGeometry(w + 0.16, footingH, d + 0.18), mats.plinth, 0, footingH / 2, 0);

  // 2. Primary blade wall
  addShadowMesh(g, new THREE.BoxGeometry(w, wallH, d), wallMat, 0, footingH + wallH / 2, 0);

  // 3. Overhanging coping cap
  addShadowMesh(g, new THREE.BoxGeometry(w + 0.14, capH, d + 0.16), mats.coping, 0, h - capH / 2, 0);

  // 4. Structural end piers and periodic pilasters on longer walls
  const piers = w > 5.5 ? Math.max(3, Math.floor(w / 4.2) + 1) : 2;
  const pierGeo = new THREE.BoxGeometry(0.28, wallH, d + 0.1);
  for (let i = 0; i < piers; i++) {
    const px = -w / 2 + (i / (piers - 1)) * w;
    addShadowMesh(g, pierGeo, wallMat, px, footingH + wallH / 2, 0);
  }

  return g;
}

function buildDeciduousTree(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const baseR = Math.min(w, d) * 0.095;
  const trunkH = h * 0.48;

  // 1. Root flare collar & tapered bark trunk
  addShadowMesh(
    g,
    new THREE.CylinderGeometry(baseR * 0.85, baseR * 1.45, Math.min(0.65, h * 0.08), 8),
    mats.bark,
    0,
    Math.min(0.65, h * 0.08) / 2,
    0,
  );
  addShadowMesh(
    g,
    new THREE.CylinderGeometry(baseR * 0.56, baseR * 0.92, trunkH, 8),
    mats.bark,
    0,
    trunkH / 2,
    0,
  );

  // 2. Three angled scaffold branches reaching into the crown
  const branchLen = h * 0.24;
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    const branch = new THREE.Mesh(
      new THREE.CylinderGeometry(baseR * 0.26, baseR * 0.45, branchLen, 6),
      mats.bark,
    );
    branch.position.set(Math.cos(angle) * baseR * 1.4, trunkH * 0.88, Math.sin(angle) * baseR * 1.4);
    branch.rotation.z = -Math.cos(angle) * 0.55;
    branch.rotation.x = Math.sin(angle) * 0.55;
    branch.castShadow = true;
    branch.receiveShadow = true;
    g.add(branch);
  }

  // 3. Multi-lobed architectural foliage clusters (matching exposure.ts)
  const lobes = getDeciduousLobes(w, d, h);
  const sphereGeo = new THREE.IcosahedronGeometry(1, 2);
  for (const lobe of lobes) {
    const mesh = new THREE.Mesh(sphereGeo, mats.foliageDeciduous[lobe.shadeIndex]);
    mesh.position.set(lobe.x, lobe.y, lobe.z);
    mesh.scale.set(lobe.rx, lobe.ry, lobe.rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  return g;
}

function buildCypressTree(el: SiteElement, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, height: h } = el;
  const baseR = Math.min(w, d) * 0.12;
  const trunkH = h * 0.22;

  // 1. Short visible bark trunk
  addShadowMesh(
    g,
    new THREE.CylinderGeometry(baseR * 0.72, baseR * 1.15, trunkH, 7),
    mats.bark,
    0,
    trunkH / 2,
    0,
  );

  // 2. Stacked tapering fluted foliage tiers
  const tiers = getCypressTiers(w, d, h);
  for (const tier of tiers) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(tier.radiusTop, tier.radiusBottom, tier.height, 9),
      mats.foliageCypress[tier.shadeIndex],
    );
    mesh.position.y = tier.yBottom + tier.height / 2;
    mesh.rotation.y = tier.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  return g;
}

export interface BuiltElement {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  signature: string;
}

export function elementGeometrySignature(el: SiteElement): string {
  return `${el.kind}|${el.width}|${el.depth}|${el.height}|${el.finish}`;
}

export function buildElementObject(el: SiteElement, mats: MaterialLibrary): BuiltElement {
  let inner: THREE.Group;
  switch (el.kind) {
    case 'flat-building':
      inner = buildFlatBuilding(el, mats);
      break;
    case 'gable-house':
      inner = buildGableHouse(el, mats);
      break;
    case 'pergola':
      inner = buildPergola(el, mats);
      break;
    case 'wall':
      inner = buildWall(el, mats);
      break;
    case 'tree-deciduous':
      inner = buildDeciduousTree(el, mats);
      break;
    case 'tree-cypress':
      inner = buildCypressTree(el, mats);
      break;
  }

  const group = new THREE.Group();
  group.userData.elementId = el.id;
  group.add(inner);

  // Soft radial contact shadow decal grounding the model to the site terrace
  const padScale = el.kind === 'wall' ? 1.06 : 1.26;
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(1.1, el.width * padScale), Math.max(0.9, el.depth * padScale)),
    mats.contactShadow,
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.012;
  shadowPlane.renderOrder = 1;
  group.add(shadowPlane);

  // Invisible simplified bounding box used exclusively for fast raycast picking
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.8, el.width), Math.max(0.8, el.height), Math.max(0.8, el.depth)),
    mats.hitProxy,
  );
  hitMesh.position.y = Math.max(0.8, el.height) / 2;
  hitMesh.userData.elementId = el.id;
  group.add(hitMesh);

  return { group, hitMesh, signature: elementGeometrySignature(el) };
}

export function disposeObjectGeometries(root: THREE.Object3D): void {
  const disposed = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo && !disposed.has(geo)) {
        disposed.add(geo);
        geo.dispose();
      }
    }
  });
}

export interface ProbeHandle {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  headMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createProbePin(hitProxyMat: THREE.MeshBasicMaterial): ProbeHandle {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7de,
    roughness: 0.25,
    metalness: 0.88,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.5,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    roughness: 0.22,
    metalness: 0.15,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.08, 24), baseMat);
  base.position.y = 0.04;
  base.castShadow = true;
  group.add(base);

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.68, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.028;
  ring.renderOrder = 3;
  group.add(ring);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 1.85, 12), steelMat);
  mast.position.y = 0.96;
  mast.castShadow = true;
  group.add(mast);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 16), steelMat);
  collar.position.y = 0.28;
  group.add(collar);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 16), headMat);
  head.position.y = 1.98;
  group.add(head);

  const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.4, 12), hitProxyMat);
  hitMesh.position.y = 1.2;
  hitMesh.userData.isProbe = true;
  group.add(hitMesh);

  return {
    group,
    hitMesh,
    headMat,
    ringMat,
    dispose: () => {
      disposeObjectGeometries(group);
      steelMat.dispose();
      baseMat.dispose();
      headMat.dispose();
      ringMat.dispose();
    },
  };
}

export interface SelectionBracketHandle {
  group: THREE.Group;
  update: (el: SiteElement | null, siteY: number) => void;
  dispose: () => void;
}

export function createSelectionBracket(): SelectionBracketHandle {
  const group = new THREE.Group();
  group.visible = false;

  const lineMat = new THREE.LineBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.95,
  });

  const corners: THREE.Mesh[] = [];
  const cornerMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // Unit square line loop scaled to match element footprint
  const loopPts = [
    new THREE.Vector3(-0.5, 0, -0.5),
    new THREE.Vector3(0.5, 0, -0.5),
    new THREE.Vector3(0.5, 0, 0.5),
    new THREE.Vector3(-0.5, 0, 0.5),
    new THREE.Vector3(-0.5, 0, -0.5),
  ];
  const loopGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const loop = new THREE.Line(loopGeo, lineMat);
  loop.renderOrder = 4;
  group.add(loop);

  const tickGeo = new THREE.BoxGeometry(0.28, 0.03, 0.28);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(tickGeo, cornerMat);
    c.renderOrder = 4;
    group.add(c);
    corners.push(c);
  }

  // Front orientation pointer (local +Z)
  const frontGeo = new THREE.ConeGeometry(0.18, 0.36, 3);
  frontGeo.rotateX(Math.PI / 2);
  const front = new THREE.Mesh(frontGeo, cornerMat);
  front.renderOrder = 4;
  group.add(front);

  return {
    group,
    update: (el, siteY) => {
      if (!el) {
        group.visible = false;
        return;
      }
      group.visible = true;
      const pad = 0.42;
      const bw = el.width + pad * 2;
      const bd = el.depth + pad * 2;
      group.position.set(el.x, siteY + 0.045, el.z);
      group.rotation.y = THREE.MathUtils.degToRad(el.rotationDeg);
      loop.scale.set(bw, 1, bd);
      corners[0].position.set(-bw / 2, 0, -bd / 2);
      corners[1].position.set(bw / 2, 0, -bd / 2);
      corners[2].position.set(bw / 2, 0, bd / 2);
      corners[3].position.set(-bw / 2, 0, bd / 2);
      front.position.set(0, 0, bd / 2 + 0.26);
    },
    dispose: () => {
      loopGeo.dispose();
      tickGeo.dispose();
      frontGeo.dispose();
      lineMat.dispose();
      cornerMat.dispose();
    },
  };
}
