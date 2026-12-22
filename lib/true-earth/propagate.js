// Vendored satellite.js 7.2.0 JS runtime (MIT). The npm package root also
// re-exports a WASM build that pulls Node builtins and is unused here.
import {
  json2satrec, propagate, gstime, eciToGeodetic, eciToEcf, degreesLat, degreesLong,
} from '../vendor/satellite-js/index.js';
import { EARTH_RADIUS_KM, gmstRad } from './coords';
import { displayRadius, telemetryFromSatrec } from './orbit-telemetry';

export function satrecFromGp(record) {
  try {
    const satrec = json2satrec(record);
    if (!satrec || satrec.error) return null;
    return satrec;
  } catch {
    return null;
  }
}

/** Propagate one GP record to a geodetic + Earth-fixed position. Returns null on SGP4 failure. */
export function propagateGp(satrec, date = new Date()) {
  const pv = propagate(satrec, date);
  if (!pv?.position || !pv?.velocity) return null;
  const gmst = gstime(date);
  const gd = eciToGeodetic(pv.position, gmst);
  const ecf = eciToEcf(pv.position, gmst);
  if (!gd || !Number.isFinite(gd.latitude) || !Number.isFinite(gd.height)) return null;
  const lat = degreesLat(gd.latitude);
  const lon = degreesLong(gd.longitude);
  const altKm = gd.height;
  const speed = Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z);
  const rTrue = 1 + altKm / EARTH_RADIUS_KM;
  // satellite.js ECF: +X lon 0, +Y 90°E, +Z north. ERO frame: +X lon 0, +Y north, −Z 90°E.
  const len = Math.hypot(ecf.x, ecf.y, ecf.z) || 1;
  return {
    lat, lon, altKm, speedKmS: speed, r: rTrue, rTrue,
    x: (ecf.x / len) * rTrue,
    y: (ecf.z / len) * rTrue,
    z: (-ecf.y / len) * rTrue,
    positionEci: pv.position,
  };
}

export function applyDisplayRadius(point, orbitalDataView) {
  if (!point) return point;
  const r = displayRadius(point.altKm, orbitalDataView);
  const len = Math.hypot(point.x, point.y, point.z) || 1;
  return {
    ...point,
    r,
    x: (point.x / len) * r,
    y: (point.y / len) * r,
    z: (point.z / len) * r,
  };
}

export function orbitTrack(satrec, date = new Date(), steps = 90, orbitalDataView = false) {
  const periodMin = satrec.no > 0 ? (2 * Math.PI) / satrec.no : 90;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = new Date(date.getTime() + (i / steps) * periodMin * 60000);
    const p = propagateGp(satrec, t);
    if (p) pts.push(applyDisplayRadius(p, orbitalDataView));
  }
  return pts;
}

export function liveTelemetry(satrec, date = new Date()) {
  return telemetryFromSatrec(satrec, date);
}

export { gmstRad };
