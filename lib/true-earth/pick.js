import { distanceKm } from './coords';
import { sampleGrid } from './grids';
import { CURRENTS, PLATE_COLORS } from './currents';

export const PLATE_CLASS_NAMES = {
  SUB: 'Subduction zone',
  OCB: 'Oceanic convergent',
  CCB: 'Continental collision',
  OSR: 'Spreading ridge',
  CRB: 'Continental rift',
  OTF: 'Oceanic transform',
  CTF: 'Continental transform',
};

export function nearestLatLon(lat, lon, points, maxKm) {
  let best = null;
  let bestKm = maxKm;
  for (const p of points) {
    if (Math.abs(p.lat - lat) * 111 > bestKm) continue;
    const d = distanceKm(lat, lon, p.lat, p.lon);
    if (d < bestKm) {
      bestKm = d;
      best = p;
    }
  }
  return best ? { item: best, km: bestKm } : null;
}

export function nearestOnFlat(lat, lon, flat, maxKm) {
  if (!flat?.length) return null;
  let best = maxKm;
  for (let i = 0; i < flat.length; i += 2) {
    const d = distanceKm(lat, lon, flat[i], flat[i + 1]);
    if (d < best) best = d;
  }
  return best < maxKm ? best : null;
}

export function nearestPlate(lat, lon, plates, maxKm) {
  if (!plates?.boundaries) return null;
  let best = null;
  let bestKm = maxKm;
  const order = plates.classOrder || [];
  for (const b of plates.boundaries) {
    const km = nearestOnFlat(lat, lon, b[5], bestKm);
    if (km == null) continue;
    bestKm = km;
    const cls = order[b[1]] || 'SUB';
    best = {
      pair: b[0],
      cls,
      className: PLATE_CLASS_NAMES[cls] || plates.classes?.[cls] || cls,
      color: PLATE_COLORS[cls] || '#ffc861',
      speed: b[2],
      km,
    };
  }
  return best;
}

export function nearestRiver(lat, lon, water, maxKm) {
  if (!water?.rivers) return null;
  let best = null;
  let bestKm = maxKm;
  for (const river of water.rivers) {
    const km = nearestOnFlat(lat, lon, river[3], bestKm);
    if (km == null) continue;
    bestKm = km;
    best = { name: river[0] || 'River', rank: river[1], kind: river[2], km };
  }
  return best;
}

export function nearestLake(lat, lon, water, maxKm) {
  if (!water?.lakes) return null;
  let best = null;
  let bestKm = maxKm;
  for (const lake of water.lakes) {
    const rings = lake[2] || [];
    for (const ring of rings) {
      const km = nearestOnFlat(lat, lon, ring, bestKm);
      if (km == null) continue;
      bestKm = km;
      best = { name: lake[0] || 'Lake', rank: lake[1], km };
    }
  }
  return best;
}

export function nearestCurrent(lat, lon, maxKm) {
  let best = null;
  let bestKm = maxKm;
  for (const cur of CURRENTS) {
    const flat = cur.pts.flatMap((p) => p);
    const km = nearestOnFlat(lat, lon, flat, bestKm);
    if (km == null) continue;
    bestKm = km;
    best = { ...cur, km };
  }
  return best;
}

export function oscarAt(grid, lat, lon) {
  if (!grid) return null;
  const u = sampleGrid(grid.meta, grid.data, lat, lon, 0);
  const v = sampleGrid(grid.meta, grid.data, lat, lon, 1);
  if (u == null || v == null) return null;
  const uu = u / 100;
  const vv = v / 100;
  const speed = Math.hypot(uu, vv);
  const bearing = (Math.atan2(uu, vv) * 180 / Math.PI + 360) % 360;
  return { u: uu, v: vv, speed, bearing };
}

export function windZone(lat) {
  const a = Math.abs(lat);
  if (a < 30) return { name: 'Trade winds', cell: 'Hadley cell', badge: 'schematic' };
  if (a < 60) return { name: 'Westerlies', cell: 'Ferrel cell', badge: 'schematic' };
  return { name: 'Polar easterlies', cell: 'Polar cell', badge: 'schematic' };
}

export function formatElev(elevM) {
  if (elevM == null || !Number.isFinite(elevM)) return 'Unavailable';
  if (elevM >= 0) return `${Math.round(elevM).toLocaleString('en-US')} m above sea level`;
  return `${Math.round(-elevM).toLocaleString('en-US')} m below sea level`;
}
