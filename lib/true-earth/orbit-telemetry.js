/** Live orbital telemetry from CelesTrak GP + satellite.js SGP4. Failed math stays unavailable. */

import {
  propagate, sunPos, shadowFraction, jday,
} from '../vendor/satellite-js/index.js';
import { EARTH_RADIUS_KM, R2D } from './coords';

export const GEO_ALT_KM = 35786;
export const LEO_MAX_KM = 2000;
export const MEO_MAX_KM = 35000;

export const REGIME_META = {
  LEO: { id: 'LEO', title: 'LEO', band: '160–2,000 km', color: '#F2A900' },
  MEO: { id: 'MEO', title: 'MEO', band: '2,000–35,000 km', color: '#5fd4ff' },
  GEO: { id: 'GEO', title: 'GEO', band: '~35,786 km', color: '#7be36b' },
  HEO: { id: 'HEO', title: 'HEO', band: 'eccentric / high apogee', color: '#b48cff' },
};

export function trueRadius(altKm) {
  return 1 + Math.max(0, Number(altKm) || 0) / EARTH_RADIUS_KM;
}

/**
 * Display radius for Orbital Data View. True SGP4 altitude is preserved in
 * telemetry; LEO is lifted just enough that the shell reads apart from Earth.
 */
export function displayRadius(altKm, orbitalDataView) {
  const h = Math.max(0, Number(altKm) || 0);
  const trueR = trueRadius(h);
  if (!orbitalDataView) return trueR;
  if (h <= LEO_MAX_KM) {
    const t = Math.min(1, h / LEO_MAX_KM);
    return 1.13 + t * 0.20;
  }
  if (h <= MEO_MAX_KM) {
    const t = (h - LEO_MAX_KM) / (MEO_MAX_KM - LEO_MAX_KM);
    return 1.55 + t * 1.55;
  }
  const geoR = trueRadius(GEO_ALT_KM);
  if (h <= GEO_ALT_KM + 2500) {
    const t = Math.min(1, Math.max(0, (h - MEO_MAX_KM) / (GEO_ALT_KM + 2500 - MEO_MAX_KM)));
    return 3.35 + t * 0.85;
  }
  return Math.min(5.4, 4.2 + (trueR - trueRadius(GEO_ALT_KM + 2500)) * 0.35);
}

export function classifyRegime({ altKm, perigeeKm, apogeeKm, eccentricity, periodMin }) {
  const e = Number(eccentricity);
  const per = Number(perigeeKm);
  const apo = Number(apogeeKm);
  const period = Number(periodMin);
  if (Number.isFinite(e) && e >= 0.25) return 'HEO';
  if (Number.isFinite(apo) && Number.isFinite(per) && apo - per > 12000 && apo > 20000) return 'HEO';
  if (Number.isFinite(period) && period >= 1300 && period <= 1600 && (!Number.isFinite(e) || e < 0.25)) {
    return 'GEO';
  }
  const meanAlt = Number.isFinite(per) && Number.isFinite(apo) ? (per + apo) / 2 : Number(altKm);
  if (Number.isFinite(meanAlt) && meanAlt >= 30000 && meanAlt <= 40000) return 'GEO';
  if (Number.isFinite(meanAlt) && meanAlt >= LEO_MAX_KM) return 'MEO';
  return 'LEO';
}

export function elementsFromSatrec(satrec) {
  if (!satrec || satrec.error) return null;
  const earthR = 6378.135;
  const aEr = Number(satrec.a);
  const e = Number(satrec.ecco);
  const no = Number(satrec.no);
  if (!Number.isFinite(aEr) || !Number.isFinite(e) || !Number.isFinite(no) || no <= 0) return null;
  const periodMin = (2 * Math.PI) / no;
  const perigeeKm = Number.isFinite(satrec.altp) ? satrec.altp * earthR : aEr * (1 - e) * earthR - earthR;
  const apogeeKm = Number.isFinite(satrec.alta) ? satrec.alta * earthR : aEr * (1 + e) * earthR - earthR;
  const inclinationDeg = Number.isFinite(satrec.inclo) ? satrec.inclo * R2D : null;
  return {
    inclinationDeg,
    eccentricity: e,
    periodMin,
    perigeeKm,
    apogeeKm,
    meanMotionRevDay: no * 1440 / (2 * Math.PI),
  };
}

export function illuminationAt(positionEci, date = new Date()) {
  if (!positionEci) return { state: 'unavailable', shadowFraction: null };
  try {
    const sun = sunPos(jday(date));
    if (!sun?.rsun) return { state: 'unavailable', shadowFraction: null };
    const frac = shadowFraction(sun.rsun, positionEci);
    if (!Number.isFinite(frac)) return { state: 'unavailable', shadowFraction: null };
    let state = 'Sunlit';
    if (frac >= 0.98) state = 'Earth eclipse';
    else if (frac > 0.02) state = 'Penumbra';
    return { state, shadowFraction: frac, sunEciAU: sun.rsun };
  } catch {
    return { state: 'unavailable', shadowFraction: null };
  }
}

export function telemetryFromSatrec(satrec, date = new Date()) {
  if (!satrec) return null;
  const pv = propagate(satrec, date);
  if (!pv?.position || !pv?.velocity) return null;
  const elements = elementsFromSatrec(satrec);
  const speedKmS = Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z);
  const radiusKm = Math.hypot(pv.position.x, pv.position.y, pv.position.z);
  const altKm = radiusKm - EARTH_RADIUS_KM;
  const light = illuminationAt(pv.position, date);
  const regime = classifyRegime({
    altKm,
    perigeeKm: elements?.perigeeKm,
    apogeeKm: elements?.apogeeKm,
    eccentricity: elements?.eccentricity,
    periodMin: elements?.periodMin,
  });
  return {
    altKm,
    speedKmS,
    inclinationDeg: elements?.inclinationDeg ?? null,
    periodMin: elements?.periodMin ?? null,
    apogeeKm: elements?.apogeeKm ?? null,
    perigeeKm: elements?.perigeeKm ?? null,
    eccentricity: elements?.eccentricity ?? null,
    illumination: light.state,
    shadowFraction: light.shadowFraction,
    regime,
    positionEci: pv.position,
  };
}

export function magnetosphereFromNoaa(spaceWeather) {
  const kp = spaceWeather?.kp;
  const speed = spaceWeather?.speed;
  const bz = spaceWeather?.bz;
  const kpOk = Number.isFinite(kp);
  const speedOk = Number.isFinite(speed);
  const bzOk = Number.isFinite(bz);
  const liveCount = [kpOk, speedOk, bzOk].filter(Boolean).length;
  const kpN = kpOk ? Math.max(0, Math.min(9, kp)) : null;
  const speedN = speedOk ? Math.max(250, Math.min(900, speed)) : null;
  const bzN = bzOk ? bz : null;
  // Quiet-time reference geometry, then modest live modulation when NOAA values exist.
  let magnetopauseRe = 10.5;
  if (speedOk) magnetopauseRe -= (speedN - 400) / 180;
  if (bzOk && bzN < 0) magnetopauseRe += bzN / 8;
  magnetopauseRe = Math.max(7.2, Math.min(12.2, magnetopauseRe));
  let outerBelt = 4.2;
  let innerBelt = 1.7;
  if (kpOk) {
    outerBelt += kpN * 0.08;
    innerBelt += kpN * 0.015;
  }
  return {
    live: liveCount > 0,
    complete: liveCount === 3,
    kp: kpOk ? kp : null,
    speed: speedOk ? speed : null,
    bz: bzOk ? bz : null,
    magnetopauseRe,
    innerBeltRe: innerBelt,
    outerBeltRe: outerBelt,
    label: liveCount === 3
      ? 'NOAA-driven reference geometry'
      : liveCount > 0
        ? 'NOAA-driven reference geometry · partial live inputs'
        : 'Reference geometry · NOAA solar wind / Kp / Bz unavailable',
  };
}
