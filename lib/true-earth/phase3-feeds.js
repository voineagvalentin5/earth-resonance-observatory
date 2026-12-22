/** Live Phase 3 feeds via the CORS Cloudflare Worker. Failed fetches stay failed — no invented aircraft or launches. */

export const TRUE_EARTH_FEEDS = 'https://true-earth-feeds.voineagvalentin5.workers.dev';
export const MILITARY_FLIGHTS_URL = `${TRUE_EARTH_FEEDS}/flights/military`;
export const LAUNCHES_URL = `${TRUE_EARTH_FEEDS}/launches/upcoming`;
export const DEFAULT_REGIONAL = { lat: 39.83, lon: -98.58, dist: 250 };
export const FLIGHT_REFRESH_MS = 25000;
export const LAUNCH_REFRESH_MS = 5 * 60 * 1000;
export const LAUNCH_STALE_MS = 2 * 60 * 60 * 1000;

export function regionalFlightsUrl({ lat, lon, dist = 250 } = DEFAULT_REGIONAL) {
  const q = new URLSearchParams({
    lat: String(Number(lat).toFixed(3)),
    lon: String(Number(lon).toFixed(3)),
    dist: String(dist),
  });
  return `${TRUE_EARTH_FEEDS}/flights/area?${q.toString()}`;
}

async function fetchJson(url, { timeoutMs = 25000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function formatAltBaro(alt) {
  if (alt === 'ground' || alt === 'Ground') return 'Ground';
  const n = Number(alt);
  if (Number.isFinite(n)) return `${Math.round(n).toLocaleString('en-US')} ft`;
  return '—';
}

export function aircraftCallsign(ac) {
  const flight = ac?.flight != null ? String(ac.flight).trim() : '';
  if (flight) return flight;
  if (ac?.hex) return String(ac.hex).toUpperCase();
  return 'Unknown aircraft';
}

export function launchSourceLabel(source) {
  const raw = String(source || '').trim();
  if (/lldev/i.test(raw)) return 'Launch Library 2 (dev mirror)';
  return raw || 'Launch Library 2';
}

function parseAircraft(raw) {
  const list = Array.isArray(raw?.aircraft) ? raw.aircraft : [];
  const aircraft = [];
  for (const row of list) {
    const lat = Number(row?.lat);
    const lon = Number(row?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const hex = row?.hex != null ? String(row.hex) : '';
    if (!hex) continue;
    aircraft.push({
      hex,
      flight: row.flight == null || row.flight === '' ? null : String(row.flight).trim(),
      r: row.r == null || row.r === '' ? null : String(row.r),
      t: row.t == null || row.t === '' ? null : String(row.t),
      lat,
      lon,
      alt_baro: row.alt_baro,
      gs: Number.isFinite(Number(row.gs)) ? Number(row.gs) : null,
      track: Number.isFinite(Number(row.track)) ? Number(row.track) : null,
      squawk: row.squawk == null || row.squawk === '' ? null : String(row.squawk),
      category: row.category == null || row.category === '' ? null : String(row.category),
      desc: row.desc == null || row.desc === '' ? null : String(row.desc),
    });
  }
  return aircraft;
}

function capAircraft(list, cap) {
  if (!cap || list.length <= cap) return list;
  const airborne = [];
  const ground = [];
  for (const ac of list) {
    if (ac.alt_baro === 'ground') ground.push(ac);
    else airborne.push(ac);
  }
  const out = airborne.slice(0, cap);
  for (const ac of ground) {
    if (out.length >= cap) break;
    out.push(ac);
  }
  return out;
}

export async function fetchMilitaryFlights({ cap } = {}) {
  const fetchedAt = new Date().toISOString();
  try {
    const raw = await fetchJson(MILITARY_FLIGHTS_URL);
    const aircraft = capAircraft(parseAircraft(raw), cap);
    return {
      ok: true,
      mode: 'live',
      source: raw?.source || 'adsb.lol',
      url: MILITARY_FLIGHTS_URL,
      fetchedAt: raw?.fetchedAt || fetchedAt,
      count: Number.isFinite(Number(raw?.count)) ? Number(raw.count) : aircraft.length,
      shown: aircraft.length,
      aircraft,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'adsb.lol',
      url: MILITARY_FLIGHTS_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'Military flights request timed out' : (err?.message || 'Military flights unavailable'),
      count: 0,
      shown: 0,
      aircraft: [],
    };
  }
}

export async function fetchRegionalFlights(center = DEFAULT_REGIONAL, { cap } = {}) {
  const url = regionalFlightsUrl(center);
  const fetchedAt = new Date().toISOString();
  try {
    const raw = await fetchJson(url);
    const aircraft = capAircraft(parseAircraft(raw), cap);
    return {
      ok: true,
      mode: 'live',
      source: raw?.source || 'adsb.lol',
      url,
      fetchedAt: raw?.fetchedAt || fetchedAt,
      count: Number.isFinite(Number(raw?.count)) ? Number(raw.count) : aircraft.length,
      shown: aircraft.length,
      center: raw?.center || { lat: center.lat, lon: center.lon, dist: center.dist || 250 },
      aircraft,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'adsb.lol',
      url,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'Regional flights request timed out' : (err?.message || 'Regional flights unavailable'),
      count: 0,
      shown: 0,
      center: { lat: center.lat, lon: center.lon, dist: center.dist || 250 },
      aircraft: [],
    };
  }
}

function numericCoord(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchUpcomingLaunches({ now = Date.now() } = {}) {
  const fetchedAt = new Date().toISOString();
  try {
    const raw = await fetchJson(LAUNCHES_URL, { timeoutMs: 30000 });
    const source = raw?.source || 'Launch Library 2';
    const list = Array.isArray(raw?.launches) ? raw.launches : [];
    const launches = [];
    for (const row of list) {
      const lat = numericCoord(row?.lat);
      const lon = numericCoord(row?.lon);
      if (lat == null || lon == null) continue;
      const netMs = Date.parse(row?.net);
      if (Number.isFinite(netMs) && now - netMs > LAUNCH_STALE_MS) continue;
      launches.push({
        id: row.id || `${row.name || 'launch'}-${row.net || ''}`,
        name: String(row.name || 'Upcoming launch'),
        status: row.status == null ? null : String(row.status),
        net: row.net || null,
        windowStart: row.windowStart || null,
        windowEnd: row.windowEnd || null,
        provider: row.provider == null ? null : String(row.provider),
        rocket: row.rocket == null ? null : String(row.rocket),
        padName: row.padName == null ? null : String(row.padName),
        locationName: row.locationName == null ? null : String(row.locationName),
        lat,
        lon,
        mission: row.mission == null ? null : String(row.mission),
        url: row.url || null,
      });
    }
    return {
      ok: true,
      mode: 'live',
      source,
      sourceLabel: launchSourceLabel(source),
      url: LAUNCHES_URL,
      fetchedAt: raw?.fetchedAt || fetchedAt,
      count: launches.length,
      launches,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'Launch Library 2',
      sourceLabel: 'Launch Library 2',
      url: LAUNCHES_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'Launches request timed out' : (err?.message || 'Launches unavailable'),
      count: 0,
      launches: [],
    };
  }
}
