import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { subsolarPoint } from '../lib/sun';
import { latLonToXYZ, xyzToLatLon, distanceKm } from '../lib/true-earth/coords';
import {
  loadGrid, elevationAt, displacedRadius, overlayRadius, buildBathymetryTextureData, sampleGrid,
} from '../lib/true-earth/grids';
import { fetchUsgsDay, fetchCelestrakGroup, SAT_GROUPS } from '../lib/true-earth/feeds';
import { satrecFromGp, propagateGp, orbitTrack, applyDisplayRadius, liveTelemetry } from '../lib/true-earth/propagate';
import { classifyRegime, elementsFromSatrec, REGIME_META } from '../lib/true-earth/orbit-telemetry';
import { createOrbitalScene, makeNadirCone } from '../lib/true-earth/orbital-scene';
import { CURRENTS, PLATE_COLORS } from '../lib/true-earth/currents';
import {
  nearestPlate, nearestRiver, nearestLake, nearestCurrent, oscarAt, windZone, formatElev,
} from '../lib/true-earth/pick';
import {
  fetchRainViewerMaps, fetchGoesImage, fetchOvationGrid, fetchEonetEvents, sampleOvation, GOES_SATS,
} from '../lib/true-earth/phase2-feeds';
import { composeCloudWeatherCanvas, composeAuroraCanvas } from '../lib/true-earth/compose';
import { createAuroraCurtains } from '../lib/true-earth/aurora';
import {
  fetchMilitaryFlights, fetchRegionalFlights, fetchUpcomingLaunches,
  DEFAULT_REGIONAL, FLIGHT_REFRESH_MS, LAUNCH_REFRESH_MS,
} from '../lib/true-earth/phase3-feeds';
import { composeEsriEquirect, esriZoomForDistance } from '../lib/true-earth/esri';
import { footprintRing, horizonFootprint } from '../lib/true-earth/passes';

function lonLatToVec(lat, lon, r = 1) {
  const [x, y, z] = latLonToXYZ(lat, lon, r);
  return new THREE.Vector3(x, y, z);
}

const earthVert = `
varying vec2 vUv; varying vec3 vObjN; varying vec3 vViewN; varying vec3 vPos;
varying vec3 vWorldN; varying vec3 vWorldPos;
void main(){
  vUv = uv; vPos = position;
  vObjN = normalize(normal);
  vViewN = normalize(normalMatrix * normal);
  vWorldN = normalize(mat3(modelMatrix) * normal);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}`;

const earthFrag = `
uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D bathyMap;
uniform vec3 sunDir; uniform vec3 sunDirWorld; uniform float imageryOn; uniform float bathyOn; uniform float reliefOn;
uniform float realSunOn;
varying vec2 vUv; varying vec3 vObjN; varying vec3 vViewN; varying vec3 vPos;
varying vec3 vWorldN; varying vec3 vWorldPos;
void main(){
  vec3 day = texture2D(dayMap, vUv).rgb;
  vec2 nightTexel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
  vec3 night = texture2D(nightMap, vUv).rgb * 0.28;
  night += texture2D(nightMap, vUv + vec2(nightTexel.x, 0.0)).rgb * 0.12;
  night += texture2D(nightMap, vUv - vec2(nightTexel.x, 0.0)).rgb * 0.12;
  night += texture2D(nightMap, vUv + vec2(0.0, nightTexel.y)).rgb * 0.12;
  night += texture2D(nightMap, vUv - vec2(0.0, nightTexel.y)).rgb * 0.12;
  night += texture2D(nightMap, vUv + nightTexel).rgb * 0.06;
  night += texture2D(nightMap, vUv - nightTexel).rgb * 0.06;
  night += texture2D(nightMap, vUv + vec2(nightTexel.x, -nightTexel.y)).rgb * 0.06;
  night += texture2D(nightMap, vUv + vec2(-nightTexel.x, nightTexel.y)).rgb * 0.06;
  if (imageryOn < 0.5) { day = vec3(0.04, 0.09, 0.16); night = vec3(0.01, 0.02, 0.04); }
  float ocean = smoothstep(0.012, 0.002, day.r + day.g * 0.5 - day.b * 0.35);
  if (bathyOn > 0.5) {
    vec4 bt = texture2D(bathyMap, vUv);
    day = mix(day, bt.rgb, bt.a * ocean);
  }
  vec3 n = normalize(vObjN);
  vec3 Lobj = normalize(sunDir);
  float ndotl = dot(n, Lobj);
  float lambert = clamp(ndotl, 0.0, 1.0);
  float dayMix = realSunOn > 0.5 ? smoothstep(-0.015, 0.10, ndotl) : 1.0;
  float lightsOn = realSunOn > 0.5 ? (1.0 - smoothstep(-0.04, 0.015, ndotl)) : 0.0;
  vec3 lit = day * (0.58 + 1.34 * lambert);
  float dayLuma = dot(lit, vec3(0.299, 0.587, 0.114));
  lit = mix(vec3(dayLuma), lit, 1.16);
  vec3 Nw = normalize(vWorldN);
  vec3 Vw = normalize(cameraPosition - vWorldPos);
  vec3 Lw = normalize(sunDirWorld);
  vec3 Hw = normalize(Lw + Vw);
  float spec = pow(max(dot(Nw, Hw), 0.0), 42.0) * ocean * lambert;
  lit += vec3(0.86, 0.93, 1.0) * spec * 0.55;
  vec3 nightOcean = vec3(0.00152, 0.00273, 0.00605);
  float landLuma = dot(day, vec3(0.299, 0.587, 0.114));
  vec3 faintLand = mix(vec3(landLuma), day, 0.28) * 0.070;
  vec3 nightLand = mix(vec3(0.00395, 0.00607, 0.0144), faintLand, 0.28);
  vec3 nightGround = mix(nightLand, nightOcean, ocean);
  float citySignal = max(night.r, night.r * 0.90 + night.g * 0.22 - night.b * 0.18);
  float cityCore = smoothstep(0.0036, 0.022, citySignal);
  float cityMask = pow(cityCore, 0.85) * lightsOn;
  vec3 cityGold = mix(vec3(1.00, 0.667, 0.231), vec3(1.00, 0.812, 0.439), smoothstep(0.02, 0.12, citySignal));
  vec3 city = cityGold * cityMask * (1.85 + 2.6 * citySignal);
  city = min(city, vec3(1.05, 0.84, 0.48));
  vec3 dark = nightGround + city;
  vec3 col = mix(dark, lit, dayMix);
  float graze = exp(-pow(ndotl / 0.052, 2.0));
  float duskKeep = smoothstep(-0.028, 0.018, ndotl);
  if (realSunOn > 0.5) {
    float duskAmt = graze * duskKeep;
    vec3 warmLand = mix(col, col * vec3(1.05, 0.99, 0.90), 0.18);
    col = mix(col, warmLand, duskAmt * (1.0 - ocean) * 0.70);
    vec3 coolOcean = mix(col, col * vec3(0.92, 0.96, 1.05), 0.22);
    col = mix(col, coolOcean, duskAmt * ocean);
    col += vec3(0.08, 0.045, 0.016) * duskAmt * (1.0 - ocean) * 0.08;
  }
  if (realSunOn < 0.5) col = day * (0.42 + 0.7 * clamp(dot(n, normalize(vec3(0.35, 0.55, 0.75))), 0.0, 1.0));
  if (reliefOn > 0.5) {
    float hill = clamp(dot(n, normalize(sunDir + vec3(0.15, 0.35, 0.2))) * 0.65 + 0.45, 0.35, 1.25);
    col *= mix(1.0, hill, dayMix);
  }
  float rim = pow(1.0 - max(dot(vViewN, vec3(0.0,0.0,1.0)), 0.0), 2.8);
  col += vec3(0.28, 0.58, 1.0) * rim * (0.002 + 0.50 * dayMix);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const atmoVert = `
varying vec3 vN; varying vec3 vWorldN;
void main(){
  vN = normalize(normalMatrix * normal);
  vWorldN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}`;
const atmoFrag = `
uniform vec3 sunDirWorld; uniform float realSunOn;
varying vec3 vN; varying vec3 vWorldN;
void main(){
  float fresnel = pow(0.68 - dot(vN, vec3(0.0,0.0,1.0)), 3.2);
  float sunLit = dot(normalize(vWorldN), normalize(sunDirWorld));
  float dayLimb = realSunOn > 0.5 ? smoothstep(-0.04, 0.18, sunLit) : 1.0;
  float dusk = realSunOn > 0.5 ? exp(-pow(sunLit / 0.055, 2.0)) : 0.0;
  vec3 sunColor = vec3(0.46, 0.74, 1.0);
  vec3 nightColor = vec3(0.0006, 0.0010, 0.0020);
  vec3 duskColor = vec3(0.78, 0.58, 0.32);
  vec3 col = mix(nightColor, sunColor, dayLimb);
  col = mix(col, duskColor, dusk * 0.22);
  float intensity = fresnel * (0.0004 + 1.38 * dayLimb + 0.12 * dusk);
  gl_FragColor = vec4(col, 1.0) * intensity;
}`;

const cloudVert = `
varying vec2 vUv; varying vec3 vObjN;
void main(){
  vUv = uv;
  vObjN = normalize(normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}`;
const cloudFrag = `
uniform sampler2D map; uniform float opacity; uniform vec3 sunDir; uniform float realSunOn;
varying vec2 vUv; varying vec3 vObjN;
void main(){
  vec4 tex = texture2D(map, vUv);
  if (tex.a < 0.012) discard;
  vec3 n = normalize(vObjN);
  float c = dot(n, normalize(sunDir));
  float lambert = clamp(c, 0.0, 1.0);
  float dayMix = realSunOn > 0.5 ? smoothstep(-0.015, 0.10, c) : 1.0;
  float graze = realSunOn > 0.5 ? exp(-pow(c / 0.052, 2.0)) : 0.0;
  float duskKeep = realSunOn > 0.5 ? smoothstep(-0.028, 0.018, c) : 0.0;
  vec3 dayCloud = max(tex.rgb, vec3(0.96)) * (0.86 + 0.38 * lambert);
  vec3 nightCloud = vec3(0.002, 0.003, 0.004);
  vec3 duskCloud = vec3(0.98, 0.90, 0.78);
  vec3 col = mix(nightCloud, dayCloud, dayMix);
  col = mix(col, duskCloud, graze * duskKeep * 0.18);
  float a = tex.a * opacity * mix(0.03, 1.0, dayMix);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

function disposeObject(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
    else o.material?.dispose?.();
  });
}

function lineFromLatLon(points, radiusFn, color) {
  const pos = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const ra = radiusFn(a[0], a[1]);
    const rb = radiusFn(b[0], b[1]);
    pos.push(...latLonToXYZ(a[0], a[1], ra), ...latLonToXYZ(b[0], b[1], rb));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false }));
}

function densify(flat, maxDeg = 1.4) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const out = [];
  for (let i = 0; i < pts.length; i += 1) {
    if (!i) { out.push(pts[0]); continue; }
    const a = lonLatToVec(pts[i - 1][0], pts[i - 1][1]);
    const b = lonLatToVec(pts[i][0], pts[i][1]);
    const ang = Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * 180 / Math.PI;
    const n = Math.max(1, Math.ceil(ang / maxDeg));
    for (let k = 1; k <= n; k += 1) {
      const t = k / n;
      const lat = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
      let lon = pts[i][1];
      let lon0 = pts[i - 1][1];
      if (Math.abs(lon - lon0) > 180) lon += lon < lon0 ? 360 : -360;
      out.push([lat, lon0 + (lon - lon0) * t]);
    }
  }
  return out;
}

export default function Globe({
  onReady,
  layers,
  exaggeration = 18,
  bathymetry = true,
  satGroups,
  cloudOpacity = 0.52,
  regionalCenter = DEFAULT_REGIONAL,
  rideNorad = null,
  orbitalDataView = false,
  umbraOn = true,
  magnetosphereOn = false,
  spaceWeather = null,
  apiRef,
  onInspect,
  onHover,
  onStatus,
  onRideEnded,
}) {
  const hostRef = useRef(null);
  const propsRef = useRef({
    layers, exaggeration, bathymetry, satGroups, cloudOpacity, regionalCenter, rideNorad,
    orbitalDataView, umbraOn, magnetosphereOn, spaceWeather,
    onInspect, onHover, onStatus, onReady, onRideEnded, apiRef,
  });
  propsRef.current = {
    layers, exaggeration, bathymetry, satGroups, cloudOpacity, regionalCenter, rideNorad,
    orbitalDataView, umbraOn, magnetosphereOn, spaceWeather,
    onInspect, onHover, onStatus, onReady, onRideEnded, apiRef,
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) {
      host.dataset.webgl = 'off';
      return undefined;
    }
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 700 || window.innerWidth < 700;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.08, 80);
    camera.position.set(0, 0, 4.4);

    const loader = new THREE.TextureLoader();
    const aniso = renderer.capabilities.getMaxAnisotropy();
    let loaded = 0;
    const tex = (url) => {
      const t = loader.load(url, () => {
        loaded += 1;
        if (loaded === 2 && propsRef.current.onReady) propsRef.current.onReady();
      });
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, aniso);
      t.wrapS = THREE.RepeatWrapping;
      return t;
    };
    const blankBathy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    blankBathy.needsUpdate = true;
    const uniforms = {
      dayMap: { value: tex('/textures/earth-day-2048.jpg') },
      nightMap: { value: tex('/textures/earth-night-2048.jpg') },
      bathyMap: { value: blankBathy },
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      sunDirWorld: { value: new THREE.Vector3(1, 0, 0) },
      imageryOn: { value: 1 },
      bathyOn: { value: 1 },
      reliefOn: { value: 1 },
      realSunOn: { value: 1 },
    };
    const nasaDayMap = uniforms.dayMap.value;

    const tilt = new THREE.Group();
    tilt.rotation.z = 23.4 * Math.PI / 180 * 0.6;
    tilt.rotation.x = 0.28;
    scene.add(tilt);
    const earthGroup = new THREE.Group();
    tilt.add(earthGroup);

    const segW = mobile ? 180 : 320;
    const segH = mobile ? 90 : 160;
    const earthGeo = new THREE.SphereGeometry(1, segW, segH);
    const earth = new THREE.Mesh(earthGeo, new THREE.ShaderMaterial({
      uniforms, vertexShader: earthVert, fragmentShader: earthFrag,
    }));
    earthGroup.add(earth);
    const atmoUniforms = {
      sunDirWorld: { value: new THREE.Vector3(1, 0, 0) },
      realSunOn: { value: 1 },
    };
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.12, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: atmoUniforms,
        vertexShader: atmoVert, fragmentShader: atmoFrag, side: THREE.BackSide,
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }),
    );
    scene.add(atmo);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 1.55;
    controls.maxDistance = 14;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.7;
    renderer.domElement.style.touchAction = 'none';

    const baseRot = -Math.PI / 2 - (-85 * Math.PI / 180);
    earthGroup.rotation.y = baseRot;

    const sprite = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d');
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.95)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();

    const overlay = new THREE.Group();
    earthGroup.add(overlay);
    const satRoot = new THREE.Group();
    earthGroup.add(satRoot);
    const flightRoot = new THREE.Group();
    earthGroup.add(flightRoot);
    const launchRoot = new THREE.Group();
    earthGroup.add(launchRoot);
    const swathRoot = new THREE.Group();
    earthGroup.add(swathRoot);
    const orbitalScene = createOrbitalScene({ mobile });
    earthGroup.add(orbitalScene.group);

    const blankCloud = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    blankCloud.needsUpdate = true;
    const cloudUniforms = {
      map: { value: blankCloud },
      opacity: { value: 0.52 },
      sunDir: uniforms.sunDir,
      realSunOn: uniforms.realSunOn,
    };
    const cloudMat = new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      vertexShader: cloudVert,
      fragmentShader: cloudFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const cloudShell = new THREE.Mesh(new THREE.SphereGeometry(1.03, mobile ? 64 : 96, mobile ? 40 : 64), cloudMat);
    cloudShell.name = 'clouds';
    cloudShell.visible = false;
    cloudShell.renderOrder = 4;
    earthGroup.add(cloudShell);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const auroraCurtains = createAuroraCurtains({
      mobile,
      sunDir: uniforms.sunDir.value,
      realSunOn: uniforms.realSunOn.value,
      reduceMotion,
    });
    earthGroup.add(auroraCurtains.group);

    const state = {
      etopo: null,
      oscar: null,
      plates: null,
      volcanoes: null,
      water: null,
      usgs: null,
      sats: [],
      satrecs: new Map(),
      selected: null,
      lastExag: null,
      lastBathy: null,
      lastRelief: null,
      layersBuilt: {},
      ovation: null,
      eonet: null,
      cloudsLoadedAt: 0,
      ovationLoadedAt: 0,
      eonetLoadedAt: 0,
      military: null,
      regional: null,
      launches: null,
      militaryLoadedAt: 0,
      regionalLoadedAt: 0,
      launchesLoadedAt: 0,
      regionalKey: '',
      esri: { z: 0, loading: false, tex: null },
      riding: false,
      rideSaved: null,
      feed: {
        usgs: { status: 'loading' },
        celestrak: { status: 'loading' },
        etopo: { status: 'loading' },
        clouds: { status: 'idle' },
        aurora: { status: 'idle' },
        eonet: { status: 'idle' },
        military: { status: 'idle' },
        regional: { status: 'idle' },
        launches: { status: 'idle' },
        esri: { status: 'idle' },
      },
    };

    const report = () => {
      propsRef.current.onStatus?.({
        ...state.feed,
        satCount: state.sats.length,
        quakeCount: state.usgs?.ok ? state.usgs.events.length : null,
        eonetCount: state.eonet?.ok ? state.eonet.events.length : null,
        militaryCount: state.military?.ok ? state.military.shown : null,
        regionalCount: state.regional?.ok ? state.regional.shown : null,
        launchCount: state.launches?.ok ? state.launches.count : null,
        sun: state.sun || null,
      });
    };

    const radiusFn = (lat, lon) => overlayRadius(
      state.etopo, lat, lon,
      propsRef.current.layers?.relief ? propsRef.current.exaggeration : 0,
      propsRef.current.bathymetry,
    );

    const applyDisplacement = () => {
      const reliefOn = !!propsRef.current.layers?.relief;
      const exag = reliefOn ? Number(propsRef.current.exaggeration) || 0 : 0;
      const bathy = !!propsRef.current.bathymetry && reliefOn;
      if (state.etopo && state.lastExag === exag && state.lastBathy === bathy && state.lastRelief === reliefOn) return;
      state.lastExag = exag;
      state.lastBathy = bathy;
      state.lastRelief = reliefOn;
      const pos = earthGeo.attributes.position;
      const nrm = earthGeo.attributes.normal;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
        const ll = xyzToLatLon(x, y, z);
        const elev = state.etopo ? elevationAt(state.etopo, ll.lat, ll.lon) : 0;
        const r = displacedRadius(elev == null ? 0 : elev, exag, bathy);
        const inv = 1 / (Math.hypot(x, y, z) || 1);
        pos.setXYZ(i, x * inv * r, y * inv * r, z * inv * r);
        if (nrm) nrm.setXYZ(i, x * inv, y * inv, z * inv);
      }
      pos.needsUpdate = true;
      earthGeo.computeVertexNormals();
      uniforms.bathyOn.value = bathy ? 1 : 0;
      uniforms.reliefOn.value = reliefOn && exag > 0 ? 1 : 0;
    };

    const setSun = () => {
      const s = subsolarPoint(new Date());
      uniforms.sunDir.value.copy(lonLatToVec(s.lat, s.lon));
      state.sun = s;
    };
    setSun();
    const sunTimer = setInterval(setSun, 15000);

    const clearNamed = (name) => {
      const prev = overlay.getObjectByName(name);
      if (prev) { overlay.remove(prev); disposeObject(prev); }
    };

    const buildPlates = () => {
      clearNamed('plates');
      if (!state.plates) return;
      const group = new THREE.Group();
      group.name = 'plates';
      const order = state.plates.classOrder || [];
      for (const b of state.plates.boundaries) {
        const cls = order[b[1]] || 'SUB';
        const pts = densify(b[5], 1.2);
        const line = lineFromLatLon(pts, radiusFn, PLATE_COLORS[cls] || '#ffc861');
        group.add(line);
      }
      overlay.add(group);
    };

    const buildVolcanoes = () => {
      clearNamed('volcanoes');
      if (!state.volcanoes) return;
      const list = state.volcanoes.volcanoes;
      const pos = new Float32Array(list.length * 3);
      const col = new Float32Array(list.length * 3);
      const c = new THREE.Color();
      list.forEach((v, i) => {
        pos.set(latLonToXYZ(v[0], v[1], radiusFn(v[0], v[1])), i * 3);
        c.set(v[7] === 'D1' ? '#ff4b3e' : v[7] === 'D2' || v[7] === 'D3' ? '#ff9440' : '#ffd36b');
        col.set([c.r, c.g, c.b], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({
        map: sprite, size: mobile ? 7 : 8, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.15,
      }));
      pts.name = 'volcanoes';
      overlay.add(pts);
    };

    const buildWater = () => {
      clearNamed('water');
      if (!state.water) return;
      const group = new THREE.Group();
      group.name = 'water';
      for (const river of state.water.rivers) {
        if (river[1] > 4) continue;
        group.add(lineFromLatLon(densify(river[3], 1.1), radiusFn, 0x6fc4ff));
      }
      overlay.add(group);
    };

    const shellRadii = () => {
      const reliefOn = !!propsRef.current.layers?.relief;
      const exag = reliefOn ? Number(propsRef.current.exaggeration) || 0 : 0;
      const maxLift = exag > 0 ? (8849 / 1000) * (exag / 6371.0088) : 0;
      return {
        clouds: 1.018 + maxLift + 0.014,
        aurora: auroraCurtains.midRadius(maxLift, 1.018 + maxLift + 0.014),
        maxLift,
      };
    };

    const applyShellScale = () => {
      const r = shellRadii();
      cloudShell.scale.setScalar(r.clouds / 1.03);
      auroraCurtains.setRadii(r.maxLift, r.clouds);
      cloudUniforms.opacity.value = Math.max(0.05, Math.min(1, Number(propsRef.current.cloudOpacity) || 0.52));
      cloudUniforms.realSunOn.value = propsRef.current.layers?.realSun === false ? 0 : 1;
      auroraCurtains.setRealSun(cloudUniforms.realSunOn.value);
    };

    const buildEonet = () => {
      clearNamed('eonet');
      const events = state.eonet?.ok ? state.eonet.events : [];
      if (!events.length) return;
      const pos = new Float32Array(events.length * 3);
      const col = new Float32Array(events.length * 3);
      const c = new THREE.Color();
      events.forEach((e, i) => {
        pos.set(latLonToXYZ(e.lat, e.lon, radiusFn(e.lat, e.lon) + 0.004), i * 3);
        c.set(e.color || '#ff6b3c');
        col.set([c.r, c.g, c.b], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({
        map: sprite, size: mobile ? 11 : 12, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.15,
      }));
      pts.name = 'eonet';
      overlay.add(pts);
    };

    const buildQuakes = () => {
      clearNamed('quakes');
      const events = state.usgs?.ok ? state.usgs.events : [];
      if (!events.length) return;
      const pos = new Float32Array(events.length * 3);
      const col = new Float32Array(events.length * 3);
      const c = new THREE.Color();
      events.forEach((e, i) => {
        pos.set(latLonToXYZ(e.lat, e.lon, radiusFn(e.lat, e.lon)), i * 3);
        c.set(e.depthKm < 70 ? '#ff5a3c' : e.depthKm < 300 ? '#ffd23f' : '#4da3ff');
        col.set([c.r, c.g, c.b], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({
        map: sprite, size: mobile ? 9 : 10, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.15,
      }));
      pts.name = 'quakes';
      overlay.add(pts);
    };

    const buildCurrents = () => {
      clearNamed('currents');
      const group = new THREE.Group();
      group.name = 'currents';
      for (const cur of CURRENTS) {
        const flat = cur.pts.flatMap((p) => p);
        if (cur.closed) flat.push(cur.pts[0][0], cur.pts[0][1]);
        group.add(lineFromLatLon(densify(flat, 1.4), radiusFn, cur.kind === 'warm' ? 0xff8a3d : 0x57b3ff));
      }
      overlay.add(group);
    };

    const buildOscar = () => {
      clearNamed('oscar');
      if (!state.oscar) return;
      const pos = [];
      const col = [];
      const c = new THREE.Color();
      for (let lat = -70; lat <= 70; lat += mobile ? 8 : 5) {
        for (let lon = -180; lon < 180; lon += mobile ? 8 : 5) {
          const u = sampleGrid(state.oscar.meta, state.oscar.data, lat, lon, 0);
          const v = sampleGrid(state.oscar.meta, state.oscar.data, lat, lon, 1);
          if (u == null || v == null) continue;
          const uu = u / 100; const vv = v / 100;
          const spd = Math.hypot(uu, vv);
          if (spd < 0.04) continue;
          const lat2 = lat + vv * 1.6;
          const lon2 = lon + uu * 1.6 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
          const r1 = radiusFn(lat, lon);
          const r2 = radiusFn(lat2, lon2);
          pos.push(...latLonToXYZ(lat, lon, r1), ...latLonToXYZ(lat2, lon2, r2));
          c.setRGB(0.2 + 0.8 * Math.min(1, spd / 0.8), 0.55, 0.95 - 0.4 * Math.min(1, spd / 0.8));
          col.push(c.r, c.g, c.b, c.r, c.g, c.b);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }));
      lines.name = 'oscar';
      overlay.add(lines);
    };

    const windState = { pts: null, n: mobile ? 280 : 520 };
    const buildWinds = () => {
      clearNamed('winds');
      const n = windState.n;
      const pos = new Float32Array(n * 6);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9ad8ff, transparent: true, opacity: 0.7 }));
      lines.name = 'winds';
      overlay.add(lines);
      windState.pts = Array.from({ length: n }, () => ({
        lat: Math.asin(Math.random() * 2 - 1) * 180 / Math.PI,
        lon: Math.random() * 360 - 180,
      }));
    };

    const schematicWind = (lat) => {
      const a = Math.abs(lat); const s = Math.sign(lat) || 1;
      if (a < 30) { const k = Math.sin(Math.PI * a / 30); return [-6.5 * k, -s * 3 * k]; }
      if (a < 60) { const k = Math.sin(Math.PI * (a - 30) / 30); return [8 * k, s * 2 * k]; }
      const k = Math.sin(Math.PI * (a - 60) / 30); return [-4 * k, -s * 1.5 * k];
    };

    const stepWinds = (dt) => {
      const lines = overlay.getObjectByName('winds');
      if (!lines || !windState.pts) return;
      const pos = lines.geometry.attributes.position.array;
      windState.pts.forEach((p, i) => {
        const [u, v] = schematicWind(p.lat);
        const nlat = Math.max(-89, Math.min(89, p.lat + v * dt * 0.9));
        const nlon = ((p.lon + u * dt * 0.9 / Math.max(0.15, Math.cos(p.lat * Math.PI / 180)) + 540) % 360) - 180;
        pos.set(latLonToXYZ(p.lat, p.lon, radiusFn(p.lat, p.lon)), i * 6);
        pos.set(latLonToXYZ(nlat, nlon, radiusFn(nlat, nlon)), i * 6 + 3);
        p.lat = nlat; p.lon = nlon;
      });
      lines.geometry.attributes.position.needsUpdate = true;
    };

    const satPoints = { mesh: null, track: null };
    const rebuildSatPoints = () => {
      if (satPoints.mesh) { satRoot.remove(satPoints.mesh); disposeObject(satPoints.mesh); satPoints.mesh = null; }
      const n = state.sats.length;
      const pos = new Float32Array(Math.max(1, n) * 3);
      const col = new Float32Array(Math.max(1, n) * 3);
      const c = new THREE.Color();
      const orbital = !!propsRef.current.orbitalDataView;
      state.sats.forEach((s, i) => {
        pos.set([s.x, s.y, s.z], i * 3);
        if (orbital && s.regime && REGIME_META[s.regime]) c.set(REGIME_META[s.regime].color);
        else c.set(s.group === 'stations' ? '#F2A900' : s.group === 'weather' ? '#7be36b' : s.group === 'science' ? '#5fd4ff' : s.group === 'gnss' ? '#5fd4ff' : s.group === 'geo' ? '#7be36b' : '#d0d7de');
        col.set([c.r, c.g, c.b], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setDrawRange(0, n);
      satPoints.mesh = new THREE.Points(g, new THREE.PointsMaterial({
        map: sprite, size: mobile ? 8 : 9, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.12,
      }));
      satPoints.mesh.frustumCulled = false;
      satRoot.add(satPoints.mesh);
    };

    const updateSatellites = (now) => {
      if (!propsRef.current.layers?.satellites) {
        satRoot.visible = false;
        syncOrbitalScene(now);
        return;
      }
      satRoot.visible = true;
      const orbital = !!propsRef.current.orbitalDataView;
      state.sats.forEach((s) => {
        const rec = state.satrecs.get(s.norad);
        if (!rec) return;
        const raw = propagateGp(rec, now);
        if (!raw) { s.ok = false; return; }
        const telem = liveTelemetry(rec, now);
        const p = applyDisplayRadius(raw, orbital);
        Object.assign(s, telem || {}, p, { ok: true, rTrue: raw.rTrue });
      });
      if (!satPoints.mesh || satPoints.mesh.geometry.attributes.position.count < state.sats.length) rebuildSatPoints();
      const pos = satPoints.mesh.geometry.attributes.position;
      const col = satPoints.mesh.geometry.attributes.color;
      const tint = new THREE.Color();
      state.sats.forEach((s, i) => {
        pos.setXYZ(i, s.x, s.y, s.z);
        if (col) {
          if (orbital && s.regime && REGIME_META[s.regime]) tint.set(REGIME_META[s.regime].color);
          else tint.set(s.group === 'stations' ? '#F2A900' : s.group === 'weather' ? '#7be36b' : s.group === 'science' ? '#5fd4ff' : s.group === 'gnss' ? '#5fd4ff' : s.group === 'geo' ? '#7be36b' : '#d0d7de');
          col.setXYZ(i, tint.r, tint.g, tint.b);
        }
      });
      pos.needsUpdate = true;
      if (col) col.needsUpdate = true;
      satPoints.mesh.geometry.setDrawRange(0, state.sats.length);
      satPoints.mesh.material.size = orbital ? (mobile ? 7 : 8) : (mobile ? 8 : 9);
      const selectedNorad = state.selected?.norad || propsRef.current.rideNorad;
      if (selectedNorad) {
        const rec = state.satrecs.get(selectedNorad);
        const live = state.sats.find((s) => s.norad === selectedNorad);
        if (rec && live?.ok) {
          const track = orbitTrack(rec, now, mobile ? 64 : 96, orbital);
          if (satPoints.track) { satRoot.remove(satPoints.track); disposeObject(satPoints.track); }
          const arr = [];
          for (let i = 0; i < track.length - 1; i += 1) {
            arr.push(track[i].x, track[i].y, track[i].z, track[i + 1].x, track[i + 1].y, track[i + 1].z);
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
          satPoints.track = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xF2A900, transparent: true, opacity: 0.85 }));
          satRoot.add(satPoints.track);
          drawSatSwath(live, track);
        }
      } else {
        clearSwath();
      }
      syncOrbitalScene(now);
    };

    const flightRadius = (ac) => {
      const ground = ac.alt_baro === 'ground' || ac.alt_baro == null;
      const ft = ground ? 0 : Number(ac.alt_baro);
      const km = Number.isFinite(ft) ? ft * 0.0003048 : 0;
      return radiusFn(ac.lat, ac.lon) + 0.012 + Math.min(0.038, km / 320);
    };

    const makeAircraftMesh = (color) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.018);
      shape.lineTo(0.011, -0.012);
      shape.lineTo(0, -0.006);
      shape.lineTo(-0.011, -0.012);
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color, side: THREE.DoubleSide, depthWrite: false, transparent: true, opacity: 0.95,
      }));
    };

    const orientAircraft = (mesh, ac) => {
      const r = flightRadius(ac);
      const pos = lonLatToVec(ac.lat, ac.lon, r);
      mesh.position.copy(pos);
      const up = pos.clone().normalize();
      const track = Number.isFinite(ac.track) ? ac.track : 0;
      const north = new THREE.Vector3(0, 1, 0);
      const east = new THREE.Vector3().crossVectors(north, up);
      if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
      east.normalize();
      const n2 = new THREE.Vector3().crossVectors(up, east).normalize();
      const heading = n2.multiplyScalar(Math.cos(track * Math.PI / 180))
        .add(east.multiplyScalar(Math.sin(track * Math.PI / 180)))
        .normalize();
      const look = pos.clone().add(heading);
      mesh.up.copy(up);
      mesh.lookAt(look);
    };

    const clearGroup = (group) => {
      group.children.slice().forEach((ch) => { group.remove(ch); disposeObject(ch); });
    };

    const buildFlights = () => {
      clearGroup(flightRoot);
      const L = propsRef.current.layers || {};
      const addList = (list, color, kind) => {
        if (!list?.length) return;
        list.forEach((ac) => {
          const mesh = makeAircraftMesh(color);
          mesh.userData = { kind, hex: ac.hex };
          orientAircraft(mesh, ac);
          flightRoot.add(mesh);
        });
      };
      if (L.military && state.military?.ok) addList(state.military.aircraft, 0xe23b3b, 'military');
      if (L.regional && state.regional?.ok) addList(state.regional.aircraft, 0xF2A900, 'regional');
    };

    const buildLaunches = () => {
      clearGroup(launchRoot);
      const list = state.launches?.ok ? state.launches.launches : [];
      if (!list.length) return;
      list.forEach((ln) => {
        const r = radiusFn(ln.lat, ln.lon) + 0.01;
        const mesh = new THREE.Mesh(
          new THREE.ConeGeometry(0.012, 0.028, 8),
          new THREE.MeshBasicMaterial({ color: 0x5fd4ff, depthWrite: false }),
        );
        const pos = lonLatToVec(ln.lat, ln.lon, r);
        mesh.position.copy(pos);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize());
        mesh.userData = { kind: 'launch', id: ln.id };
        launchRoot.add(mesh);
      });
    };

    const clearSwath = () => {
      swathRoot.children.slice().forEach((ch) => { swathRoot.remove(ch); disposeObject(ch); });
    };

    const drawSatSwath = (live, track) => {
      clearSwath();
      if (!live?.ok) return;
      const ring = footprintRing(live.lat, live.lon, live.altKm, mobile ? 48 : 72);
      const ringPos = [];
      for (let i = 0; i < ring.length - 1; i += 1) {
        const a = ring[i]; const b = ring[i + 1];
        ringPos.push(
          ...latLonToXYZ(a.lat, a.lon, radiusFn(a.lat, a.lon) + 0.003),
          ...latLonToXYZ(b.lat, b.lon, radiusFn(b.lat, b.lon) + 0.003),
        );
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(ringPos, 3));
      swathRoot.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({
        color: 0x7be36b, transparent: true, opacity: 0.9, depthWrite: false,
      })));
      swathRoot.add(makeNadirCone([live.x, live.y, live.z], ring, radiusFn));
      if (track?.length) {
        const gpos = [];
        for (let i = 0; i < track.length - 1; i += 1) {
          const a = track[i]; const b = track[i + 1];
          gpos.push(
            ...latLonToXYZ(a.lat, a.lon, radiusFn(a.lat, a.lon) + 0.002),
            ...latLonToXYZ(b.lat, b.lon, radiusFn(b.lat, b.lon) + 0.002),
          );
        }
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
        swathRoot.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({
          color: 0xF2A900, transparent: true, opacity: 0.7, depthWrite: false,
        })));
      }
    };

    const pickRegimeSamples = (regime, limit) => {
      const hits = state.sats.filter((s) => s.ok && s.regime === regime);
      const named = hits.filter((s) => /ISS|ZARYA|NOAA|GOES|GPS|NAVSTAR/i.test(s.name || ''));
      const rest = hits.filter((s) => !named.includes(s));
      return [...named, ...rest].slice(0, limit);
    };

    const syncOrbitalScene = (now) => {
      const on = !!propsRef.current.orbitalDataView;
      orbitalScene.setVisible(on);
      controls.maxDistance = on ? 28 : 14;
      if (!on) {
        orbitalScene.setTracks([]);
        return;
      }
      orbitalScene.setUmbra(uniforms.sunDir.value, propsRef.current.umbraOn !== false);
      state.magnetosphere = orbitalScene.setMagnetosphere(
        propsRef.current.spaceWeather,
        !!propsRef.current.magnetosphereOn,
      );
      const samples = [
        ...pickRegimeSamples('LEO', mobile ? 2 : 3),
        ...pickRegimeSamples('MEO', mobile ? 2 : 3),
        ...pickRegimeSamples('GEO', mobile ? 2 : 3),
        ...pickRegimeSamples('HEO', 1),
      ];
      const selected = state.selected?.norad;
      const trackSets = [];
      samples.forEach((s) => {
        if (s.norad === selected) return;
        const rec = state.satrecs.get(s.norad);
        if (!rec) return;
        trackSets.push({
          pts: orbitTrack(rec, now, mobile ? 48 : 72, true),
          color: REGIME_META[s.regime]?.color || '#F2A900',
        });
      });
      orbitalScene.setTracks(trackSets);
    };

    const syncLayers = async () => {
      const L = propsRef.current.layers || {};
      uniforms.imageryOn.value = (L.imagery === false && !L.esri) ? 0 : 1;
      uniforms.realSunOn.value = L.realSun === false ? 0 : 1;
      atmo.visible = L.atmosphere !== false;
      applyDisplacement();
      syncEsri().catch(() => {});

      const need = async (flag, key, loaderFn, builder) => {
        if (!L[flag]) { clearNamed(key); return; }
        if (!state.layersBuilt[key]) {
          await loaderFn();
          state.layersBuilt[key] = true;
        }
        if (!overlay.getObjectByName(key)) builder();
      };

      await need('plates', 'plates', async () => {
        if (!state.plates) state.plates = await fetch('/true-earth/plates.json').then((r) => { if (!r.ok) throw new Error('plates'); return r.json(); });
      }, buildPlates);
      await need('volcanoes', 'volcanoes', async () => {
        if (!state.volcanoes) state.volcanoes = await fetch('/true-earth/volcanoes.json').then((r) => { if (!r.ok) throw new Error('volcanoes'); return r.json(); });
      }, buildVolcanoes);
      await need('water', 'water', async () => {
        if (!state.water) state.water = await fetch('/true-earth/water.json').then((r) => { if (!r.ok) throw new Error('water'); return r.json(); });
      }, buildWater);
      await need('earthquakes', 'quakes', async () => {
        if (!state.usgs) {
          state.usgs = await fetchUsgsDay();
          state.feed.usgs = state.usgs.ok
            ? { status: 'live', fetchedAt: state.usgs.fetchedAt, count: state.usgs.events.length, source: state.usgs.source }
            : { status: 'unavailable', fetchedAt: state.usgs.fetchedAt, error: state.usgs.error, source: state.usgs.source };
          report();
        }
      }, buildQuakes);
      await need('currents', 'currents', async () => {}, buildCurrents);
      await need('oscar', 'oscar', async () => {
        if (!state.oscar) state.oscar = await loadGrid('/true-earth/ocean', 'oscar_2008_2017_mean_1deg');
      }, buildOscar);
      await need('winds', 'winds', async () => {}, buildWinds);
      await need('eonet', 'eonet', async () => {
        if (!state.eonet) await loadEonet();
      }, buildEonet);

      if (L.satellites) await ensureSatellites();
      else satRoot.visible = false;

      await syncPhase2Shells();
      await syncPhase3Feeds();
    };

    const loadMilitary = async () => {
      if (state.militaryPromise) return state.militaryPromise;
      state.militaryPromise = (async () => {
        const cap = mobile ? 80 : 180;
        state.military = await fetchMilitaryFlights({ cap });
        state.militaryLoadedAt = Date.now();
        state.feed.military = state.military.ok
          ? {
            status: 'live',
            fetchedAt: state.military.fetchedAt,
            count: state.military.count,
            shown: state.military.shown,
            source: state.military.source,
          }
          : {
            status: 'unavailable',
            fetchedAt: state.military.fetchedAt,
            error: state.military.error,
            source: state.military.source,
          };
        report();
      })();
      try { await state.militaryPromise; } finally { state.militaryPromise = null; }
    };

    const regionalQuery = () => {
      const c = propsRef.current.regionalCenter || DEFAULT_REGIONAL;
      return {
        lat: Number(c.lat) || DEFAULT_REGIONAL.lat,
        lon: Number(c.lon) || DEFAULT_REGIONAL.lon,
        dist: Number(c.dist) || DEFAULT_REGIONAL.dist,
      };
    };

    const loadRegional = async () => {
      if (state.regionalPromise) return state.regionalPromise;
      const q = regionalQuery();
      const key = `${q.lat.toFixed(3)},${q.lon.toFixed(3)},${q.dist}`;
      state.regionalPromise = (async () => {
        const cap = mobile ? 48 : 140;
        state.regional = await fetchRegionalFlights(q, { cap });
        state.regionalLoadedAt = Date.now();
        state.regionalKey = key;
        state.feed.regional = state.regional.ok
          ? {
            status: 'live',
            fetchedAt: state.regional.fetchedAt,
            count: state.regional.count,
            shown: state.regional.shown,
            source: state.regional.source,
            center: state.regional.center,
          }
          : {
            status: 'unavailable',
            fetchedAt: state.regional.fetchedAt,
            error: state.regional.error,
            source: state.regional.source,
            center: state.regional.center,
          };
        report();
      })();
      try { await state.regionalPromise; } finally { state.regionalPromise = null; }
    };

    const loadLaunches = async () => {
      if (state.launchesPromise) return state.launchesPromise;
      state.launchesPromise = (async () => {
        state.launches = await fetchUpcomingLaunches();
        state.launchesLoadedAt = Date.now();
        state.feed.launches = state.launches.ok
          ? {
            status: 'live',
            fetchedAt: state.launches.fetchedAt,
            count: state.launches.count,
            source: state.launches.source,
            sourceLabel: state.launches.sourceLabel,
          }
          : {
            status: 'unavailable',
            fetchedAt: state.launches.fetchedAt,
            error: state.launches.error,
            source: state.launches.source,
            sourceLabel: state.launches.sourceLabel,
          };
        report();
      })();
      try { await state.launchesPromise; } finally { state.launchesPromise = null; }
    };

    const syncPhase3Feeds = async () => {
      const L = propsRef.current.layers || {};
      if (L.military) {
        if (!state.militaryLoadedAt || Date.now() - state.militaryLoadedAt > FLIGHT_REFRESH_MS) await loadMilitary();
      } else {
        state.military = state.military && !L.military ? state.military : state.military;
      }
      if (L.regional) {
        const q = regionalQuery();
        const key = `${q.lat.toFixed(3)},${q.lon.toFixed(3)},${q.dist}`;
        if (!state.regionalLoadedAt || state.regionalKey !== key || Date.now() - state.regionalLoadedAt > FLIGHT_REFRESH_MS) {
          await loadRegional();
        }
      }
      if (L.launches) {
        if (!state.launchesLoadedAt || Date.now() - state.launchesLoadedAt > LAUNCH_REFRESH_MS) await loadLaunches();
      }
      flightRoot.visible = !!(L.military || L.regional);
      launchRoot.visible = !!L.launches;
      if (L.military || L.regional) buildFlights();
      else clearGroup(flightRoot);
      if (L.launches) buildLaunches();
      else clearGroup(launchRoot);
    };

    const syncEsri = async () => {
      const L = propsRef.current.layers || {};
      if (!L.esri) {
        if (uniforms.dayMap.value !== nasaDayMap) uniforms.dayMap.value = nasaDayMap;
        state.feed.esri = { status: 'off' };
        return;
      }
      const z = esriZoomForDistance(camera.position.length(), mobile);
      if (state.esri.tex && state.esri.z === z) {
        uniforms.dayMap.value = state.esri.tex;
        return;
      }
      if (state.esri.loading) return;
      state.esri.loading = true;
      state.feed.esri = { status: 'loading', z };
      report();
      try {
        const mosaic = await composeEsriEquirect({ z, width: mobile ? 1024 : (z >= 4 ? 2048 : 2048) });
        if (state.esri.tex) state.esri.tex.dispose();
        const texE = new THREE.CanvasTexture(mosaic.canvas);
        texE.colorSpace = THREE.SRGBColorSpace;
        texE.wrapS = THREE.RepeatWrapping;
        texE.anisotropy = Math.min(8, aniso);
        texE.needsUpdate = true;
        state.esri = { z, loading: false, tex: texE, loaded: mosaic.loaded, total: mosaic.total };
        if (propsRef.current.layers?.esri) uniforms.dayMap.value = texE;
        state.feed.esri = {
          status: mosaic.loaded < mosaic.total ? 'partial' : 'live',
          z,
          loaded: mosaic.loaded,
          total: mosaic.total,
          source: 'Esri World Imagery',
        };
      } catch (err) {
        state.esri.loading = false;
        uniforms.dayMap.value = nasaDayMap;
        state.feed.esri = {
          status: 'unavailable',
          error: err?.message || 'Esri imagery unavailable',
          source: 'Esri World Imagery',
        };
      }
      report();
    };

    const loadEonet = async () => {
      if (state.eonetPromise) return state.eonetPromise;
      state.eonetPromise = (async () => {
        state.eonet = await fetchEonetEvents();
        state.eonetLoadedAt = Date.now();
        state.feed.eonet = state.eonet.ok
          ? {
            status: 'live',
            fetchedAt: state.eonet.fetchedAt,
            count: state.eonet.events.length,
            source: state.eonet.source,
          }
          : {
            status: 'unavailable',
            fetchedAt: state.eonet.fetchedAt,
            error: state.eonet.error,
            source: state.eonet.source,
          };
        report();
      })();
      try { await state.eonetPromise; } finally { state.eonetPromise = null; }
    };

    const loadClouds = async () => {
      if (state.cloudsPromise) return state.cloudsPromise;
      state.cloudsPromise = loadCloudsNow();
      try { await state.cloudsPromise; } finally { state.cloudsPromise = null; }
    };

    const loadCloudsNow = async () => {
      state.feed.clouds = { status: 'loading' };
      report();
      const rainviewer = await fetchRainViewerMaps();
      const goesImages = {};
      await Promise.all(GOES_SATS.map(async (sat) => {
        goesImages[sat.id] = await fetchGoesImage(sat, mobile);
      }));
      const goesOk = GOES_SATS.filter((s) => goesImages[s.id]?.ok);
      try {
        const composed = await composeCloudWeatherCanvas({ mobile, rainviewer, goesImages });
        if (cloudUniforms.map.value && cloudUniforms.map.value !== blankCloud) cloudUniforms.map.value.dispose();
        const texCloud = new THREE.CanvasTexture(composed.canvas);
        texCloud.colorSpace = THREE.SRGBColorSpace;
        texCloud.wrapS = THREE.RepeatWrapping;
        texCloud.wrapT = THREE.ClampToEdgeWrapping;
        texCloud.magFilter = THREE.LinearFilter;
        texCloud.minFilter = THREE.LinearFilter;
        texCloud.generateMipmaps = false;
        texCloud.anisotropy = Math.min(8, aniso);
        texCloud.needsUpdate = true;
        cloudUniforms.map.value = texCloud;
        cloudMat.needsUpdate = true;
        const radarTime = rainviewer.radar?.iso || null;
        const goesTime = goesOk.map((s) => goesImages[s.id].observedAt).filter(Boolean).sort().at(-1) || null;
        const partial = !rainviewer.ok || goesOk.length < GOES_SATS.length;
        state.feed.clouds = {
          status: partial ? 'partial' : 'live',
          fetchedAt: new Date().toISOString(),
          rainviewer,
          goes: GOES_SATS.map((s) => ({
            id: s.id,
            title: s.title,
            ok: !!goesImages[s.id]?.ok,
            observedAt: goesImages[s.id]?.observedAt || null,
            preview: s.preview,
            error: goesImages[s.id]?.error || null,
          })),
          radarTime,
          goesTime,
          infraredAvailable: !!rainviewer.infraredAvailable,
          radarOk: composed.radarOk,
          goesOk: composed.goesOk,
          source: 'NOAA GOES GeoColor + RainViewer radar',
        };
        state.cloudsLoadedAt = Date.now();
      } catch (err) {
        cloudShell.visible = false;
        if (cloudUniforms.map.value && cloudUniforms.map.value !== blankCloud) cloudUniforms.map.value.dispose();
        cloudUniforms.map.value = blankCloud;
        state.feed.clouds = {
          status: 'unavailable',
          fetchedAt: new Date().toISOString(),
          rainviewer,
          goes: GOES_SATS.map((s) => ({
            id: s.id,
            title: s.title,
            ok: !!goesImages[s.id]?.ok,
            observedAt: goesImages[s.id]?.observedAt || null,
            preview: s.preview,
            error: goesImages[s.id]?.error || null,
          })),
          error: err?.message || 'Live clouds unavailable',
          source: 'NOAA GOES GeoColor + RainViewer radar',
        };
      }
      report();
    };

    const loadAurora = async () => {
      if (state.auroraPromise) return state.auroraPromise;
      state.auroraPromise = loadAuroraNow();
      try { await state.auroraPromise; } finally { state.auroraPromise = null; }
    };

    const loadAuroraNow = async () => {
      state.feed.aurora = { status: 'loading' };
      report();
      state.ovation = await fetchOvationGrid();
      state.ovationLoadedAt = Date.now();
      if (!state.ovation.ok) {
        auroraCurtains.clearTexture();
        state.feed.aurora = {
          status: 'unavailable',
          fetchedAt: state.ovation.fetchedAt,
          error: state.ovation.error,
          source: state.ovation.source,
        };
        report();
        return;
      }
      try {
        const canvas = composeAuroraCanvas(state.ovation);
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        const texA = new THREE.DataTexture(pixels.data, canvas.width, canvas.height);
        texA.colorSpace = THREE.NoColorSpace;
        texA.wrapS = THREE.RepeatWrapping;
        texA.flipY = true;
        texA.minFilter = THREE.LinearFilter;
        texA.magFilter = THREE.LinearFilter;
        texA.needsUpdate = true;
        auroraCurtains.setTexture(texA);
        state.feed.aurora = {
          status: 'live',
          fetchedAt: state.ovation.fetchedAt,
          observationTime: state.ovation.observationTime,
          forecastTime: state.ovation.forecastTime,
          maxIntensity: state.ovation.maxIntensity,
          source: state.ovation.source,
        };
      } catch (err) {
        auroraCurtains.clearTexture();
        state.feed.aurora = {
          status: 'unavailable',
          fetchedAt: state.ovation.fetchedAt,
          error: err?.message || 'OVATION texture failed',
          source: state.ovation.source,
        };
      }
      report();
    };

    const syncPhase2Shells = async () => {
      const L = propsRef.current.layers || {};
      applyShellScale();
      if (!L.clouds) {
        cloudShell.visible = false;
      } else {
        if (!state.cloudsLoadedAt || Date.now() - state.cloudsLoadedAt > 10 * 60 * 1000) await loadClouds();
        cloudShell.visible = cloudUniforms.map.value !== blankCloud && state.feed.clouds.status !== 'unavailable';
      }
      if (!L.aurora) {
        auroraCurtains.setVisible(false);
      } else {
        if (!state.ovationLoadedAt || Date.now() - state.ovationLoadedAt > 5 * 60 * 1000) await loadAurora();
        auroraCurtains.setVisible(auroraCurtains.hasMap() && state.feed.aurora.status === 'live');
      }
      if (L.eonet && state.eonetLoadedAt && Date.now() - state.eonetLoadedAt > 5 * 60 * 1000) {
        await loadEonet();
        state.layersBuilt.eonet = false;
        clearNamed('eonet');
        buildEonet();
        state.layersBuilt.eonet = true;
      }
    };

    const ensureSatellites = async () => {
      const wanted = propsRef.current.satGroups || {};
      const active = SAT_GROUPS.filter((g) => wanted[g.id]);
      const records = [];
      const groupStatus = {};
      for (const g of active) {
        const cap = mobile && g.id === 'starlink' ? 40
          : mobile && g.id === 'gnss' ? 24
            : mobile && g.id === 'geo' ? 28
              : g.cap;
        for (const name of g.groups) {
          const result = await fetchCelestrakGroup(name, cap);
          groupStatus[name] = result;
          if (result.ok) {
            for (const rec of result.records) records.push({ rec, group: g.id });
          }
        }
      }
      const anyOk = Object.values(groupStatus).some((s) => s.ok);
      const anyFail = Object.values(groupStatus).some((s) => !s.ok);
      const fetchedAt = Object.values(groupStatus).map((s) => s.fetchedAt).filter(Boolean).sort().at(-1) || null;
      state.feed.celestrak = {
        status: !active.length ? 'off' : anyOk ? (anyFail ? 'partial' : 'live') : 'unavailable',
        fetchedAt,
        groups: groupStatus,
        source: 'CelesTrak GP JSON',
      };
      const next = [];
      const seen = new Set();
      for (const { rec, group } of records) {
        const norad = rec.NORAD_CAT_ID;
        if (seen.has(norad)) continue;
        seen.add(norad);
        let satrec = state.satrecs.get(norad);
        if (!satrec) {
          satrec = satrecFromGp(rec);
          if (satrec) state.satrecs.set(norad, satrec);
        }
        if (!satrec) continue;
        next.push({
          name: rec.OBJECT_NAME, norad, group, satrec,
          epoch: rec.EPOCH || null,
          x: 0, y: 0, z: 0, lat: 0, lon: 0, altKm: 0, speedKmS: 0, ok: false,
        });
      }
      state.sats = next;
      rebuildSatPoints();
      report();
    };

    const loadEtopo = async () => {
      try {
        state.etopo = await loadGrid('/true-earth/ocean', 'etopo2022_30m');
        const texData = buildBathymetryTextureData(state.etopo);
        const t = new THREE.DataTexture(texData.px, texData.width, texData.height);
        t.needsUpdate = true;
        t.flipY = true;
        t.wrapS = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearFilter;
        uniforms.bathyMap.value = t;
        state.feed.etopo = {
          status: 'observed',
          source: 'NOAA NCEI ETOPO 2022, 0.5° point samples',
          min: state.etopo.meta.min,
          max: state.etopo.meta.max,
        };
        state.lastExag = null;
        applyDisplacement();
        overlay.children.slice().forEach((ch) => { overlay.remove(ch); disposeObject(ch); });
        syncLayers();
        report();
      } catch (err) {
        state.feed.etopo = { status: 'unavailable', error: err?.message || 'ETOPO grid unavailable' };
        report();
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const highlight = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xF2A900, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    highlight.visible = false;
    highlight.renderOrder = 20;
    earthGroup.add(highlight);
    let downX = 0; let downY = 0; let dragging = false;
    const pickPx = () => (mobile ? 22 : 16);
    const projectLocal = (x, y, z, rect) => {
      const tmp = new THREE.Vector3(x, y, z);
      earthGroup.localToWorld(tmp);
      tmp.project(camera);
      if (tmp.z > 1) return null;
      return {
        x: (tmp.x * 0.5 + 0.5) * rect.width,
        y: (-tmp.y * 0.5 + 0.5) * rect.height,
      };
    };
    const nearestScreen = (items, cx, cy, rect, getXYZ) => {
      let best = null;
      let bestPx = pickPx();
      for (const item of items) {
        const xyz = getXYZ(item);
        if (!xyz) continue;
        const p = projectLocal(xyz[0], xyz[1], xyz[2], rect);
        if (!p) continue;
        const d = Math.hypot(p.x - (cx - rect.left), p.y - (cy - rect.top));
        if (d < bestPx) { bestPx = d; best = item; }
      }
      return best ? { item: best, px: bestPx } : null;
    };
    const kmTolerance = () => {
      const dist = Math.max(camera.position.length() - 1, 0.08);
      const kmPerPx = dist * 2 * Math.tan((camera.fov * Math.PI) / 360) / Math.max(host.clientHeight, 1) * 6371;
      return Math.max(50, kmPerPx * (mobile ? 18 : 12));
    };
    const surfaceHit = (cx, cy, rect) => {
      pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const earthHits = raycaster.intersectObject(earth);
      if (!earthHits.length) return null;
      const local = earthGroup.worldToLocal(earthHits[0].point.clone());
      return xyzToLatLon(local.x, local.y, local.z);
    };
    const resolveHit = (cx, cy) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const L = propsRef.current.layers || {};
      const markerHits = [];
      if (L.satellites && state.sats.length) {
        const satHit = nearestScreen(state.sats.filter((s) => s.ok), cx, cy, rect, (s) => [s.x, s.y, s.z]);
        if (satHit) markerHits.push({ kind: 'satellite', ...satHit });
      }
      if (L.military && state.military?.ok) {
        const milHit = nearestScreen(state.military.aircraft, cx, cy, rect, (ac) => latLonToXYZ(ac.lat, ac.lon, flightRadius(ac)));
        if (milHit) markerHits.push({ kind: 'flight', military: true, ...milHit });
      }
      if (L.regional && state.regional?.ok) {
        const civHit = nearestScreen(state.regional.aircraft, cx, cy, rect, (ac) => latLonToXYZ(ac.lat, ac.lon, flightRadius(ac)));
        if (civHit) markerHits.push({ kind: 'flight', military: false, ...civHit });
      }
      if (L.launches && state.launches?.ok) {
        const lnHit = nearestScreen(state.launches.launches, cx, cy, rect, (ln) => latLonToXYZ(ln.lat, ln.lon, radiusFn(ln.lat, ln.lon) + 0.01));
        if (lnHit) markerHits.push({ kind: 'launch', ...lnHit });
      }
      if (L.eonet && state.eonet?.ok) {
        const eonetHit = nearestScreen(state.eonet.events, cx, cy, rect, (e) => latLonToXYZ(e.lat, e.lon, radiusFn(e.lat, e.lon) + 0.004));
        if (eonetHit) markerHits.push({ kind: 'eonet', ...eonetHit });
      }
      if (L.earthquakes && state.usgs?.ok) {
        const quakeHit = nearestScreen(state.usgs.events, cx, cy, rect, (q) => latLonToXYZ(q.lat, q.lon, radiusFn(q.lat, q.lon)));
        if (quakeHit) markerHits.push({ kind: 'earthquake', ...quakeHit });
      }
      if (L.volcanoes && state.volcanoes?.volcanoes) {
        const volcHit = nearestScreen(state.volcanoes.volcanoes, cx, cy, rect, (v) => latLonToXYZ(v[0], v[1], radiusFn(v[0], v[1])));
        if (volcHit) markerHits.push({ kind: 'volcano', ...volcHit });
      }
      markerHits.sort((a, b) => a.px - b.px);
      const marker = markerHits[0];
      if (marker?.kind === 'satellite') {
        const sat = marker.item;
        const rec = state.satrecs.get(sat.norad);
        const raw = propagateGp(rec, new Date()) || sat;
        const live = applyDisplayRadius(raw, !!propsRef.current.orbitalDataView);
        const telem = liveTelemetry(rec, new Date()) || {};
        const elements = elementsFromSatrec(rec);
        return {
          kind: 'satellite',
          name: sat.name,
          norad: sat.norad,
          group: sat.group,
          epoch: sat.epoch || null,
          altKm: live.altKm,
          speedKmS: live.speedKmS,
          lat: live.lat,
          lon: live.lon,
          inclinationDeg: telem.inclinationDeg ?? elements?.inclinationDeg ?? null,
          periodMin: telem.periodMin ?? elements?.periodMin ?? null,
          apogeeKm: telem.apogeeKm ?? elements?.apogeeKm ?? null,
          perigeeKm: telem.perigeeKm ?? elements?.perigeeKm ?? null,
          eccentricity: telem.eccentricity ?? elements?.eccentricity ?? null,
          illumination: telem.illumination || 'unavailable',
          regime: telem.regime || classifyRegime({
            altKm: live.altKm,
            perigeeKm: elements?.perigeeKm,
            apogeeKm: elements?.apogeeKm,
            eccentricity: elements?.eccentricity,
            periodMin: elements?.periodMin,
          }),
          fetchedAt: state.feed.celestrak.fetchedAt,
          source: 'CelesTrak GP + satellite.js SGP4',
          badge: 'live',
          highlight: [live.x, live.y, live.z],
          footprint: horizonFootprint(live.altKm),
        };
      }
      if (marker?.kind === 'flight') {
        const ac = marker.item;
        return {
          kind: 'flight',
          military: !!marker.military,
          aircraft: ac,
          lat: ac.lat,
          lon: ac.lon,
          badge: 'live',
          source: 'adsb.lol',
          fetchedAt: marker.military ? state.military?.fetchedAt : state.regional?.fetchedAt,
          highlight: latLonToXYZ(ac.lat, ac.lon, flightRadius(ac)),
        };
      }
      if (marker?.kind === 'launch') {
        const ln = marker.item;
        return {
          kind: 'launch',
          launch: ln,
          lat: ln.lat,
          lon: ln.lon,
          badge: 'live',
          source: state.launches.source,
          sourceLabel: state.launches.sourceLabel,
          fetchedAt: state.launches.fetchedAt,
          highlight: latLonToXYZ(ln.lat, ln.lon, radiusFn(ln.lat, ln.lon) + 0.01),
        };
      }
      const ll = surfaceHit(cx, cy, rect);
      if (!ll && !marker) return null;
      const elev = ll && state.etopo ? elevationAt(state.etopo, ll.lat, ll.lon) : null;
      const tol = kmTolerance();
      const auroraPct = (L.aurora && state.ovation?.ok && ll)
        ? sampleOvation(state.ovation, ll.lat, ll.lon)
        : null;
      const auroraInfo = (auroraPct != null && auroraPct >= 3) ? {
        probability: auroraPct,
        observationTime: state.ovation.observationTime,
        forecastTime: state.ovation.forecastTime,
        source: state.ovation.source,
      } : null;
      if (marker?.kind === 'eonet') {
        const ev = marker.item;
        return {
          kind: 'eonet',
          event: ev,
          lat: ev.lat,
          lon: ev.lon,
          elevationM: elev,
          badge: 'live',
          source: 'NASA EONET',
          fetchedAt: state.eonet.fetchedAt,
          aurora: auroraInfo,
          highlight: latLonToXYZ(ev.lat, ev.lon, radiusFn(ev.lat, ev.lon) + 0.004),
        };
      }
      if (marker?.kind === 'earthquake') {
        const q = marker.item;
        return {
          kind: 'earthquake',
          quake: q,
          lat: q.lat,
          lon: q.lon,
          elevationM: elev,
          badge: 'live',
          source: state.usgs.source,
          fetchedAt: state.usgs.fetchedAt,
          aurora: auroraInfo,
          highlight: latLonToXYZ(q.lat, q.lon, radiusFn(q.lat, q.lon)),
        };
      }
      if (marker?.kind === 'volcano') {
        const v = marker.item;
        return {
          kind: 'volcano',
          volcano: {
            lat: v[0], lon: v[1], elevationM: v[2], name: v[3], country: v[4], type: v[5], dating: v[6], recency: v[7],
          },
          lat: v[0],
          lon: v[1],
          badge: 'observed',
          source: 'NOAA NCEI Global Volcano Location Database · snapshot 2026-12-09',
          highlight: latLonToXYZ(v[0], v[1], radiusFn(v[0], v[1])),
        };
      }
      if (!ll) return null;
      if (auroraInfo) {
        return {
          kind: 'aurora',
          lat: ll.lat,
          lon: ll.lon,
          elevationM: elev,
          aurora: auroraInfo,
          badge: 'live',
          source: state.ovation.source,
          fetchedAt: state.ovation.fetchedAt,
          highlight: latLonToXYZ(ll.lat, ll.lon, shellRadii().aurora),
        };
      }
      if (L.plates && state.plates) {
        const plate = nearestPlate(ll.lat, ll.lon, state.plates, tol);
        if (plate) {
          return {
            kind: 'plate', plate, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'observed',
            source: 'Bird (2003) PB2002', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
          };
        }
      }
      if (L.water && state.water) {
        const river = nearestRiver(ll.lat, ll.lon, state.water, tol);
        if (river) {
          return {
            kind: 'river', river, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'observed',
            source: 'Natural Earth 1:50m', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
          };
        }
        const lake = nearestLake(ll.lat, ll.lon, state.water, tol);
        if (lake) {
          return {
            kind: 'lake', lake, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'observed',
            source: 'Natural Earth 1:50m', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
          };
        }
      }
      if (L.oscar && state.oscar) {
        const flow = oscarAt(state.oscar, ll.lat, ll.lon);
        if (flow) {
          return {
            kind: 'oscar', flow, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'observed',
            source: 'OSCAR 2008–2017 mean · 1°', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
          };
        }
      }
      if (L.currents) {
        const current = nearestCurrent(ll.lat, ll.lon, Math.max(tol, 180));
        if (current) {
          return {
            kind: 'current', current, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'schematic',
            source: 'Ocean Dynamics Atlas schematic paths', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
          };
        }
      }
      if (L.winds) {
        const zone = windZone(ll.lat);
        return {
          kind: 'wind', zone, lat: ll.lat, lon: ll.lon, elevationM: elev, badge: 'schematic',
          source: 'Three-cell teaching model · not live weather', highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
        };
      }
      return {
        kind: 'surface',
        lat: ll.lat,
        lon: ll.lon,
        elevationM: elev,
        elevLabel: formatElev(elev),
        badge: elev == null ? 'unavailable' : 'observed',
        source: 'NOAA NCEI ETOPO 2022 · 0.5° point sample',
        highlight: latLonToXYZ(ll.lat, ll.lon, radiusFn(ll.lat, ll.lon)),
      };
    };
    const setHighlight = (hit) => {
      if (!hit?.highlight) { highlight.visible = false; return; }
      highlight.position.set(hit.highlight[0], hit.highlight[1], hit.highlight[2]);
      highlight.visible = true;
    };
    const markDown = (ev) => {
      downX = ev.clientX; downY = ev.clientY; dragging = false; host.dataset.userOrbit = '1';
    };
    const onMove = (ev) => {
      if (ev.buttons) {
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 5) dragging = true;
        return;
      }
      const hit = resolveHit(ev.clientX, ev.clientY);
      renderer.domElement.style.cursor = hit && hit.kind !== 'surface' ? 'pointer' : (hit ? 'pointer' : 'grab');
      setHighlight(hit);
      propsRef.current.onHover?.(hit ? { ...hit, clientX: ev.clientX, clientY: ev.clientY } : null);
    };
    const onLeave = () => {
      renderer.domElement.style.cursor = 'grab';
      if (!state.selected) highlight.visible = false;
      propsRef.current.onHover?.(null);
    };
    const pick = (ev) => {
      const cx = ev.clientX ?? ev.changedTouches?.[0]?.clientX;
      const cy = ev.clientY ?? ev.changedTouches?.[0]?.clientY;
      if (cx == null) return;
      if (dragging || Math.hypot(cx - downX, cy - downY) > 5) return;
      const hit = resolveHit(cx, cy);
      if (!hit) return;
      state.selected = hit.kind === 'satellite' ? { norad: hit.norad } : hit;
      setHighlight(hit);
      propsRef.current.onInspect?.(hit);
    };

    const getViewCenter = () => {
      const local = earthGroup.worldToLocal(camera.position.clone());
      return xyzToLatLon(local.x, local.y, local.z);
    };

    const stopRide = (silent) => {
      if (!state.riding) return;
      state.riding = false;
      controls.enabled = true;
      if (state.rideSaved) {
        camera.position.copy(state.rideSaved.position);
        controls.target.copy(state.rideSaved.target);
        camera.up.copy(state.rideSaved.up);
        camera.updateProjectionMatrix();
        state.rideSaved = null;
      }
      if (!silent) propsRef.current.onRideEnded?.();
    };

    const startRide = (norad) => {
      const live = state.sats.find((s) => s.norad === norad && s.ok);
      if (!live) return false;
      if (!state.riding) {
        state.rideSaved = {
          position: camera.position.clone(),
          target: controls.target.clone(),
          up: camera.up.clone(),
        };
      }
      state.riding = true;
      state.selected = { norad };
      controls.enabled = false;
      host.dataset.userOrbit = '1';
      return true;
    };

    const applyOrbitalCamera = (now) => {
      if (state.riding) return;
      const on = !!propsRef.current.orbitalDataView;
      controls.maxDistance = on ? 32 : 14;
      if (on !== !!state.orbitalCamOn) {
        state.orbitalCamOn = on;
        state.orbitalCam = {
          from: camera.position.length(),
          to: on ? (mobile ? 19.2 : 20.4) : (state.orbitalSavedDist || 4.4),
          t0: now,
          dur: reduceMotion ? 0 : 1100,
        };
        if (on) state.orbitalSavedDist = camera.position.length();
        lastSat = 0;
      }
      const anim = state.orbitalCam;
      if (!anim) return;
      const u = anim.dur <= 0 ? 1 : Math.min(1, (now - anim.t0) / anim.dur);
      const ease = 1 - (1 - u) ** 3;
      const dist = anim.from + (anim.to - anim.from) * ease;
      if (camera.position.lengthSq() > 1e-8) camera.position.setLength(dist);
      if (u >= 1) state.orbitalCam = null;
    };

    const applyRideCamera = () => {
      const norad = propsRef.current.rideNorad;
      if (!norad) {
        if (state.riding) stopRide(true);
        return;
      }
      if (!state.riding) startRide(norad);
      const live = state.sats.find((s) => s.norad === norad && s.ok);
      if (!live) return;
      const satLocal = new THREE.Vector3(live.x, live.y, live.z);
      const satWorld = earthGroup.localToWorld(satLocal.clone());
      const earthWorld = earthGroup.localToWorld(new THREE.Vector3(0, 0, 0));
      const radial = satWorld.clone().sub(earthWorld).normalize();
      const rec = state.satrecs.get(norad);
      let ahead = satWorld.clone();
      if (rec) {
        const nxt = propagateGp(rec, new Date(Date.now() + 8000));
        if (nxt) {
          const shown = applyDisplayRadius(nxt, !!propsRef.current.orbitalDataView);
          ahead = earthGroup.localToWorld(new THREE.Vector3(shown.x, shown.y, shown.z));
        }
      }
      const vel = ahead.sub(satWorld);
      if (vel.lengthSq() < 1e-10) vel.copy(radial);
      else vel.normalize();
      const back = Math.max(0.28, live.r * 0.22);
      camera.position.copy(satWorld).addScaledVector(radial, back * 0.85).addScaledVector(vel, -back);
      camera.up.copy(vel);
      camera.lookAt(earthWorld);
    };

    if (propsRef.current.apiRef) {
      propsRef.current.apiRef.current = {
        getViewCenter,
        startRide,
        stopRide,
        getSatrec: (norad) => state.satrecs.get(norad) || null,
        getLiveSat: (norad) => {
          const sat = state.sats.find((s) => s.norad === norad);
          if (!sat) return null;
          const rec = state.satrecs.get(norad);
          const telem = rec ? liveTelemetry(rec, new Date()) : null;
          return {
            ...sat,
            ...(telem || {}),
            altKm: sat.altKm,
            speedKmS: sat.speedKmS,
            lat: sat.lat,
            lon: sat.lon,
            epoch: sat.epoch || null,
            ok: sat.ok,
          };
        },
        getMagnetosphere: () => state.magnetosphere || null,
      };
    }
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', markDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    renderer.domElement.addEventListener('pointerup', pick);

    const resize = () => {
      const w = host.clientWidth; const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();

    const reduce = reduceMotion;
    if (reduce) controls.enableDamping = false;
    let raf = 0; let last = 0; let visible = true; const t0 = performance.now();
    let lastSat = 0; let lastLayerSig = '';
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(host);

    loadEtopo().then(() => syncLayers());

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden || now - last < 33) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0.033);
      last = now;
      const L = propsRef.current.layers || {};
      const sig = JSON.stringify({
        L, e: propsRef.current.exaggeration, b: propsRef.current.bathymetry, s: propsRef.current.satGroups,
        rc: propsRef.current.regionalCenter,
      });
      if (sig !== lastLayerSig) {
        lastLayerSig = sig;
        state.layersBuilt = {};
        overlay.children.slice().forEach((ch) => { overlay.remove(ch); disposeObject(ch); });
        applyDisplacement();
        syncLayers().catch(() => {});
      } else {
        applyDisplacement();
        applyShellScale();
      }
      if (!reduce && !host.dataset.userOrbit && !state.riding) earthGroup.rotation.y = baseRot + ((now - t0) / 1000) * 0.035;
      auroraCurtains.setTime(reduce ? 0 : (now - t0) / 1000);
      if (L.winds && !reduce) stepWinds(dt);
      if (now - lastSat > 1000) { lastSat = now; updateSatellites(new Date()); }
      if (now - (state._phase2Tick || 0) > 30000) {
        state._phase2Tick = now;
        const staleClouds = L.clouds && Date.now() - state.cloudsLoadedAt > 10 * 60 * 1000;
        const staleAurora = L.aurora && Date.now() - state.ovationLoadedAt > 5 * 60 * 1000;
        const staleEonet = L.eonet && Date.now() - state.eonetLoadedAt > 5 * 60 * 1000;
        if (staleClouds || staleAurora || staleEonet) syncPhase2Shells().catch(() => {});
      }
      if (now - (state._phase3Tick || 0) > 5000) {
        state._phase3Tick = now;
        const q = regionalQuery();
        const key = `${q.lat.toFixed(3)},${q.lon.toFixed(3)},${q.dist}`;
        const staleMil = L.military && Date.now() - state.militaryLoadedAt > FLIGHT_REFRESH_MS;
        const staleReg = L.regional && (state.regionalKey !== key || Date.now() - state.regionalLoadedAt > FLIGHT_REFRESH_MS);
        const staleLaunch = L.launches && Date.now() - state.launchesLoadedAt > LAUNCH_REFRESH_MS;
        if (staleMil || staleReg || staleLaunch) syncPhase3Feeds().catch(() => {});
        if (L.esri) syncEsri().catch(() => {});
        uniforms.realSunOn.value = L.realSun === false ? 0 : 1;
        atmoUniforms.realSunOn.value = uniforms.realSunOn.value;
      }
      earthGroup.updateMatrixWorld();
      uniforms.sunDirWorld.value.copy(uniforms.sunDir.value).transformDirection(earthGroup.matrixWorld);
      atmoUniforms.sunDirWorld.value.copy(uniforms.sunDirWorld.value);
      atmoUniforms.realSunOn.value = uniforms.realSunOn.value;
      applyRideCamera();
      applyOrbitalCamera(now);
      if (!state.riding) controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(sunTimer);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerup', pick);
      renderer.domElement.removeEventListener('pointerdown', markDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      highlight.geometry.dispose();
      highlight.material.dispose();
      controls.dispose();
      earthGeo.dispose();
      earth.material.dispose();
      atmo.geometry.dispose();
      atmo.material.dispose();
      cloudShell.geometry.dispose();
      if (cloudUniforms.map.value && cloudUniforms.map.value !== blankCloud) cloudUniforms.map.value.dispose();
      blankCloud.dispose();
      cloudMat.dispose();
      auroraCurtains.dispose();
      orbitalScene.dispose();
      clearGroup(flightRoot);
      clearGroup(launchRoot);
      clearSwath();
      state.esri.tex?.dispose?.();
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="globe-canvas" ref={hostRef} />;
}
