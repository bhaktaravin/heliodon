/**
 * Shared procedural geometry layout helpers used by both the 3D mesh builders
 * (models.ts) and the analytical raycast daylight analyzer (exposure.ts) so
 * rendered shadows match computed exposure hours accurately.
 */

export interface PergolaLayout {
  postSize: number;
  postOffsets: Array<{ x: number; z: number }>;
  beamHeight: number;
  beamWidth: number;
  slatWidth: number;
  slatHeight: number;
  slatYCenter: number;
  slatXs: number[];
}

export function getPergolaLayout(width: number, depth: number, height: number): PergolaLayout {
  const postSize = 0.2;
  const insetX = Math.max(0.25, width / 2 - 0.28);
  const insetZ = Math.max(0.25, depth / 2 - 0.28);
  const beamHeight = 0.24;
  const beamWidth = 0.16;
  const slatWidth = 0.085;
  const slatHeight = 0.15;
  const slatYCenter = height - slatHeight / 2;

  const spacing = 0.44;
  const usable = Math.max(0.4, width - 0.2);
  const count = Math.max(3, Math.floor(usable / spacing) + 1);
  const step = count > 1 ? usable / (count - 1) : 0;
  const slatXs: number[] = [];
  for (let i = 0; i < count; i++) {
    slatXs.push(-usable / 2 + i * step);
  }

  return {
    postSize,
    postOffsets: [
      { x: -insetX, z: -insetZ },
      { x: insetX, z: -insetZ },
      { x: -insetX, z: insetZ },
      { x: insetX, z: insetZ },
    ],
    beamHeight,
    beamWidth,
    slatWidth,
    slatHeight,
    slatYCenter,
    slatXs,
  };
}

export interface GableDimensions {
  eaveHeight: number;
  ridgeHeight: number;
  overhangX: number;
  overhangZ: number;
}

export function getGableDimensions(height: number): GableDimensions {
  return {
    eaveHeight: height * 0.62,
    ridgeHeight: height,
    overhangX: 0.26,
    overhangZ: 0.36,
  };
}

export interface CanopyEllipsoid {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  shadeIndex: number;
}

export function getDeciduousLobes(width: number, depth: number, height: number): CanopyEllipsoid[] {
  const rx = width * 0.5;
  const rz = depth * 0.5;
  const crownBase = height * 0.38;
  const crownSpan = height - crownBase;
  const cy = crownBase + crownSpan * 0.5;

  return [
    { x: 0, y: cy + crownSpan * 0.08, z: 0, rx: rx * 0.68, ry: crownSpan * 0.44, rz: rz * 0.68, shadeIndex: 0 },
    { x: rx * 0.42, y: cy - crownSpan * 0.06, z: rz * 0.14, rx: rx * 0.56, ry: crownSpan * 0.36, rz: rz * 0.54, shadeIndex: 1 },
    { x: -rx * 0.42, y: cy - crownSpan * 0.02, z: -rz * 0.12, rx: rx * 0.56, ry: crownSpan * 0.38, rz: rz * 0.54, shadeIndex: 2 },
    { x: -rx * 0.12, y: cy - crownSpan * 0.1, z: rz * 0.44, rx: rx * 0.52, ry: crownSpan * 0.34, rz: rz * 0.52, shadeIndex: 1 },
    { x: rx * 0.14, y: cy - crownSpan * 0.04, z: -rz * 0.42, rx: rx * 0.52, ry: crownSpan * 0.36, rz: rz * 0.52, shadeIndex: 2 },
    { x: 0, y: crownBase + crownSpan * 0.8, z: 0, rx: rx * 0.42, ry: crownSpan * 0.24, rz: rz * 0.42, shadeIndex: 0 },
  ];
}

export interface CypressTier {
  yBottom: number;
  height: number;
  radiusBottom: number;
  radiusTop: number;
  rotY: number;
  shadeIndex: number;
}

export function getCypressTiers(width: number, depth: number, height: number): CypressTier[] {
  const baseR = Math.min(width, depth) * 0.5;
  const startY = height * 0.12;
  const span = height - startY;
  return [
    { yBottom: startY, height: span * 0.34, radiusBottom: baseR * 0.82, radiusTop: baseR * 0.96, rotY: 0, shadeIndex: 2 },
    { yBottom: startY + span * 0.22, height: span * 0.34, radiusBottom: baseR * 0.92, radiusTop: baseR * 0.72, rotY: 0.45, shadeIndex: 1 },
    { yBottom: startY + span * 0.46, height: span * 0.32, radiusBottom: baseR * 0.72, radiusTop: baseR * 0.44, rotY: 0.9, shadeIndex: 0 },
    { yBottom: startY + span * 0.7, height: span * 0.3, radiusBottom: baseR * 0.46, radiusTop: 0.04, rotY: 1.35, shadeIndex: 1 },
  ];
}
