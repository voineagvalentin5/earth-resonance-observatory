/** Loaders and bilinear samplers for the baked Earth Atlas ocean grids. */

export async function loadGrid(base, name) {
  const metaRes = await fetch(`${base}/${name}.json`);
  if (!metaRes.ok) throw new Error(`${name}.json: HTTP ${metaRes.status}`);
  const meta = await metaRes.json();
  const binRes = await fetch(`${base}/${meta.file}`);
  if (!binRes.ok) throw new Error(`${meta.file}: HTTP ${binRes.status}`);
  const buf = await binRes.arrayBuffer();
  return { meta, data: new Int16Array(buf) };
}

/** Bilinear sample of one Int16 plane. Returns null if any corner is missing. Longitudes wrap. */
export function sampleGrid(meta, data, lat, lon, plane = 0, missing = -32768) {
  const { width: W, height: H, lat0, dlat, lon0, dlon } = meta;
  const off = plane * W * H;
  const y = (lat - lat0) / dlat;
  if (y < -0.5 || y > H - 0.5) return null;
  const yc = Math.max(0, Math.min(H - 1.000001, y));
  let x = ((lon - lon0) / dlon) % W;
  if (x < 0) x += W;
  const i0 = Math.floor(x);
  const i1 = (i0 + 1) % W;
  const j0 = Math.floor(yc);
  const j1 = Math.min(H - 1, j0 + 1);
  const f = x - i0;
  const g = yc - j0;
  const a = data[off + j0 * W + i0];
  const b = data[off + j0 * W + i1];
  const c = data[off + j1 * W + i0];
  const d = data[off + j1 * W + i1];
  if (a === missing || b === missing || c === missing || d === missing) return null;
  return (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g;
}

export function elevationAt(grid, lat, lon) {
  if (!grid) return null;
  return sampleGrid(grid.meta, grid.data, lat, lon);
}

/** Radius in Earth radii after vertical exaggeration. Ocean stays at 1 when bathymetry displacement is off. */
export function displacedRadius(elevM, exaggeration, bathymetryOn) {
  if (elevM == null || !Number.isFinite(elevM) || exaggeration <= 0) return 1;
  if (elevM < 0 && !bathymetryOn) return 1;
  return 1 + (elevM / 1000) * (exaggeration / EARTH_EXAG_SCALE);
}

/** 40× exaggeration lifts Everest (~8.8 km) by ~0.055 Earth radii — readable, still a globe. */
export const EARTH_EXAG_SCALE = 6371.0088;

export function overlayRadius(grid, lat, lon, exaggeration, bathymetryOn, lift = 0.008) {
  const z = elevationAt(grid, lat, lon);
  return displacedRadius(z == null ? 0 : z, exaggeration, bathymetryOn) + lift;
}

const DEPTH_STOPS = [
  [0, [0.10, 0.38, 0.42]],
  [200, [0.04, 0.18, 0.28]],
  [1500, [0.02, 0.08, 0.18]],
  [3000, [0.01, 0.04, 0.12]],
  [4500, [0.006, 0.02, 0.07]],
  [6000, [0.003, 0.01, 0.04]],
  [11000, [0.001, 0.003, 0.012]],
];

export function depthAlbedo(depthM) {
  const d = Math.max(0, depthM);
  for (let i = 1; i < DEPTH_STOPS.length; i += 1) {
    if (d <= DEPTH_STOPS[i][0]) {
      const [a, p] = DEPTH_STOPS[i - 1];
      const [b, q] = DEPTH_STOPS[i];
      const t = (d - a) / (b - a);
      return p.map((v, k) => v + (q[k] - v) * t);
    }
  }
  return DEPTH_STOPS[DEPTH_STOPS.length - 1][1];
}

/** Equirectangular RGBA depth tint. v=0 is south so it matches THREE.SphereGeometry UVs. */
export function buildBathymetryTextureData(grid) {
  const W = 720;
  const H = 360;
  const px = new Uint8Array(W * H * 4);
  for (let r = 0; r < H; r += 1) {
    const lat = 90 - (r + 0.5) * (180 / H);
    for (let k = 0; k < W; k += 1) {
      const lon = -180 + (k + 0.5) * (360 / W);
      const z = elevationAt(grid, lat, lon);
      const o = (r * W + k) * 4;
      if (z == null || z >= 0) {
        px[o + 3] = 0;
        continue;
      }
      const a = depthAlbedo(-z);
      px[o] = Math.round(Math.min(1, a[0] * 2.4) * 255);
      px[o + 1] = Math.round(Math.min(1, a[1] * 2.4) * 255);
      px[o + 2] = Math.round(Math.min(1, a[2] * 2.4) * 255);
      px[o + 3] = Math.round(255 * Math.min(1, -z / 80));
    }
  }
  return { px, width: W, height: H };
}
