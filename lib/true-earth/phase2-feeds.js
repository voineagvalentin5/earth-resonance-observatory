/** Live Phase 2 feeds. Failed fetches stay failed — no invented clouds, aurora, or events. */

export const RAINVIEWER_MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';
export const OVATION_URL = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json';
export const EONET_EVENTS_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=100&category=wildfires,severeStorms,volcanoes,dustHaze,seaLakeIce';

export const GOES_SATS = [
  {
    id: 'goes19',
    title: 'GOES-19 East GeoColor',
    satLon: -75.2,
    preview: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/678x678.jpg',
    full: (mobile) => `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/${mobile ? '678x678' : '1808x1808'}.jpg`,
  },
  {
    id: 'goes18',
    title: 'GOES-18 West GeoColor',
    satLon: -137.0,
    preview: 'https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/678x678.jpg',
    full: (mobile) => `https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/${mobile ? '678x678' : '1808x1808'}.jpg`,
  },
];

export const EONET_CATEGORIES = {
  wildfires: { id: 'wildfires', title: 'Wildfire', color: '#ff6b3c' },
  severeStorms: { id: 'severeStorms', title: 'Severe storm', color: '#5fd4ff' },
  volcanoes: { id: 'volcanoes', title: 'Volcanic eruption', color: '#ff4b3e' },
  dustHaze: { id: 'dustHaze', title: 'Dust / haze', color: '#d2b48c' },
  seaLakeIce: { id: 'seaLakeIce', title: 'Sea / lake ice', color: '#b9e6ff' },
};

async function fetchWithTimeout(url, { timeoutMs = 25000, headers } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store', headers });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function stampFromHeaders(res) {
  const raw = res.headers.get('last-modified') || res.headers.get('date');
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export async function fetchRainViewerMaps() {
  const fetchedAt = new Date().toISOString();
  try {
    const res = await fetchWithTimeout(RAINVIEWER_MAPS_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    const host = typeof raw?.host === 'string' ? raw.host : 'https://tilecache.rainviewer.com';
    const past = Array.isArray(raw?.radar?.past) ? raw.radar.past : [];
    const infrared = Array.isArray(raw?.satellite?.infrared) ? raw.satellite.infrared : [];
    const latestRadar = past.length ? past[past.length - 1] : null;
    const latestIr = infrared.length ? infrared[infrared.length - 1] : null;
    if (!latestRadar && !latestIr) {
      throw new Error('RainViewer returned no radar or infrared frames');
    }
    return {
      ok: true,
      mode: 'live',
      source: 'RainViewer Weather Maps API',
      url: RAINVIEWER_MAPS_URL,
      fetchedAt,
      generated: raw?.generated ? new Date(raw.generated * 1000).toISOString() : null,
      host,
      radar: latestRadar && latestRadar.path
        ? { time: latestRadar.time, path: latestRadar.path, iso: new Date(latestRadar.time * 1000).toISOString() }
        : null,
      infrared: latestIr && latestIr.path
        ? { time: latestIr.time, path: latestIr.path, iso: new Date(latestIr.time * 1000).toISOString() }
        : null,
      infraredAvailable: infrared.length > 0,
      radarFrames: past.length,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'RainViewer Weather Maps API',
      url: RAINVIEWER_MAPS_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'RainViewer request timed out' : (err?.message || 'RainViewer unavailable'),
      radar: null,
      infrared: null,
      infraredAvailable: false,
    };
  }
}

export async function fetchGoesImage(sat, mobile) {
  const url = sat.full(mobile);
  const fetchedAt = new Date().toISOString();
  try {
    const res = await fetchWithTimeout(url, { timeoutMs: 35000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob || blob.size < 1000) throw new Error('GOES image empty');
    return {
      ok: true,
      id: sat.id,
      title: sat.title,
      satLon: sat.satLon,
      url,
      preview: sat.preview,
      blob,
      fetchedAt,
      observedAt: stampFromHeaders(res) || fetchedAt,
      source: `NOAA STAR ${sat.title}`,
    };
  } catch (err) {
    return {
      ok: false,
      id: sat.id,
      title: sat.title,
      satLon: sat.satLon,
      url,
      preview: sat.preview,
      fetchedAt,
      error: err?.name === 'AbortError' ? `${sat.title} timed out` : (err?.message || `${sat.title} unavailable`),
    };
  }
}

export async function fetchOvationGrid() {
  const fetchedAt = new Date().toISOString();
  try {
    const res = await fetchWithTimeout(OVATION_URL, { timeoutMs: 35000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    if (!raw || !Array.isArray(raw.coordinates) || !raw.coordinates.length) {
      throw new Error('OVATION grid missing coordinates');
    }
    const width = 360;
    const height = 181;
    const values = new Float32Array(width * height);
    let maxIntensity = 0;
    for (const row of raw.coordinates) {
      if (!Array.isArray(row) || row.length < 3) continue;
      let lon = Math.round(Number(row[0]));
      const lat = Math.round(Number(row[1]));
      const v = Number(row[2]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || !Number.isFinite(v)) continue;
      lon = ((lon % 360) + 360) % 360;
      const j = lat + 90;
      if (j < 0 || j >= height) continue;
      values[j * width + lon] = v;
      if (v > maxIntensity) maxIntensity = v;
    }
    return {
      ok: true,
      mode: 'live',
      source: 'NOAA SWPC OVATION aurora forecast grid',
      url: OVATION_URL,
      fetchedAt,
      observationTime: raw['Observation Time'] || null,
      forecastTime: raw['Forecast Time'] || null,
      maxIntensity,
      width,
      height,
      values,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'NOAA SWPC OVATION aurora forecast grid',
      url: OVATION_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'OVATION request timed out' : (err?.message || 'OVATION unavailable'),
      values: null,
    };
  }
}

export function sampleOvation(grid, lat, lon) {
  if (!grid?.values) return null;
  const { width, height, values } = grid;
  const y = Math.max(0, Math.min(height - 1.0001, lat + 90));
  let x = ((lon % 360) + 360) % 360;
  const j0 = Math.floor(y);
  const j1 = Math.min(height - 1, j0 + 1);
  const i0 = Math.floor(x) % width;
  const i1 = (i0 + 1) % width;
  const fy = y - j0;
  const fx = x - Math.floor(x);
  const a = values[j0 * width + i0];
  const b = values[j0 * width + i1];
  const c = values[j1 * width + i0];
  const d = values[j1 * width + i1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

function latestGeometry(geometry) {
  if (!Array.isArray(geometry) || !geometry.length) return null;
  return geometry[geometry.length - 1];
}

function pointFromGeometry(geom) {
  if (!geom) return null;
  const type = geom.type;
  const c = geom.coordinates;
  if (type === 'Point' && Array.isArray(c) && c.length >= 2) {
    return { lon: +c[0], lat: +c[1] };
  }
  if (type === 'Polygon' && Array.isArray(c?.[0]) && c[0].length) {
    let lon = 0; let lat = 0; let n = 0;
    for (const p of c[0]) {
      if (!Array.isArray(p) || p.length < 2) continue;
      lon += +p[0]; lat += +p[1]; n += 1;
    }
    return n ? { lon: lon / n, lat: lat / n } : null;
  }
  return null;
}

export async function fetchEonetEvents() {
  const fetchedAt = new Date().toISOString();
  try {
    const res = await fetchWithTimeout(EONET_EVENTS_URL, {
      timeoutMs: 30000,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const raw = JSON.parse(text);
    const list = Array.isArray(raw?.events) ? raw.events : [];
    const events = [];
    for (const ev of list) {
      const cats = Array.isArray(ev.categories) ? ev.categories : [];
      const cat = cats.map((c) => EONET_CATEGORIES[c.id]).find(Boolean);
      if (!cat) continue;
      const geom = latestGeometry(ev.geometry);
      const pt = pointFromGeometry(geom);
      if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) continue;
      const source = Array.isArray(ev.sources) && ev.sources[0] ? ev.sources[0] : null;
      events.push({
        id: ev.id,
        title: String(ev.title || 'EONET event'),
        categoryId: cat.id,
        category: cat.title,
        color: cat.color,
        date: geom?.date || null,
        lat: pt.lat,
        lon: pt.lon,
        link: ev.link || `https://eonet.gsfc.nasa.gov/api/v3/events/${encodeURIComponent(ev.id)}`,
        sourceId: source?.id || null,
        sourceUrl: source?.url || null,
        magnitudeValue: geom?.magnitudeValue ?? null,
        magnitudeUnit: geom?.magnitudeUnit || null,
      });
    }
    return {
      ok: true,
      mode: 'live',
      source: 'NASA EONET v3 open events',
      url: EONET_EVENTS_URL,
      fetchedAt,
      title: raw?.title || 'EONET Events',
      events,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'unavailable',
      source: 'NASA EONET v3 open events',
      url: EONET_EVENTS_URL,
      fetchedAt,
      error: err?.name === 'AbortError' ? 'EONET request timed out' : (err?.message || 'EONET unavailable'),
      events: [],
    };
  }
}

export function rainViewerTileUrl(host, path, z, x, y) {
  return `${host}${path}/256/${z}/${x}/${y}/2/1_1.png`;
}
