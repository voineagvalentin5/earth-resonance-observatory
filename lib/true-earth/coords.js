/** Earth-fixed frame used by ERO's globe and Hive Academy Earth Atlas.
 *  +Y north pole, +X lon 0, −Z lon 90°E. Radius 1 = 1 Earth radius. */
export const EARTH_RADIUS_KM = 6371.0088;
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export function latLonToXYZ(lat, lon, r = 1) {
  const la = lat * D2R;
  const lo = lon * D2R;
  const c = Math.cos(la);
  return [r * c * Math.cos(lo), r * Math.sin(la), -r * c * Math.sin(lo)];
}

export function xyzToLatLon(x, y, z) {
  const r = Math.hypot(x, y, z) || 1;
  const lat = Math.asin(Math.max(-1, Math.min(1, y / r))) * R2D;
  let lon = Math.atan2(-z, x) * R2D;
  if (lon >= 180) lon -= 360;
  return { lat, lon, r };
}

export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function distanceKm(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * D2R / 2) ** 2
    + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * Math.sin((lon2 - lon1) * D2R / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Greenwich mean sidereal time in radians, for ECI → Earth-fixed conversion. */
export function gmstRad(date = new Date()) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const T = d / 36525;
  const deg = ((280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - T * T * T / 38710000) % 360 + 360) % 360;
  return deg * D2R;
}
