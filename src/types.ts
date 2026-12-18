export type ElementKind =
  | 'flat-building'
  | 'gable-house'
  | 'pergola'
  | 'wall'
  | 'tree-deciduous'
  | 'tree-cypress';

export type FinishId = 'plaster' | 'concrete' | 'limestone' | 'slate' | 'cedar';

export interface SiteElement {
  id: string;
  kind: ElementKind;
  label: string;
  /** Center X position on site plot in meters (+X is East). */
  x: number;
  /** Center Z position on site plot in meters (+Z is South, -Z is North). */
  z: number;
  /** Width along local X axis in meters. */
  width: number;
  /** Depth along local Z axis in meters. */
  depth: number;
  /** Total height from ground to roof peak / crown top in meters. */
  height: number;
  /** Y-axis rotation in degrees (counter-clockwise looking from above, matching Three.js). */
  rotationDeg: number;
  /** Surface finish identifier. */
  finish: FinishId;
}

export interface LocationConfig {
  name: string;
  /** Latitude in decimal degrees (-89.9 South to +89.9 North). */
  latitude: number;
  /** Longitude in decimal degrees (-180 West to +180 East). */
  longitude: number;
  /** Standard or daylight UTC offset in hours (-12 to +14). */
  utcOffset: number;
}

export interface ProbePoint {
  x: number;
  z: number;
}

export interface OverlayOptions {
  showSolarArc: boolean;
  showSolstices: boolean;
  showAnalemma: boolean;
  showCompass: boolean;
}

export interface SiteDocument {
  version: 1;
  presetId: string;
  location: LocationConfig;
  /** Non-leap day of year (1 = Jan 1, 365 = Dec 31). */
  dayOfYear: number;
  /** Local clock time in minutes from midnight (0..1439). */
  minutes: number;
  probe: ProbePoint;
  elements: SiteElement[];
}

export interface SunPosition {
  /** Refracted solar altitude in degrees (-90 to +90). */
  altitudeDeg: number;
  /** Geometric (unrefracted) solar altitude in degrees. */
  rawAltitudeDeg: number;
  /** Solar azimuth in degrees clockwise from True North (0=N, 90=E, 180=S, 270=W). */
  azimuthDeg: number;
  /** Normalized 3D direction vector pointing toward the sun (+X=E, +Y=Up, -Z=N). */
  vector: { x: number; y: number; z: number };
  /** True when the sun is above the geometric/refracted horizon. */
  isAboveHorizon: boolean;
  /** Solar declination in degrees. */
  declinationDeg: number;
  /** Equation of time in minutes. */
  equationOfTimeMin: number;
  /** Shadow length cast by a 1-meter vertical gnomon (null when sun is at/below 0.5°). */
  shadowRatio: number | null;
}

export type DaylightRegime = 'normal' | 'polar-day' | 'polar-night';

export interface DaySummary {
  regime: DaylightRegime;
  sunriseMinutes: number | null;
  solarNoonMinutes: number;
  sunsetMinutes: number | null;
  daylightMinutes: number;
  maxAltitudeDeg: number;
}

export type ExposureState = 'sun' | 'shade' | 'night';

export interface ExposureSlot {
  minute: number;
  state: ExposureState;
}

export interface SeasonalComparison {
  label: string;
  dayOfYear: number;
  directHours: number;
  possibleHours: number;
}

export interface ProbeAnalysis {
  directHours: number;
  possibleHours: number;
  sharePercent: number;
  currentState: ExposureState;
  slots: ExposureSlot[];
  seasonal: SeasonalComparison[];
}

export interface HeatmapData {
  resolution: number;
  /** World extent (from -halfExtent to +halfExtent along X and Z). */
  halfExtent: number;
  /** Direct sun hours per cell, row-major (z from -halfExtent to +halfExtent, then x). */
  values: Float32Array;
  maxHours: number;
  averageHours: number;
  dayOfYear: number;
}

export type DockTab = 'sun' | 'build' | 'location' | 'analyze' | 'scene';

export type CameraPreset = 'perspective' | 'plan' | 'south' | 'east';

export interface ElementSpec {
  kind: ElementKind;
  shortLabel: string;
  defaultLabel: string;
  defaultWidth: number;
  defaultDepth: number;
  defaultHeight: number;
  minWidth: number;
  maxWidth: number;
  minDepth: number;
  maxDepth: number;
  minHeight: number;
  maxHeight: number;
  defaultFinish: FinishId;
  allowedFinishes: FinishId[];
}

export interface SitePreset {
  id: string;
  name: string;
  summary: string;
  probe: ProbePoint;
  elements: SiteElement[];
}
