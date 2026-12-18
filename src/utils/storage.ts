import {
  ELEMENT_SPECS,
  FINISH_META,
  MAX_ELEMENTS,
  SITE_HALF,
  createDefaultDocument,
} from '../data/presets';
import type { ElementKind, FinishId, SiteDocument, SiteElement } from '../types';

export const STORAGE_KEY = 'heliodon.site.v1';

const VALID_KINDS = new Set<string>(Object.keys(ELEMENT_SPECS));
const VALID_FINISHES = new Set<string>(Object.keys(FINISH_META));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function readFinite(value: unknown, fallback: number): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

function sanitizeLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().replace(/\s+/g, ' ').slice(0, 48);
  return cleaned.length > 0 ? cleaned : fallback;
}

export type ValidationResult =
  | { ok: true; doc: SiteDocument }
  | { ok: false; error: string };

/**
 * Strictly validates an untrusted JSON payload into a safe, clamped SiteDocument.
 */
export function validateSiteDocument(raw: unknown): ValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'File must contain a JSON site object.' };
  }

  if (!isRecord(raw.location)) {
    return { ok: false, error: 'Missing valid location coordinates.' };
  }

  const lat = readFinite(raw.location.latitude, NaN);
  const lon = readFinite(raw.location.longitude, NaN);
  const utc = readFinite(raw.location.utcOffset, 0);
  if (lat === null || Number.isNaN(lat) || lon === null || Number.isNaN(lon) || utc === null) {
    return { ok: false, error: 'Location latitude, longitude, and UTC offset must be numbers.' };
  }

  const dayOfYear = readFinite(raw.dayOfYear, 265);
  const minutes = readFinite(raw.minutes, 600);
  if (dayOfYear === null || minutes === null) {
    return { ok: false, error: 'Date and time fields must be valid numbers.' };
  }

  if (!isRecord(raw.probe)) {
    return { ok: false, error: 'Missing valid exposure probe coordinates.' };
  }
  const px = readFinite(raw.probe.x, 0);
  const pz = readFinite(raw.probe.z, 0);
  if (px === null || pz === null) {
    return { ok: false, error: 'Probe coordinates must be valid numbers.' };
  }

  if (!Array.isArray(raw.elements)) {
    return { ok: false, error: 'Missing elements array in site file.' };
  }
  if (raw.elements.length > MAX_ELEMENTS) {
    return { ok: false, error: `Site contains more than ${MAX_ELEMENTS} allowed elements.` };
  }

  const elements: SiteElement[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.elements.length; i++) {
    const entry = raw.elements[i];
    if (!isRecord(entry) || typeof entry.kind !== 'string' || !VALID_KINDS.has(entry.kind)) {
      return { ok: false, error: `Element #${i + 1} has an unsupported structure type.` };
    }
    const kind = entry.kind as ElementKind;
    const spec = ELEMENT_SPECS[kind];

    const width = readFinite(entry.width, spec.defaultWidth);
    const depth = readFinite(entry.depth, spec.defaultDepth);
    const height = readFinite(entry.height, spec.defaultHeight);
    const x = readFinite(entry.x, 0);
    const z = readFinite(entry.z, 0);
    const rot = readFinite(entry.rotationDeg, 0);

    if (width === null || depth === null || height === null || x === null || z === null || rot === null) {
      return { ok: false, error: `Element #${i + 1} contains invalid numeric dimensions.` };
    }

    const clampedW = clamp(width, spec.minWidth, spec.maxWidth);
    const clampedD = clamp(depth, spec.minDepth, spec.maxDepth);
    const clampedH = clamp(height, spec.minHeight, spec.maxHeight);
    const finish: FinishId =
      typeof entry.finish === 'string' && VALID_FINISHES.has(entry.finish)
        ? (entry.finish as FinishId)
        : spec.defaultFinish;

    let id = sanitizeLabel(entry.id, `el-${i + 1}`);
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    const bound = SITE_HALF - 0.8;
    elements.push({
      id,
      kind,
      label: sanitizeLabel(entry.label, spec.defaultLabel),
      x: clamp(Math.round(x * 20) / 20, -bound, bound),
      z: clamp(Math.round(z * 20) / 20, -bound, bound),
      width: Math.round(clampedW * 20) / 20,
      depth: Math.round(clampedD * 20) / 20,
      height: Math.round(clampedH * 20) / 20,
      rotationDeg: ((Math.round(rot) % 360) + 360) % 360,
      finish,
    });
  }

  return {
    ok: true,
    doc: {
      version: 1,
      presetId: sanitizeLabel(raw.presetId, 'custom'),
      location: {
        name: sanitizeLabel(raw.location.name, 'Custom coordinates'),
        latitude: clamp(Math.round(lat * 10000) / 10000, -89.9, 89.9),
        longitude: clamp(Math.round(lon * 10000) / 10000, -180, 180),
        utcOffset: clamp(Math.round(utc * 4) / 4, -12, 14),
      },
      dayOfYear: clamp(Math.round(dayOfYear), 1, 365),
      minutes: clamp(Math.round(minutes), 0, 1439),
      probe: {
        x: clamp(Math.round(px * 20) / 20, -(SITE_HALF - 0.8), SITE_HALF - 0.8),
        z: clamp(Math.round(pz * 20) / 20, -(SITE_HALF - 0.8), SITE_HALF - 0.8),
      },
      elements,
    },
  };
}

export function loadSavedDocument(): SiteDocument {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    if (!text) return createDefaultDocument();
    const parsed: unknown = JSON.parse(text);
    const result = validateSiteDocument(parsed);
    return result.ok ? result.doc : createDefaultDocument();
  } catch {
    return createDefaultDocument();
  }
}

export function saveDocument(doc: SiteDocument): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // Ignore storage quota or private-mode errors silently
  }
}

export function clearSavedDocument(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors silently
  }
}
