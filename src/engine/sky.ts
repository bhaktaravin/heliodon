import * as THREE from 'three';

export interface AtmosphereState {
  zenith: THREE.Color;
  horizon: THREE.Color;
  fog: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  envIntensity: number;
  glowStrength: number;
  glowColor: THREE.Color;
  compassOpacity: number;
}

interface AtmoStop {
  alt: number;
  zenith: number;
  horizon: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fillColor: number;
  fillIntensity: number;
  envIntensity: number;
  glowStrength: number;
  glowColor: number;
  compassOpacity: number;
}

const STOPS: AtmoStop[] = [
  {
    alt: -14,
    zenith: 0x090f1a,
    horizon: 0x152033,
    sunColor: 0x3b4d6b,
    sunIntensity: 0.0,
    hemiSky: 0x263854,
    hemiGround: 0x121821,
    hemiIntensity: 0.42,
    fillColor: 0x425b82,
    fillIntensity: 0.22,
    envIntensity: 0.16,
    glowStrength: 0.0,
    glowColor: 0xff8c42,
    compassOpacity: 0.48,
  },
  {
    alt: -4,
    zenith: 0x182b47,
    horizon: 0x4c5870,
    sunColor: 0xff9154,
    sunIntensity: 0.0,
    hemiSky: 0x5c7194,
    hemiGround: 0x2b2d34,
    hemiIntensity: 0.52,
    fillColor: 0x7b93b8,
    fillIntensity: 0.26,
    envIntensity: 0.24,
    glowStrength: 0.22,
    glowColor: 0xff965a,
    compassOpacity: 0.62,
  },
  {
    alt: 2.5,
    zenith: 0x3c6494,
    horizon: 0xe6be9a,
    sunColor: 0xffad6e,
    sunIntensity: 1.55,
    hemiSky: 0x9bb6d4,
    hemiGround: 0x6f685f,
    hemiIntensity: 0.68,
    fillColor: 0x9db8d9,
    fillIntensity: 0.3,
    envIntensity: 0.36,
    glowStrength: 0.52,
    glowColor: 0xffb36b,
    compassOpacity: 0.82,
  },
  {
    alt: 14,
    zenith: 0x5d8fc2,
    horizon: 0xdce4eb,
    sunColor: 0xffe4c4,
    sunIntensity: 2.35,
    hemiSky: 0xb7d4f0,
    hemiGround: 0x7f7d76,
    hemiIntensity: 0.8,
    fillColor: 0xbcd4ec,
    fillIntensity: 0.34,
    envIntensity: 0.46,
    glowStrength: 0.28,
    glowColor: 0xffe1b0,
    compassOpacity: 0.9,
  },
  {
    alt: 45,
    zenith: 0x659ad0,
    horizon: 0xdbe5ee,
    sunColor: 0xfff5e6,
    sunIntensity: 2.75,
    hemiSky: 0xc2dcf5,
    hemiGround: 0x85847d,
    hemiIntensity: 0.88,
    fillColor: 0xc8def4,
    fillIntensity: 0.36,
    envIntensity: 0.52,
    glowStrength: 0.16,
    glowColor: 0xfff2d6,
    compassOpacity: 0.94,
  },
];

const _tmpA = new THREE.Color();
const _tmpB = new THREE.Color();

function lerpHex(out: THREE.Color, a: number, b: number, t: number): void {
  _tmpA.setHex(a);
  _tmpB.setHex(b);
  out.copy(_tmpA).lerp(_tmpB, t);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createAtmosphereState(): AtmosphereState {
  return {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    fog: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 2.4,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0.8,
    fillColor: new THREE.Color(),
    fillIntensity: 0.34,
    envIntensity: 0.48,
    glowStrength: 0.2,
    glowColor: new THREE.Color(),
    compassOpacity: 0.9,
  };
}

export function evaluateAtmosphere(altitudeDeg: number, out: AtmosphereState): AtmosphereState {
  let lo = STOPS[0];
  let hi = STOPS[STOPS.length - 1];
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (altitudeDeg >= STOPS[i].alt && altitudeDeg <= STOPS[i + 1].alt) {
      lo = STOPS[i];
      hi = STOPS[i + 1];
      break;
    }
  }
  if (altitudeDeg < lo.alt) hi = lo;
  if (altitudeDeg > hi.alt) lo = hi;

  const span = hi.alt - lo.alt;
  const rawT = span > 0 ? (altitudeDeg - lo.alt) / span : 0;
  const t = rawT * rawT * (3 - 2 * rawT);

  lerpHex(out.zenith, lo.zenith, hi.zenith, t);
  lerpHex(out.horizon, lo.horizon, hi.horizon, t);
  out.fog.copy(out.horizon);
  lerpHex(out.sunColor, lo.sunColor, hi.sunColor, t);
  out.sunIntensity = lerpNum(lo.sunIntensity, hi.sunIntensity, t);
  lerpHex(out.hemiSky, lo.hemiSky, hi.hemiSky, t);
  lerpHex(out.hemiGround, lo.hemiGround, hi.hemiGround, t);
  out.hemiIntensity = lerpNum(lo.hemiIntensity, hi.hemiIntensity, t);
  lerpHex(out.fillColor, lo.fillColor, hi.fillColor, t);
  out.fillIntensity = lerpNum(lo.fillIntensity, hi.fillIntensity, t);
  out.envIntensity = lerpNum(lo.envIntensity, hi.envIntensity, t);
  out.glowStrength = lerpNum(lo.glowStrength, hi.glowStrength, t);
  lerpHex(out.glowColor, lo.glowColor, hi.glowColor, t);
  out.compassOpacity = lerpNum(lo.compassOpacity, hi.compassOpacity, t);

  return out;
}

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (atmo: AtmosphereState, sunDir: THREE.Vector3) => void;
  dispose: () => void;
}

export function createSkyDome(radius = 440): SkyDomeHandle {
  const geometry = new THREE.SphereGeometry(radius, 40, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x659ad0) },
      uHorizon: { value: new THREE.Color(0xdbe5ee) },
      uGlowColor: { value: new THREE.Color(0xffe1b0) },
      uGlowStrength: { value: 0.2 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGlowColor;
      uniform float uGlowStrength;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float curve = pow(h, 0.52);
        vec3 col = mix(uHorizon, uZenith, curve);

        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float scatter = pow(sunCos, 6.0) * 0.42 + pow(sunCos, 48.0) * 0.35;
        col = mix(col, uGlowColor, clamp(scatter * uGlowStrength, 0.0, 0.65));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    update: (atmo, sunDir) => {
      material.uniforms.uZenith.value.copy(atmo.zenith);
      material.uniforms.uHorizon.value.copy(atmo.horizon);
      material.uniforms.uGlowColor.value.copy(atmo.glowColor);
      material.uniforms.uGlowStrength.value = atmo.glowStrength;
      material.uniforms.uSunDir.value.copy(sunDir);
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
