/** Browser-side satellite geometry: geometric horizon footprint and overhead-pass search. */

import {
  propagate, gstime, eciToEcf, ecfToLookAngles, degreesToRadians,
} from '../vendor/satellite-js/index.js';
import { EARTH_RADIUS_KM, D2R, R2D, wrapLon } from './coords';

export const DEFAULT_OBSERVER = {
  name: 'Gobles, MI',
  lat: 42.36,
  lon: -85.88,
  heightKm: 0.25,
};

export const PASS_MIN_ELEV_DEG = 10;

export function horizonFootprint(altKm) {
  const R = EARTH_RADIUS_KM;
  const h = Math.max(0, Number(altKm) || 0);
  const angRad = Math.acos(Math.min(1, R / (R + h)));
  return {
    altKm: h,
    angRad,
    angDeg: angRad * R2D,
    radiusKm: R * angRad,
  };
}

export function destinationPoint(lat, lon, bearingDeg, distKm) {
  const d = distKm / EARTH_RADIUS_KM;
  const br = bearingDeg * D2R;
  const la1 = lat * D2R;
  const lo1 = lon * D2R;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(br));
  const lo2 = lo1 + Math.atan2(
    Math.sin(br) * Math.sin(d) * Math.cos(la1),
    Math.cos(d) - Math.sin(la1) * Math.sin(la2),
  );
  return { lat: la2 * R2D, lon: wrapLon(lo2 * R2D) };
}

export function footprintRing(lat, lon, altKm, steps = 72) {
  const { radiusKm } = horizonFootprint(altKm);
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    pts.push(destinationPoint(lat, lon, (i / steps) * 360, radiusKm));
  }
  return pts;
}

export function lookAnglesAt(satrec, date, observer) {
  if (!satrec || !observer) return null;
  const pv = propagate(satrec, date);
  if (!pv?.position) return null;
  const gmst = gstime(date);
  const ecf = eciToEcf(pv.position, gmst);
  try {
    const look = ecfToLookAngles({
      longitude: degreesToRadians(observer.lon),
      latitude: degreesToRadians(observer.lat),
      height: observer.heightKm || 0,
    }, ecf);
    if (!look || !Number.isFinite(look.elevation)) return null;
    return {
      azimuthDeg: look.azimuth * R2D,
      elevationDeg: look.elevation * R2D,
      rangeKm: look.rangeSat,
    };
  } catch {
    return null;
  }
}

/**
 * Search the next overhead pass above minElevDeg in the coming hours.
 * Uses SGP4 via satellite.js. Returns null samples as gaps, never invented times.
 */
export function nextOverheadPass(satrec, observer, {
  from = new Date(),
  hours = 24,
  stepSec = 20,
  minElevDeg = PASS_MIN_ELEV_DEG,
} = {}) {
  if (!satrec || !observer) {
    return { ok: false, reason: 'Satellite elements unavailable' };
  }
  const start = from.getTime();
  const end = start + hours * 3600 * 1000;
  const step = Math.max(5, stepSec) * 1000;
  let inPass = false;
  let rise = null;
  let set = null;
  let peak = null;
  let peakEl = -90;
  let currentEl = null;

  for (let t = start; t <= end; t += step) {
    const date = new Date(t);
    const look = lookAnglesAt(satrec, date, observer);
    if (!look) continue;
    const el = look.elevationDeg;
    if (t === start) currentEl = el;
    if (!inPass && el >= minElevDeg) {
      inPass = true;
      rise = date;
      peak = date;
      peakEl = el;
    } else if (inPass) {
      if (el > peakEl) {
        peakEl = el;
        peak = date;
      }
      if (el < minElevDeg) {
        set = date;
        break;
      }
    }
  }

  if (!rise) {
    return {
      ok: true,
      found: false,
      observer,
      minElevDeg,
      hours,
      currentElevationDeg: currentEl,
      message: `No pass >${minElevDeg}° in next ${hours}h`,
    };
  }
  if (!set) {
    set = new Date(end);
  }
  return {
    ok: true,
    found: true,
    observer,
    minElevDeg,
    hours,
    currentElevationDeg: currentEl,
    rise,
    peak,
    peakElevationDeg: peakEl,
    set,
  };
}
