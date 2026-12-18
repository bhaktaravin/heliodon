import type {
  ExposureSlot,
  ExposureState,
  HeatmapData,
  LocationConfig,
  ProbeAnalysis,
  ProbePoint,
  SiteElement,
} from '../types';
import {
  getCypressTiers,
  getDeciduousLobes,
  getGableDimensions,
  getPergolaLayout,
} from './shapes';
import { computeSunPosition } from './solar';

const DEG2RAD = Math.PI / 180;
const EPS = 1e-6;
const PROBE_SENSOR_HEIGHT = 0.28;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function rayHitsAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): boolean {
  let tMin = 0.001;
  let tMax = Infinity;

  if (Math.abs(dx) < EPS) {
    if (ox < minX || ox > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < EPS) {
    if (oy < minY || oy > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < EPS) {
    if (oz < minZ || oz > maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

function rayHitsGableRoof(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  halfX: number,
  halfZ: number,
  eaveH: number,
  ridgeH: number,
): boolean {
  let tMin = 0.001;
  let tMax = Infinity;
  const slope = (ridgeH - eaveH) / Math.max(0.05, halfZ);

  // Clip against half-space: nx*p.x + ny*p.y + nz*p.z <= d
  const clip = (nx: number, ny: number, nz: number, d: number): boolean => {
    const num = d - (nx * ox + ny * oy + nz * oz);
    const den = nx * dx + ny * dy + nz * dz;
    if (Math.abs(den) < EPS) {
      return num >= 0;
    }
    const t = num / den;
    if (den > 0) {
      tMax = Math.min(tMax, t);
    } else {
      tMin = Math.max(tMin, t);
    }
    return tMin <= tMax;
  };

  if (!clip(1, 0, 0, halfX)) return false;
  if (!clip(-1, 0, 0, halfX)) return false;
  if (!clip(0, -1, 0, -eaveH)) return false;
  if (!clip(0, 1, slope, ridgeH)) return false;
  if (!clip(0, 1, -slope, ridgeH)) return false;
  return true;
}

function rayHitsEllipsoid(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): boolean {
  const sox = (ox - cx) / rx;
  const soy = (oy - cy) / ry;
  const soz = (oz - cz) / rz;
  const sdx = dx / rx;
  const sdy = dy / ry;
  const sdz = dz / rz;

  const a = sdx * sdx + sdy * sdy + sdz * sdz;
  const b = sox * sdx + soy * sdy + soz * sdz;
  const c = sox * sox + soy * soy + soz * soz - 1;
  if (c <= 0) return true; // Origin inside ellipsoid
  const disc = b * b - a * c;
  if (disc < 0) return false;
  const t = (-b - Math.sqrt(disc)) / a;
  return t > 0.001 || (-b + Math.sqrt(disc)) / a > 0.001;
}

interface CompiledElement {
  element: SiteElement;
  cosR: number;
  sinR: number;
  boundRadius: number;
  pergola?: ReturnType<typeof getPergolaLayout>;
  lobes?: ReturnType<typeof getDeciduousLobes>;
  tiers?: ReturnType<typeof getCypressTiers>;
}

function compileElements(elements: SiteElement[]): CompiledElement[] {
  return elements.map((el) => {
    const rad = el.rotationDeg * DEG2RAD;
    const pad = el.kind === 'gable-house' ? 0.5 : 0.25;
    const boundRadius = Math.hypot(el.width * 0.5 + pad, el.depth * 0.5 + pad);
    return {
      element: el,
      cosR: Math.cos(rad),
      sinR: Math.sin(rad),
      boundRadius,
      pergola: el.kind === 'pergola' ? getPergolaLayout(el.width, el.depth, el.height) : undefined,
      lobes: el.kind === 'tree-deciduous' ? getDeciduousLobes(el.width, el.depth, el.height) : undefined,
      tiers: el.kind === 'tree-cypress' ? getCypressTiers(el.width, el.depth, el.height) : undefined,
    };
  });
}

function isRayOccluded(
  ox: number,
  oy: number,
  oz: number,
  dir: Vec3,
  compiled: CompiledElement[],
): boolean {
  for (let i = 0; i < compiled.length; i++) {
    const item = compiled[i];
    const el = item.element;
    if (oy > el.height + 0.35) continue;

    // Fast horizontal bounding-cylinder rejection
    const rx = el.x - ox;
    const rz = el.z - oz;
    const hLenSq = dir.x * dir.x + dir.z * dir.z;
    if (hLenSq > EPS) {
      const proj = (rx * dir.x + rz * dir.z) / hLenSq;
      if (proj < -item.boundRadius) continue;
      const closestX = rx - Math.max(0, proj) * dir.x;
      const closestZ = rz - Math.max(0, proj) * dir.z;
      if (closestX * closestX + closestZ * closestZ > item.boundRadius * item.boundRadius) continue;
    } else if (rx * rx + rz * rz > item.boundRadius * item.boundRadius) {
      continue;
    }

    // Transform world ray into element's local frame (inverse R_y)
    const relX = ox - el.x;
    const relZ = oz - el.z;
    const lox = relX * item.cosR - relZ * item.sinR;
    const loz = relX * item.sinR + relZ * item.cosR;
    const ldx = dir.x * item.cosR - dir.z * item.sinR;
    const ldz = dir.x * item.sinR + dir.z * item.cosR;
    const hw = el.width * 0.5;
    const hd = el.depth * 0.5;

    switch (el.kind) {
      case 'flat-building':
      case 'wall': {
        if (rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, -hw, hw, 0, el.height, -hd, hd)) {
          return true;
        }
        break;
      }
      case 'gable-house': {
        const g = getGableDimensions(el.height);
        if (rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, -hw, hw, 0, g.eaveHeight, -hd, hd)) {
          return true;
        }
        if (
          rayHitsGableRoof(
            lox,
            oy,
            loz,
            ldx,
            dir.y,
            ldz,
            hw + g.overhangX,
            hd + g.overhangZ,
            g.eaveHeight,
            g.ridgeHeight,
          )
        ) {
          return true;
        }
        break;
      }
      case 'pergola': {
        const p = item.pergola!;
        // Quick outer bounds check
        if (!rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, -hw - 0.1, hw + 0.1, 0, el.height + 0.05, -hd - 0.1, hd + 0.1)) {
          break;
        }
        const halfPost = p.postSize * 0.5;
        for (const off of p.postOffsets) {
          if (
            rayHitsAABB(
              lox,
              oy,
              loz,
              ldx,
              dir.y,
              ldz,
              off.x - halfPost,
              off.x + halfPost,
              0,
              el.height - p.slatHeight,
              off.z - halfPost,
              off.z + halfPost,
            )
          ) {
            return true;
          }
        }
        const beamTop = el.height - p.slatHeight;
        const beamBot = beamTop - p.beamHeight;
        const insetZ = Math.abs(p.postOffsets[0].z);
        for (const sz of [-insetZ, insetZ]) {
          if (
            rayHitsAABB(
              lox,
              oy,
              loz,
              ldx,
              dir.y,
              ldz,
              -hw,
              hw,
              beamBot,
              beamTop,
              sz - p.beamWidth * 0.5,
              sz + p.beamWidth * 0.5,
            )
          ) {
            return true;
          }
        }
        const slatHalfW = p.slatWidth * 0.5;
        const slatBot = p.slatYCenter - p.slatHeight * 0.5;
        const slatTop = p.slatYCenter + p.slatHeight * 0.5;
        for (const sx of p.slatXs) {
          if (rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, sx - slatHalfW, sx + slatHalfW, slatBot, slatTop, -hd, hd)) {
            return true;
          }
        }
        break;
      }
      case 'tree-deciduous': {
        const trunkR = Math.min(el.width, el.depth) * 0.075;
        if (rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, -trunkR, trunkR, 0, el.height * 0.5, -trunkR, trunkR)) {
          return true;
        }
        for (const lobe of item.lobes!) {
          if (rayHitsEllipsoid(lox, oy, loz, ldx, dir.y, ldz, lobe.x, lobe.y, lobe.z, lobe.rx, lobe.ry, lobe.rz)) {
            return true;
          }
        }
        break;
      }
      case 'tree-cypress': {
        const trunkR = Math.min(el.width, el.depth) * 0.1;
        if (rayHitsAABB(lox, oy, loz, ldx, dir.y, ldz, -trunkR, trunkR, 0, el.height * 0.25, -trunkR, trunkR)) {
          return true;
        }
        for (const tier of item.tiers!) {
          const midR = (tier.radiusBottom + tier.radiusTop) * 0.52;
          const cy = tier.yBottom + tier.height * 0.5;
          if (rayHitsEllipsoid(lox, oy, loz, ldx, dir.y, ldz, 0, cy, 0, midR, tier.height * 0.54, midR)) {
            return true;
          }
        }
        break;
      }
    }
  }
  return false;
}

function sampleDayExposure(
  location: LocationConfig,
  dayOfYear: number,
  probe: ProbePoint,
  compiled: CompiledElement[],
  stepMinutes: number,
): { directMinutes: number; possibleMinutes: number; slots: ExposureSlot[] } {
  const slots: ExposureSlot[] = [];
  let directMinutes = 0;
  let possibleMinutes = 0;

  for (let minute = 0; minute < 1440; minute += stepMinutes) {
    const sun = computeSunPosition(location, dayOfYear, minute + stepMinutes * 0.5);
    let state: ExposureState = 'night';
    if (sun.isAboveHorizon && sun.vector.y > 0.008) {
      possibleMinutes += stepMinutes;
      const blocked = isRayOccluded(probe.x, PROBE_SENSOR_HEIGHT, probe.z, sun.vector, compiled);
      if (blocked) {
        state = 'shade';
      } else {
        state = 'sun';
        directMinutes += stepMinutes;
      }
    }
    slots.push({ minute, state });
  }

  return { directMinutes, possibleMinutes, slots };
}

export function evaluateProbeAtMinute(
  location: LocationConfig,
  dayOfYear: number,
  minutes: number,
  probe: ProbePoint,
  elements: SiteElement[],
): ExposureState {
  const nowSun = computeSunPosition(location, dayOfYear, minutes);
  if (!nowSun.isAboveHorizon || nowSun.vector.y <= 0.008) {
    return 'night';
  }
  const compiled = compileElements(elements);
  return isRayOccluded(probe.x, PROBE_SENSOR_HEIGHT, probe.z, nowSun.vector, compiled)
    ? 'shade'
    : 'sun';
}

export function analyzeProbeDay(
  location: LocationConfig,
  dayOfYear: number,
  probe: ProbePoint,
  elements: SiteElement[],
): Omit<ProbeAnalysis, 'currentState'> {
  const compiled = compileElements(elements);
  const currentDay = sampleDayExposure(location, dayOfYear, probe, compiled, 10);

  const refDays = [
    { label: 'Jun 21', dayOfYear: 172 },
    { label: 'Mar 20', dayOfYear: 79 },
    { label: 'Dec 21', dayOfYear: 355 },
  ];

  const seasonal = refDays.map((ref) => {
    const res = sampleDayExposure(location, ref.dayOfYear, probe, compiled, 15);
    return {
      label: ref.label,
      dayOfYear: ref.dayOfYear,
      directHours: res.directMinutes / 60,
      possibleHours: res.possibleMinutes / 60,
    };
  });

  const sharePercent =
    currentDay.possibleMinutes > 0
      ? Math.round((currentDay.directMinutes / currentDay.possibleMinutes) * 100)
      : 0;

  return {
    directHours: currentDay.directMinutes / 60,
    possibleHours: currentDay.possibleMinutes / 60,
    sharePercent,
    slots: currentDay.slots,
    seasonal,
  };
}

/**
 * Computes full-day direct sunlight exposure, current sunlit/shaded state,
 * 24-hour interval slots, and solstice/equinox comparisons for the probe point.
 */
export function analyzeProbeExposure(
  location: LocationConfig,
  dayOfYear: number,
  minutes: number,
  probe: ProbePoint,
  elements: SiteElement[],
): ProbeAnalysis {
  const profile = analyzeProbeDay(location, dayOfYear, probe, elements);
  const currentState = evaluateProbeAtMinute(location, dayOfYear, minutes, probe, elements);
  return { ...profile, currentState };
}

/**
 * Computes an analytical grid of direct sunlight hours across the site pad
 * for the selected location and date. Runs in ~10–25ms on typical sites.
 */
export function computeSiteHeatmap(
  location: LocationConfig,
  dayOfYear: number,
  elements: SiteElement[],
  resolution = 32,
  halfExtent = 20.5,
): HeatmapData {
  const compiled = compileElements(elements);
  const stepMinutes = 20;
  const sunVectors: Vec3[] = [];
  for (let m = 0; m < 1440; m += stepMinutes) {
    const sun = computeSunPosition(location, dayOfYear, m + stepMinutes * 0.5);
    if (sun.isAboveHorizon && sun.vector.y > 0.01) {
      sunVectors.push(sun.vector);
    }
  }

  const values = new Float32Array(resolution * resolution);
  const span = halfExtent * 2;
  const hoursPerHit = stepMinutes / 60;
  let sum = 0;
  let maxHours = 0;

  for (let iz = 0; iz < resolution; iz++) {
    const z = -halfExtent + ((iz + 0.5) / resolution) * span;
    for (let ix = 0; ix < resolution; ix++) {
      const x = -halfExtent + ((ix + 0.5) / resolution) * span;
      let hits = 0;
      for (let s = 0; s < sunVectors.length; s++) {
        if (!isRayOccluded(x, 0.2, z, sunVectors[s], compiled)) {
          hits++;
        }
      }
      const hours = hits * hoursPerHit;
      values[iz * resolution + ix] = hours;
      sum += hours;
      if (hours > maxHours) maxHours = hours;
    }
  }

  return {
    resolution,
    halfExtent,
    values,
    maxHours: Math.max(maxHours, sunVectors.length * hoursPerHit),
    averageHours: values.length > 0 ? sum / values.length : 0,
    dayOfYear,
  };
}
