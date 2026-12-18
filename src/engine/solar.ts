import type { DaySummary, LocationConfig, SunPosition } from '../types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SUNRISE_ZENITH_DEG = 90.833;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapMinutes(minutes: number): number {
  return ((minutes % 1440) + 1440) % 1440;
}

/**
 * NOAA/Spencer fractional-year solar declination (radians) and equation of time (minutes).
 */
function solarEphemeris(dayOfYear: number, utcHours: number): { decl: number; eqTime: number } {
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);
  const cosG = Math.cos(gamma);
  const sinG = Math.sin(gamma);
  const cos2G = Math.cos(2 * gamma);
  const sin2G = Math.sin(2 * gamma);
  const cos3G = Math.cos(3 * gamma);
  const sin3G = Math.sin(3 * gamma);

  const eqTime =
    229.18 * (0.000075 + 0.001868 * cosG - 0.032077 * sinG - 0.014615 * cos2G - 0.040849 * sin2G);

  const decl =
    0.006918 -
    0.399912 * cosG +
    0.070257 * sinG -
    0.006758 * cos2G +
    0.000907 * sin2G -
    0.002697 * cos3G +
    0.00148 * sin3G;

  return { decl, eqTime };
}

/**
 * Bennett/NOAA approximate atmospheric refraction correction in degrees.
 */
function atmosphericRefractionDeg(elevationDeg: number): number {
  if (elevationDeg > 85) return 0;
  const te = Math.tan(elevationDeg * DEG2RAD);
  if (elevationDeg > 5) {
    return (58.1 / te - 0.07 / (te * te * te) + 0.000086 / Math.pow(te, 5)) / 3600;
  }
  if (elevationDeg > -0.575) {
    return (
      (1735 +
        elevationDeg * (-518.2 + elevationDeg * (103.4 + elevationDeg * (-12.79 + elevationDeg * 0.711)))) /
      3600
    );
  }
  if (elevationDeg > -3) {
    return clamp(-20.774 / te / 3600, 0, 0.6);
  }
  return 0;
}

/**
 * Computes solar altitude, azimuth (clockwise from True North), and 3D direction vector
 * using Three.js architectural coordinates (+X = East, +Y = Up, -Z = North, +Z = South).
 */
export function computeSunPosition(
  location: Pick<LocationConfig, 'latitude' | 'longitude' | 'utcOffset'>,
  dayOfYear: number,
  minutes: number,
): SunPosition {
  const latDeg = clamp(location.latitude, -89.9, 89.9);
  const lat = latDeg * DEG2RAD;
  const utcHours = minutes / 60 - location.utcOffset;
  const { decl, eqTime } = solarEphemeris(dayOfYear, utcHours);

  const timeOffset = eqTime + 4 * location.longitude - 60 * location.utcOffset;
  const trueSolarTime = wrapMinutes(minutes + timeOffset);
  const haDeg = trueSolarTime / 4 - 180;
  const ha = haDeg * DEG2RAD;

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinDecl = Math.sin(decl);
  const cosDecl = Math.cos(decl);
  const cosHa = Math.cos(ha);
  const sinHa = Math.sin(ha);

  const cosZenith = clamp(sinLat * sinDecl + cosLat * cosDecl * cosHa, -1, 1);
  const zenithDeg = Math.acos(cosZenith) * RAD2DEG;
  const rawAltitudeDeg = 90 - zenithDeg;
  const refraction = atmosphericRefractionDeg(rawAltitudeDeg);
  const altitudeDeg = clamp(rawAltitudeDeg + refraction, -90, 90);

  // Singularity-free azimuth clockwise from True North
  const azRad = Math.atan2(-sinHa * cosDecl, sinDecl * cosLat - cosDecl * cosHa * sinLat);
  const azimuthDeg = (azRad * RAD2DEG + 360) % 360;

  const altRad = altitudeDeg * DEG2RAD;
  const cosAlt = Math.cos(altRad);
  const vector = {
    x: cosAlt * Math.sin(azRad),
    y: Math.sin(altRad),
    z: -cosAlt * Math.cos(azRad),
  };

  const isAboveHorizon = altitudeDeg > 0;
  const shadowRatio = altitudeDeg > 1 ? 1 / Math.tan(altRad) : null;

  return {
    altitudeDeg,
    rawAltitudeDeg,
    azimuthDeg,
    vector,
    isAboveHorizon,
    declinationDeg: decl * RAD2DEG,
    equationOfTimeMin: eqTime,
    shadowRatio,
  };
}

/**
 * Computes sunrise, solar noon, sunset, daylight duration, and peak altitude for a day.
 * Handles polar day (midnight sun) and polar night without NaN values.
 */
export function computeDaySummary(
  location: Pick<LocationConfig, 'latitude' | 'longitude' | 'utcOffset'>,
  dayOfYear: number,
): DaySummary {
  const lat = clamp(location.latitude, -89.9, 89.9) * DEG2RAD;
  const noonEstimateUtc = 12 - location.longitude / 15;
  const { decl, eqTime } = solarEphemeris(dayOfYear, noonEstimateUtc);

  const solarNoonUtc = 720 - 4 * location.longitude - eqTime;
  const solarNoonMinutes = wrapMinutes(solarNoonUtc + location.utcOffset * 60);

  const cosHa =
    Math.cos(SUNRISE_ZENITH_DEG * DEG2RAD) / (Math.cos(lat) * Math.cos(decl)) -
    Math.tan(lat) * Math.tan(decl);

  const maxRawAlt = 90 - Math.abs(lat - decl) * RAD2DEG;
  const maxAltitudeDeg = maxRawAlt + atmosphericRefractionDeg(maxRawAlt);

  if (cosHa < -1) {
    return {
      regime: 'polar-day',
      sunriseMinutes: null,
      solarNoonMinutes,
      sunsetMinutes: null,
      daylightMinutes: 1440,
      maxAltitudeDeg,
    };
  }

  if (cosHa > 1) {
    return {
      regime: 'polar-night',
      sunriseMinutes: null,
      solarNoonMinutes,
      sunsetMinutes: null,
      daylightMinutes: 0,
      maxAltitudeDeg,
    };
  }

  const haDeg = Math.acos(cosHa) * RAD2DEG;
  const refine = (sign: -1 | 1): number => {
    const estUtc = solarNoonUtc + sign * 4 * haDeg;
    const eph = solarEphemeris(dayOfYear, estUtc / 60);
    const refinedCosHa = clamp(
      Math.cos(SUNRISE_ZENITH_DEG * DEG2RAD) / (Math.cos(lat) * Math.cos(eph.decl)) -
        Math.tan(lat) * Math.tan(eph.decl),
      -1,
      1,
    );
    const refinedHa = Math.acos(refinedCosHa) * RAD2DEG;
    const refinedUtc = 720 - 4 * location.longitude - eph.eqTime + sign * 4 * refinedHa;
    return refinedUtc + location.utcOffset * 60;
  };

  const sunriseRaw = refine(-1);
  const sunsetRaw = refine(1);
  const daylightMinutes = clamp(sunsetRaw - sunriseRaw, 0, 1440);

  return {
    regime: 'normal',
    sunriseMinutes: wrapMinutes(sunriseRaw),
    solarNoonMinutes,
    sunsetMinutes: wrapMinutes(sunsetRaw),
    daylightMinutes,
    maxAltitudeDeg,
  };
}

/**
 * Generates ordered 3D arc segments above the horizon (radius r) for a given day of year.
 */
export function computeSolarArcSegments(
  location: Pick<LocationConfig, 'latitude' | 'longitude' | 'utcOffset'>,
  dayOfYear: number,
  radius: number,
  stepMinutes = 10,
): Array<Array<{ x: number; y: number; z: number }>> {
  const segments: Array<Array<{ x: number; y: number; z: number }>> = [];
  let current: Array<{ x: number; y: number; z: number }> = [];

  for (let m = 0; m <= 1440; m += stepMinutes) {
    const pos = computeSunPosition(location, dayOfYear, m === 1440 ? 0 : m);
    if (pos.altitudeDeg >= -0.4) {
      const y = Math.max(0.02, pos.vector.y) * radius;
      current.push({ x: pos.vector.x * radius, y, z: pos.vector.z * radius });
    } else if (current.length > 0) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

/**
 * Computes the 3D analemma (sun positions at the same clock minute across the year).
 */
export function computeAnalemmaPoints(
  location: Pick<LocationConfig, 'latitude' | 'longitude' | 'utcOffset'>,
  minutes: number,
  radius: number,
  stepDays = 5,
): Array<{ x: number; y: number; z: number }> {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  for (let d = 1; d <= 365; d += stepDays) {
    const pos = computeSunPosition(location, d, minutes);
    if (pos.altitudeDeg > 0) {
      pts.push({
        x: pos.vector.x * radius,
        y: pos.vector.y * radius,
        z: pos.vector.z * radius,
      });
    }
  }
  return pts;
}

export function formatClock(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  const rounded = Math.round(wrapMinutes(minutes)) % 1440;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function dayOfYearToMonthDay(dayOfYear: number): { month: number; day: number } {
  let rem = clamp(Math.round(dayOfYear), 1, 365);
  for (let i = 0; i < MONTH_LENGTHS.length; i++) {
    if (rem <= MONTH_LENGTHS[i]) {
      return { month: i, day: rem };
    }
    rem -= MONTH_LENGTHS[i];
  }
  return { month: 11, day: 31 };
}

export function formatDayOfYear(dayOfYear: number): string {
  const { month, day } = dayOfYearToMonthDay(dayOfYear);
  return `${MONTH_SHORT[month]} ${day}`;
}

export function formatLatitude(lat: number): string {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
}

export function formatLongitude(lon: number): string {
  return `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
}

export function estimateUtcOffset(longitude: number): number {
  return clamp(Math.round(longitude / 15), -12, 14);
}
