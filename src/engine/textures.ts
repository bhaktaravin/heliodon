import * as THREE from 'three';
import type { FinishId, HeatmapData } from '../types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire 2D canvas context');
  return [canvas, ctx];
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function buildPlaster(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(101);
  ctx.fillStyle = '#ebe9e4';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = 224 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgba(${v},${v - 1},${v - 4},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }
  return configureColorTexture(c, anisotropy, 2, 2);
}

function buildConcrete(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(202);
  ctx.fillStyle = '#bfc4ca';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle horizontal board lifts
  const bands = 8;
  const bh = 256 / bands;
  for (let b = 0; b < bands; b++) {
    const delta = Math.floor((rand() - 0.5) * 10);
    ctx.fillStyle = `rgba(${188 + delta},${193 + delta},${199 + delta},0.38)`;
    ctx.fillRect(0, b * bh, 256, bh);
    ctx.fillStyle = 'rgba(75,82,92,0.22)';
    ctx.fillRect(0, b * bh, 256, 1.5);
  }
  // Vertical panel seams & form tie dimples
  for (const vx of [0, 128]) {
    ctx.fillStyle = 'rgba(75,82,92,0.16)';
    ctx.fillRect(vx, 0, 1, 256);
  }
  ctx.fillStyle = 'rgba(70,77,87,0.34)';
  for (const tx of [32, 96, 160, 224]) {
    for (const ty of [48, 176]) {
      ctx.beginPath();
      ctx.arc(tx, ty, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Fine mineral grain
  for (let i = 0; i < 4500; i++) {
    const g = 165 + Math.floor(rand() * 38);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 5},0.22)`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  return configureColorTexture(c, anisotropy, 2, 2);
}

function buildLimestone(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(303);
  ctx.fillStyle = '#d7d2c8';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 42;
    const cols = 3;
    const cw = 256 / cols;
    for (let col = -1; col <= cols; col++) {
      const shade = Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${214 + shade},${209 + shade},${199 + shade})`;
      ctx.fillRect(col * cw + offset + 1, r * rh + 1, cw - 2, rh - 2);
    }
    ctx.fillStyle = 'rgba(110,104,95,0.28)';
    ctx.fillRect(0, r * rh, 256, 1);
  }
  for (let i = 0; i < 3200; i++) {
    const g = 185 + Math.floor(rand() * 35);
    ctx.fillStyle = `rgba(${g},${g - 3},${g - 8},0.2)`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  return configureColorTexture(c, anisotropy, 2, 2);
}

function buildSlate(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(404);
  ctx.fillStyle = '#5f6873';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 64) {
      const d = Math.floor((rand() - 0.5) * 10);
      ctx.fillStyle = `rgb(${94 + d},${103 + d},${114 + d})`;
      ctx.fillRect(x + 1, y + 1, 62, 30);
    }
  }
  for (let i = 0; i < 3000; i++) {
    const g = 76 + Math.floor(rand() * 30);
    ctx.fillStyle = `rgba(${g},${g + 4},${g + 9},0.24)`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  return configureColorTexture(c, anisotropy, 2, 2);
}

function buildCedar(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(505);
  ctx.fillStyle = '#9c7858';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.28) * 6 + (rand() - 0.5) * 10;
    const r = Math.round(154 + wave);
    const g = Math.round(118 + wave * 0.78);
    const b = Math.round(86 + wave * 0.55);
    ctx.fillStyle = `rgba(${r},${g},${b},0.6)`;
    ctx.fillRect(0, y, 256, 1);
  }
  // Fine plank seams
  ctx.fillStyle = 'rgba(62,44,29,0.22)';
  for (let y = 0; y < 256; y += 32) {
    ctx.fillRect(0, y, 256, 1);
  }
  return configureColorTexture(c, anisotropy, 2, 2);
}

function buildStandingSeamRoof(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4e5863';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    ctx.fillRect(x + 2, 0, 2, 256);
  }
  return configureColorTexture(c, anisotropy, 4, 2);
}

function buildSiteGrid(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const [c, ctx] = makeCanvas(size, size);
  const rand = mulberry32(707);

  // Honed architectural concrete pad
  ctx.fillStyle = '#d3d7dc';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 14000; i++) {
    const g = 198 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 4},0.28)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // 44m x 44m pad => 1m step
  const meters = 44;
  const pxPerMeter = size / meters;
  const center = size / 2;

  for (let m = -22; m <= 22; m++) {
    const pos = center + m * pxPerMeter;
    const isAxis = m === 0;
    const isMajor = m % 5 === 0;
    ctx.strokeStyle = isAxis
      ? 'rgba(30,41,59,0.28)'
      : isMajor
        ? 'rgba(51,65,85,0.18)'
        : 'rgba(71,85,105,0.08)';
    ctx.lineWidth = isAxis ? 1.6 : isMajor ? 1.15 : 0.75;

    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // Subtle architectural setback border (1m inside perimeter)
  ctx.strokeStyle = 'rgba(30,41,59,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pxPerMeter, pxPerMeter, size - pxPerMeter * 2, size - pxPerMeter * 2);

  // Center crosshair accent
  ctx.strokeStyle = 'rgba(180,83,9,0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(center - 10, center);
  ctx.lineTo(center + 10, center);
  ctx.moveTo(center, center - 10);
  ctx.lineTo(center, center + 10);
  ctx.stroke();

  return configureColorTexture(c, anisotropy, 1, 1, false);
}

function buildOuterGround(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = mulberry32(808);
  ctx.fillStyle = '#bcc2ba';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 12000; i++) {
    const d = Math.floor((rand() - 0.5) * 18);
    ctx.fillStyle = `rgba(${186 + d},${192 + d},${183 + d},0.34)`;
    ctx.fillRect(rand() * 512, rand() * 512, 3, 3);
  }
  // Very subtle large-scale tonal mottling
  for (let i = 0; i < 60; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 55;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const light = rand() > 0.5;
    grad.addColorStop(0, light ? 'rgba(210,214,206,0.16)' : 'rgba(148,156,146,0.14)');
    grad.addColorStop(1, 'rgba(186,192,184,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureColorTexture(c, anisotropy, 26, 26);
}

/**
 * Generates a crisp circular compass azimuth ring where canvas top (-Z) = North (0°),
 * right (+X) = East (90°), bottom (+Z) = South (180°), left (-X) = West (270°).
 * The primary ring sits at fraction `RING_RATIO` of the half-canvas radius so the caller
 * can size the plane to align exactly with `DOME_RADIUS`.
 */
export const COMPASS_RING_RATIO = 0.86;

function buildCompassDial(anisotropy: number): THREE.CanvasTexture {
  const size = 2048;
  const cx = size / 2;
  const cy = size / 2;
  const ringR = (size / 2) * COMPASS_RING_RATIO;
  const [c, ctx] = makeCanvas(size, size);

  ctx.clearRect(0, 0, size, size);

  // Subtle translucent ring band behind ticks for legibility at all sun angles
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + 24, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.28)';
  ctx.lineWidth = 48;
  ctx.stroke();

  // Inner and outer hairline rings
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.52)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + 46, 0, Math.PI * 2);
  ctx.stroke();

  // Degree ticks every 5°
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 15 === 0;
    const len = isCardinal ? 42 : isMajor ? 28 : isMid ? 18 : 10;

    const x1 = cx + Math.cos(rad) * ringR;
    const y1 = cy + Math.sin(rad) * ringR;
    const x2 = cx + Math.cos(rad) * (ringR + len);
    const y2 = cy + Math.sin(rad) * (ringR + len);

    ctx.strokeStyle =
      deg === 0
        ? '#d97706'
        : isCardinal
          ? 'rgba(15, 23, 42, 0.85)'
          : isMajor
            ? 'rgba(30, 41, 59, 0.65)'
            : 'rgba(51, 65, 85, 0.36)';
    ctx.lineWidth = isCardinal ? 5 : isMajor ? 2.8 : 1.6;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (isMajor && !isCardinal) {
      ctx.save();
      ctx.translate(cx + Math.cos(rad) * (ringR + 74), cy + Math.sin(rad) * (ringR + 74));
      ctx.rotate(rad + Math.PI / 2);
      ctx.font = '500 28px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
      ctx.fillText(`${String(deg).padStart(3, '0')}°`, 0, 0);
      ctx.restore();
    }
  }

  // Bold North pointer triangle inside/on ring
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(cx, cy - ringR - 46);
  ctx.lineTo(cx - 18, cy - ringR - 4);
  ctx.lineTo(cx + 18, cy - ringR - 4);
  ctx.closePath();
  ctx.fill();

  // Cardinal labels
  const cardinals = [
    { label: 'N', angleDeg: 0, color: '#b45309' },
    { label: 'E', angleDeg: 90, color: '#0f172a' },
    { label: 'S', angleDeg: 180, color: '#0f172a' },
    { label: 'W', angleDeg: 270, color: '#0f172a' },
  ];
  for (const card of cardinals) {
    const rad = ((card.angleDeg - 90) * Math.PI) / 180;
    const lx = cx + Math.cos(rad) * (ringR + 86);
    const ly = cy + Math.sin(rad) * (ringR + 86);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.font = '600 62px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.75)';
    ctx.strokeText(card.label, 0, 0);
    ctx.fillStyle = card.color;
    ctx.fillText(card.label, 0, 0);
    ctx.restore();
  }

  const tex = configureColorTexture(c, anisotropy, 1, 1, false);
  return tex;
}

function buildContactShadow(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 16, 64, 64, 62);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
  grad.addColorStop(0.62, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSunGlow(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  grad.addColorStop(0.28, 'rgba(251, 191, 36, 0.55)');
  grad.addColorStop(0.65, 'rgba(245, 158, 11, 0.14)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TextureLibrary {
  finishes: Record<FinishId, THREE.CanvasTexture>;
  roof: THREE.CanvasTexture;
  siteGrid: THREE.CanvasTexture;
  outerGround: THREE.CanvasTexture;
  compassDial: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  sunGlow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createTextureLibrary(anisotropy: number): TextureLibrary {
  const finishes: Record<FinishId, THREE.CanvasTexture> = {
    plaster: buildPlaster(anisotropy),
    concrete: buildConcrete(anisotropy),
    limestone: buildLimestone(anisotropy),
    slate: buildSlate(anisotropy),
    cedar: buildCedar(anisotropy),
  };
  const roof = buildStandingSeamRoof(anisotropy);
  const siteGrid = buildSiteGrid(anisotropy);
  const outerGround = buildOuterGround(anisotropy);
  const compassDial = buildCompassDial(anisotropy);
  const contactShadow = buildContactShadow();
  const sunGlow = buildSunGlow();

  return {
    finishes,
    roof,
    siteGrid,
    outerGround,
    compassDial,
    contactShadow,
    sunGlow,
    dispose: () => {
      Object.values(finishes).forEach((t) => t.dispose());
      roof.dispose();
      siteGrid.dispose();
      outerGround.dispose();
      compassDial.dispose();
      contactShadow.dispose();
      sunGlow.dispose();
    },
  };
}

/**
 * Calibrated perceptually ordered color ramp (0 = cool deep indigo-slate, 1 = bright amber-gold).
 */
function sampleHeatmapRgb(t: number): [number, number, number] {
  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [30, 52, 92]],
    [0.28, [45, 110, 146]],
    [0.54, [88, 168, 138]],
    [0.78, [224, 186, 78]],
    [1.0, [242, 128, 34]],
  ];
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped <= t1) {
      const f = (clamped - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

export function createHeatmapTexture(data: HeatmapData, anisotropy: number): THREE.CanvasTexture {
  const { resolution, values, maxHours } = data;
  const [small, sctx] = makeCanvas(resolution, resolution);
  const img = sctx.createImageData(resolution, resolution);
  const denom = Math.max(1, maxHours);

  for (let i = 0; i < values.length; i++) {
    const t = values[i] / denom;
    const [r, g, b] = sampleHeatmapRgb(t);
    const o = i * 4;
    img.data[o] = r;
    img.data[o + 1] = g;
    img.data[o + 2] = b;
    img.data[o + 3] = 178;
  }
  sctx.putImageData(img, 0, 0);

  const [out, octx] = makeCanvas(256, 256);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(small, 0, 0, 256, 256);

  return configureColorTexture(out, anisotropy, 1, 1, false);
}
