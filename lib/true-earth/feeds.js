/** Live public feeds for True Earth. Failed fetches stay failed — no invented values. */

export const USGS_DAY_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';
export const CELESTRAK_GP = (group) => `https://celestrak.org/NORAD/elements/gp.php?GROUP=${encodeURIComponent(group)}&FORMAT=json`;

const CACHE_MS = 2 * 60 * 60 * 1000;

function cacheGet(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.fetchedAt || !parsed.body) return null;
    return parsed;
  } catch {
    return null;
  }
}

function cacheSet(key, body) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ fetchedAt: new Date().toISOString(), body }));
  } catch {
    /* private mode / quota */
  }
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

export async function fetchUsgsDay() {
  const fetchedAt = new Date().toISOString();
  try {
    const raw = await fetchJson(USGS_DAY_URL);
    const features = Array.isArray(raw?.features) ? raw.features : [];
    const events = features
      .filter((f) => Array.isArray(f?.geometry?.coordinates) && Number.isFinite(+f.properties?.mag))
      .map((f) => ({
        lon: +f.geometry.coordinates[0],
        lat: +f.geometry.coordinates[1],
        depthKm: +f.geometry.coordinates[2] || 0,
        mag: +f.properties.mag,
        time: f.properties.time,
        place: String(f.properties.place || ''),
        id: f.id || f.properties?.code || '',
        url: f.properties?.url || '',
      }));
    return {
      ok: true,
      mode: 'live',
      source: 'USGS Earthquake Hazards Program, M2.5+ past day',
      url: USGS_DAY_URL,
      fetchedAt,
      generated: raw?.metadata?.generated || null,
      title: raw?.metadata?.title || 'USGS Magnitude 2.5+ Earthquakes, Past Day',
      events,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'USGS Earthquake Hazards Program, M2.5+ past day',
      url: USGS_DAY_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'USGS request timed out' : (err?.message || 'USGS feed unavailable'),
      events: [],
    };
  }
}

export const SAT_GROUPS = [
  { id: 'stations', title: 'Space stations / ISS', groups: ['stations'], cap: 24, defaultOn: true },
  { id: 'weather', title: 'Weather (NOAA / GOES)', groups: ['weather', 'goes'], cap: 90, defaultOn: true },
  { id: 'science', title: 'Science', groups: ['science'], cap: 50, defaultOn: false },
  { id: 'starlink', title: 'Starlink (capped)', groups: ['starlink'], cap: 80, defaultOn: false },
  { id: 'gnss', title: 'GNSS / GPS (MEO, capped)', groups: ['gps-ops'], cap: 32, defaultOn: false },
  { id: 'geo', title: 'GEO belt (capped)', groups: ['geo'], cap: 48, defaultOn: false },
];

export const ORBITAL_DATA_GROUPS = {
  stations: true,
  weather: true,
  science: false,
  starlink: true,
  gnss: true,
  geo: true,
};

function capRecords(records, cap) {
  if (records.length <= cap) return records;
  const named = [];
  const rest = [];
  for (const rec of records) {
    const name = String(rec.OBJECT_NAME || '');
    if (/ISS|ZARYA|CSS|TIANHE|NOAA|GOES|HST|LANDSAT|SENTINEL/i.test(name)) named.push(rec);
    else rest.push(rec);
  }
  const out = named.slice(0, cap);
  for (const rec of rest) {
    if (out.length >= cap) break;
    out.push(rec);
  }
  return out;
}

export async function fetchCelestrakGroup(group, cap) {
  const key = `ero-celestrak-${group}`;
  const cached = cacheGet(key);
  const now = Date.now();
  if (cached && now - Date.parse(cached.fetchedAt) < CACHE_MS && Array.isArray(cached.body)) {
    return {
      ok: true,
      group,
      records: capRecords(cached.body, cap),
      total: cached.body.length,
      fetchedAt: cached.fetchedAt,
      cached: true,
      source: 'CelesTrak GP JSON',
      url: CELESTRAK_GP(group),
    };
  }
  try {
    const body = await fetchJson(CELESTRAK_GP(group), { timeoutMs: 35000 });
    if (!Array.isArray(body) || !body.length) throw new Error('CelesTrak returned no GP records');
    cacheSet(key, body);
    return {
      ok: true,
      group,
      records: capRecords(body, cap),
      total: body.length,
      fetchedAt: new Date().toISOString(),
      cached: false,
      source: 'CelesTrak GP JSON',
      url: CELESTRAK_GP(group),
    };
  } catch (err) {
    if (cached && Array.isArray(cached.body) && cached.body.length) {
      return {
        ok: true,
        stale: true,
        group,
        records: capRecords(cached.body, cap),
        total: cached.body.length,
        fetchedAt: cached.fetchedAt,
        cached: true,
        source: 'CelesTrak GP JSON (cached; live fetch failed)',
        url: CELESTRAK_GP(group),
        error: err?.message || 'CelesTrak unreachable',
      };
    }
    return {
      ok: false,
      group,
      records: [],
      total: 0,
      fetchedAt: new Date().toISOString(),
      source: 'CelesTrak GP JSON',
      url: CELESTRAK_GP(group),
      error: err?.name === 'AbortError' ? 'CelesTrak request timed out' : (err?.message || 'CelesTrak unreachable'),
    };
  }
}
