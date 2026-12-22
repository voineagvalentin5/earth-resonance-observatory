/** Wispy volumetric OVATION aurora curtains for the ERO globe.
 *  Intensity and coverage stay mapped from the live NOAA SWPC probability grid.
 *  The shader only changes how that live oval is drawn. */

import * as THREE from 'three';
import { EARTH_RADIUS_KM } from './coords';

const INNER_KM = 100;
const OUTER_KM = 300;

const auroraVert = `
varying vec2 vUv;
varying vec3 vObjN;
varying vec3 vViewN;
void main() {
  vUv = uv;
  vObjN = normalize(position);
  vViewN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const auroraFrag = `
uniform sampler2D ovationMap;
uniform vec3 sunDir;
uniform float realSunOn;
uniform float uTime;
uniform float uAlt;
uniform float uMotion;
uniform float uLayerGain;
varying vec2 vUv;
varying vec3 vObjN;
varying vec3 vViewN;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.07 + vec3(0.13, 0.19, 0.07);
    a *= 0.5;
  }
  return v;
}

void main() {
  float t = uTime * uMotion;
  vec3 n = normalize(vObjN);
  float lon = atan(n.z, n.x);
  float lat = asin(clamp(n.y, -1.0, 1.0));

  vec2 drift = vec2(t * 0.012, sin(t * 0.07) * 0.004);
  float warpN = fbm(vec3(lon * 3.4 + t * 0.05, lat * 4.2, uAlt * 2.0));
  vec2 warp = vec2(warpN - 0.5, fbm(vec3(lat * 3.8, lon * 2.6 - t * 0.04, 1.7)) - 0.5) * 0.018;
  float p0 = texture2D(ovationMap, vUv).r;
  float p1 = texture2D(ovationMap, vUv + warp + drift * 0.15).r;
  float prob = mix(p0, p1, 0.42);
  if (p0 < 0.018 && p1 < 0.018) discard;

  float folds = fbm(vec3(lon * 7.5 + t * 0.08, lat * 9.0, uAlt * 3.4 + t * 0.03));
  float billow = fbm(vec3(lon * 3.2 - t * 0.05, lat * 5.5, uAlt * 1.8));
  float rays = fbm(vec3(lon * 78.0 + t * 0.11, lat * 5.0, uAlt * 2.6));
  float filaments = fbm(vec3(lon * 140.0 - t * 0.16, lat * 3.2, uAlt * 4.0 + 2.4));
  float gaps = mix(0.38, 1.0, smoothstep(0.22, 0.68, folds)) * mix(0.62, 1.0, billow);
  float streak = mix(0.48, 1.0, smoothstep(0.28, 0.82, rays));
  float feather = mix(0.58, 1.0, smoothstep(0.18, 0.74, filaments));
  float wisps = gaps * streak * feather;

  // Display curve keeps modest live OVATION peaks readable; coverage still
  // comes from the NOAA grid, including the 3% floor used by the inspector.
  float vis = pow(clamp(prob / 0.18, 0.0, 1.0), 0.62);
  float thresh = 0.03 + uAlt * 0.05;
  float cover = vis * smoothstep(thresh, thresh + 0.10, prob);
  float lowerEdge = mix(1.0, 0.92, smoothstep(0.0, 0.18, uAlt));
  float topFeather = 1.0 - smoothstep(0.62, 1.0, uAlt);
  float heightFade = lowerEdge * topFeather;
  float lowerGlow = mix(1.28, 0.70, uAlt);
  float ndotl = dot(n, normalize(sunDir));
  float night = realSunOn > 0.5 ? (1.0 - smoothstep(-0.16, 0.26, ndotl)) : 0.82;
  float dayFade = mix(0.86, 1.0, night);
  float graze = pow(1.0 - abs(dot(normalize(vViewN), vec3(0.0, 0.0, 1.0))), 1.25);
  float shimmer = 0.90 + 0.10 * sin(t * 0.55 + lon * 6.0 + uAlt * 4.0);

  vec3 emerald = vec3(0.165, 0.961, 0.596);
  vec3 lime = vec3(0.220, 0.949, 0.643);
  vec3 aqua = vec3(0.34, 0.90, 0.82);
  vec3 teal = vec3(0.22, 0.74, 0.78);
  vec3 violet = vec3(0.58, 0.36, 0.90);
  vec3 magenta = vec3(0.78, 0.34, 0.74);
  vec3 low = mix(emerald, lime, 0.45 + 0.25 * rays);
  vec3 mid = mix(aqua, teal, uAlt);
  vec3 high = mix(violet, magenta, filaments);
  vec3 col = mix(low, mid, smoothstep(0.08, 0.48, uAlt));
  col = mix(col, high, smoothstep(0.52, 0.96, uAlt));
  col *= 0.78 + 0.62 * cover * lowerGlow;

  float alpha = cover * mix(0.42, 1.0, wisps) * heightFade * dayFade * uLayerGain;
  alpha *= 0.78 + 0.85 * graze;
  alpha *= shimmer;
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.86));
  #include <colorspace_fragment>
}`;

function curtainRadii(maxLift, cloudRadius) {
  let inner = 1 + INNER_KM / EARTH_RADIUS_KM + maxLift;
  let outer = 1 + OUTER_KM / EARTH_RADIUS_KM + maxLift;
  const floor = (cloudRadius || 0) + 0.008;
  if (inner < floor) {
    const lift = floor - inner;
    inner += lift;
    outer += lift;
  }
  return { inner, outer, mid: (inner + outer) * 0.5 };
}

export function createAuroraCurtains({
  mobile,
  sunDir,
  realSunOn,
  reduceMotion,
}) {
  const group = new THREE.Group();
  group.name = 'aurora';
  group.visible = false;
  group.renderOrder = 5;

  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;

  const shared = {
    ovationMap: { value: blank },
    sunDir: { value: sunDir },
    realSunOn: { value: realSunOn },
    uTime: { value: 0 },
    uMotion: { value: reduceMotion ? 0 : 1 },
  };

  const layers = mobile ? 4 : 6;
  const widthSeg = mobile ? 64 : 96;
  const heightSeg = mobile ? 40 : 64;
  const meshes = [];

  for (let i = 0; i < layers; i += 1) {
    const alt = layers === 1 ? 0.5 : i / (layers - 1);
    const uniforms = {
      ovationMap: shared.ovationMap,
      sunDir: shared.sunDir,
      realSunOn: shared.realSunOn,
      uTime: shared.uTime,
      uMotion: shared.uMotion,
      uAlt: { value: alt },
      uLayerGain: { value: mobile ? 0.78 : 0.62 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: auroraVert,
      fragmentShader: auroraFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, widthSeg, heightSeg), mat);
    mesh.name = `aurora-curtain-${i}`;
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push(mesh);
  }

  let liveMap = null;

  const api = {
    group,
    hasMap: () => !!liveMap,
    setVisible(on) {
      group.visible = !!on && !!liveMap;
    },
    setTexture(texture) {
      if (liveMap && liveMap !== texture) liveMap.dispose();
      liveMap = texture || null;
      shared.ovationMap.value = liveMap || blank;
    },
    clearTexture() {
      if (liveMap) {
        liveMap.dispose();
        liveMap = null;
      }
      shared.ovationMap.value = blank;
      group.visible = false;
    },
    setTime(seconds) {
      shared.uTime.value = seconds;
    },
    setRealSun(on) {
      shared.realSunOn.value = on ? 1 : 0;
    },
    setRadii(maxLift, cloudRadius) {
      const r = curtainRadii(maxLift, cloudRadius);
      meshes.forEach((mesh, i) => {
        const t = meshes.length === 1 ? 0.5 : i / (meshes.length - 1);
        mesh.scale.setScalar(r.inner + (r.outer - r.inner) * t);
      });
      return r;
    },
    midRadius(maxLift, cloudRadius) {
      return curtainRadii(maxLift, cloudRadius).mid;
    },
    dispose() {
      api.clearTexture();
      blank.dispose();
      meshes.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
    },
  };

  return api;
}
