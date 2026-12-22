/** Browser canvas compositing for live cloud, radar, and OVATION textures. */

import { GOES_SATS, rainViewerTileUrl, sampleOvation } from './phase2-feeds';

const REQ = 6378137;
const RPOL = 6356752.31414;
const H = 42164160;
const SCAN = 0.151872;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image failed: ${url}`));
    img.src = url;
  });
}

function blobToImage(blob) {
  const url = URL.createObjectURL(blob);
  return loadImage(url).finally(() => URL.revokeObjectURL(url));
}

function latLonToGoesPixel(lat, lon, satLon, size) {
  const latR = lat * Math.PI / 180;
  let dlon = lon - satLon;
  while (dlon > 180) dlon -= 360;
  while (dlon < -180) dlon += 360;
  const lonR = dlon * Math.PI / 180;
  const e2 = 1 - (RPOL * RPOL) / (REQ * REQ);
  const phi = Math.atan((1 - e2) * Math.tan(latR));
  const rc = RPOL / Math.sqrt(1 - e2 * Math.cos(phi) * Math.cos(phi));
  const r1 = H - rc * Math.cos(phi) * Math.cos(lonR);
  const r2 = -rc * Math.cos(phi) * Math.sin(lonR);
  const r3 = rc * Math.sin(phi);
  if (H * (H - r1) < r2 * r2 + ((REQ * REQ) / (RPOL * RPOL)) * r3 * r3) return null;
  const x = Math.atan2(-r2, r1);
  const y = Math.atan2(r3, Math.hypot(r1, r2));
  if (Math.abs(x) > SCAN || Math.abs(y) > SCAN) return null;
  const px = ((x + SCAN) / (2 * SCAN)) * (size - 1);
  const py = ((SCAN - y) / (2 * SCAN)) * (size - 1);
  if (px < 0 || py < 0 || px > size - 1 || py > size - 1) return null;
  return { px, py };
}

function sampleImageData(data, w, h, x, y) {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(y)));
  const o = (y0 * w + x0) * 4;
  return [data[o], data[o + 1], data[o + 2], data[o + 3]];
}

function cloudAlpha(r, g, b) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (lum < 78) return 0;
  let a = Math.min(255, (lum - 78) * 2.4);
  if (sat > 55 && lum < 175) a *= 0.22;
  return a;
}

async function buildRadarMosaic(host, path, z) {
  const n = 2 ** z;
  const tile = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n * tile;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const jobs = [];
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const url = rainViewerTileUrl(host, path, z, x, y);
      jobs.push(loadImage(url).then((img) => ({ img, x, y })).catch(() => null));
    }
  }
  const tiles = await Promise.all(jobs);
  let drawn = 0;
  for (const item of tiles) {
    if (!item) continue;
    ctx.drawImage(item.img, item.x * tile, item.y * tile);
    drawn += 1;
  }
  if (!drawn) throw new Error('RainViewer radar tiles failed');
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { canvas, image, drawn, total: n * n, z };
}

function radarAt(mosaic, lat, lon) {
  if (!mosaic || Math.abs(lat) > 85.05) return null;
  const n = 2 ** mosaic.z;
  const size = n * 256;
  const x = ((lon + 180) / 360) * size;
  const latR = lat * Math.PI / 180;
  const merc = Math.log(Math.tan(Math.PI / 4 + latR / 2));
  const y = (1 - merc / Math.PI) / 2 * size;
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  const o = (Math.floor(y) * size + Math.floor(x)) * 4;
  const data = mosaic.image.data;
  if (data[o + 3] < 18) return null;
  return [data[o], data[o + 1], data[o + 2], data[o + 3]];
}

export async function composeCloudWeatherCanvas({
  mobile,
  rainviewer,
  goesImages,
}) {
  const W = mobile ? 512 : 1024;
  const H = mobile ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const out = ctx.createImageData(W, H);

  const goesDraw = [];
  for (const sat of GOES_SATS) {
    const rec = goesImages?.[sat.id];
    if (!rec?.ok || !rec.blob) continue;
    try {
      const img = await blobToImage(rec.blob);
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      goesDraw.push({
        satLon: sat.satLon,
        w: img.width,
        h: img.height,
        data: g.getImageData(0, 0, img.width, img.height).data,
      });
    } catch {
      /* skip failed disk */
    }
  }

  let radar = null;
  if (rainviewer?.ok && rainviewer.radar?.path) {
    try {
      radar = await buildRadarMosaic(rainviewer.host, rainviewer.radar.path, mobile ? 2 : 3);
    } catch {
      radar = null;
    }
  }

  if (!goesDraw.length && !radar) {
    throw new Error('No live cloud or radar pixels available');
  }

  for (let j = 0; j < H; j += 1) {
    const lat = 90 - ((j + 0.5) * 180) / H;
    for (let i = 0; i < W; i += 1) {
      const lon = -180 + ((i + 0.5) * 360) / W;
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (const disk of goesDraw) {
        const pix = latLonToGoesPixel(lat, lon, disk.satLon, disk.w);
        if (!pix) continue;
        const sample = sampleImageData(disk.data, disk.w, disk.h, pix.px, pix.py);
        const ca = cloudAlpha(sample[0], sample[1], sample[2]);
        if (ca > a) {
          a = ca;
          r = 236; g = 242; b = 248;
        }
      }
      const rv = radarAt(radar, lat, lon);
      if (rv) {
        r = rv[0]; g = rv[1]; b = rv[2];
        a = Math.max(a, rv[3]);
      }
      const o = (j * W + i) * 4;
      out.data[o] = r;
      out.data[o + 1] = g;
      out.data[o + 2] = b;
      out.data[o + 3] = a;
    }
  }
  ctx.putImageData(out, 0, 0);
  return {
    canvas,
    goesOk: goesDraw.length,
    radarOk: !!radar,
    radarTiles: radar ? `${radar.drawn}/${radar.total}` : null,
  };
}

export function composeAuroraCanvas(grid) {
  if (!grid?.ok || !grid.values) throw new Error('OVATION grid unavailable');
  const W = 360;
  const H = 181;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let j = 0; j < H; j += 1) {
    const lat = 90 - j;
    for (let i = 0; i < W; i += 1) {
      const lon = -180 + ((i + 0.5) * 360) / W;
      const v = sampleOvation(grid, lat, lon) || 0;
      const o = (j * W + i) * 4;
      if (v < 3) {
        img.data[o + 3] = 0;
        continue;
      }
      const t = Math.max(0, Math.min(1, v / 60));
      // green → amber → magenta, matching ERO accents
      let r; let g; let b;
      if (t < 0.45) {
        const k = t / 0.45;
        r = 123 + (255 - 123) * k;
        g = 227 + (216 - 227) * k;
        b = 107 + (77 - 107) * k;
      } else {
        const k = (t - 0.45) / 0.55;
        r = 255;
        g = 216 + (107 - 216) * k;
        b = 77 + (180 - 77) * k;
      }
      img.data[o] = Math.round(r);
      img.data[o + 1] = Math.round(g);
      img.data[o + 2] = Math.round(b);
      img.data[o + 3] = Math.round(Math.min(210, 40 + v * 2.4));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
