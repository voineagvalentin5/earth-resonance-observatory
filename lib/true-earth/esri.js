/** Keyless Esri World Imagery mosaics, warped to equirectangular for the globe. Failed tiles stay missing. */

export const ESRI_WORLD_IMAGERY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
export const ESRI_ATTRIBUTION = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export function esriTileUrl(z, y, x) {
  return `${ESRI_WORLD_IMAGERY}/${z}/${y}/${x}`;
}

export function esriZoomForDistance(distance, mobile) {
  const d = Number(distance) || 4.4;
  if (d > 3.8) return 3;
  if (d > 2.35) return 3;
  if (mobile) return 3;
  if (d > 1.85) return 4;
  return 4;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`tile failed ${url}`));
    img.src = url;
  });
}

function lonToTileX(lon, z) {
  const n = 2 ** z;
  return ((lon + 180) / 360) * n;
}

function latToTileY(lat, z) {
  const n = 2 ** z;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const latR = clamped * Math.PI / 180;
  const merc = Math.log(Math.tan(Math.PI / 4 + latR / 2));
  return (1 - merc / Math.PI) / 2 * n;
}

export async function composeEsriEquirect({ z = 3, width, height } = {}) {
  const Z = Math.max(1, Math.min(5, z | 0));
  const n = 2 ** Z;
  const W = width || (Z <= 2 ? 1024 : Z === 3 ? 2048 : 2048);
  const H = height || Math.round(W / 2);
  const tiles = new Array(n * n);
  const jobs = [];
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const idx = y * n + x;
      jobs.push(loadImage(esriTileUrl(Z, y, x)).then((img) => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        tiles[idx] = { data: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
      }).catch(() => {
        tiles[idx] = null;
      }));
    }
  }
  await Promise.all(jobs);
  const loaded = tiles.filter(Boolean).length;
  if (!loaded) throw new Error('Esri World Imagery tiles unavailable');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const out = ctx.createImageData(W, H);

  for (let j = 0; j < H; j += 1) {
    const lat = 90 - ((j + 0.5) * 180) / H;
    const ty = latToTileY(lat, Z);
    const y0 = Math.max(0, Math.min(n - 1, Math.floor(ty)));
    for (let i = 0; i < W; i += 1) {
      const lon = -180 + ((i + 0.5) * 360) / W;
      const tx = lonToTileX(lon, Z);
      const x0 = ((Math.floor(tx) % n) + n) % n;
      const tile = tiles[y0 * n + x0];
      const o = (j * W + i) * 4;
      if (!tile) {
        out.data[o + 3] = 0;
        continue;
      }
      const fx = tx - Math.floor(tx);
      const fy = ty - Math.floor(ty);
      const px = Math.max(0, Math.min(tile.w - 1, Math.floor(fx * tile.w)));
      const py = Math.max(0, Math.min(tile.h - 1, Math.floor(fy * tile.h)));
      const p = (py * tile.w + px) * 4;
      out.data[o] = tile.data[p];
      out.data[o + 1] = tile.data[p + 1];
      out.data[o + 2] = tile.data[p + 2];
      out.data[o + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return {
    canvas,
    z: Z,
    loaded,
    total: n * n,
    attribution: ESRI_ATTRIBUTION,
  };
}
