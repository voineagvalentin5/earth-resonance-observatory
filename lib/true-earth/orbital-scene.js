/** Three.js overlays for Orbital Data View. Geometry is reference; satellite tracks stay SGP4. */

import * as THREE from 'three';
import { latLonToXYZ } from './coords';
import { displayRadius, GEO_ALT_KM, magnetosphereFromNoaa, REGIME_META } from './orbit-telemetry';

function disposeObject(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
    else o.material?.dispose?.();
  });
}

function ringPoints(radius, segments, plane = 'equator') {
  const pts = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    if (plane === 'polar') pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    else pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return pts;
}

function makeRing(radius, color, opacity, segments) {
  const geo = new THREE.BufferGeometry().setFromPoints(ringPoints(radius, segments));
  const mat = new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  return line;
}

function makeLabel(text, color) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 96;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.font = '650 36px Inter, system-ui, sans-serif';
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 48);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.35, 0.25, 1);
  sprite.frustumCulled = false;
  return sprite;
}

function shellMesh(radius, color, opacity) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 32),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

export function createOrbitalScene({ mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'orbital-data';
  group.visible = false;

  const rings = new THREE.Group();
  const labels = new THREE.Group();
  const tracks = new THREE.Group();
  const env = new THREE.Group();
  group.add(rings, labels, tracks, env);

  const segs = mobile ? 72 : 128;
  const leoR = displayRadius(550, true);
  const meoR = displayRadius(20200, true);
  const geoR = displayRadius(GEO_ALT_KM, true);

  rings.add(makeRing(leoR, 0xF2A900, 0.78, segs));
  rings.add(makeRing(meoR, 0x5fd4ff, 0.7, segs));
  rings.add(makeRing(geoR, 0x7be36b, 0.74, segs));
  const polar = makeRing(leoR, 0xF2A900, 0.22, segs);
  polar.rotation.x = Math.PI / 2;
  rings.add(polar);

  const leoLabel = makeLabel(`LEO  ·  ${REGIME_META.LEO.band}`, REGIME_META.LEO.color);
  leoLabel.position.set(leoR + 0.18, 0.12, 0);
  const meoLabel = makeLabel(`MEO  ·  GNSS ~20,200 km`, REGIME_META.MEO.color);
  meoLabel.position.set(meoR + 0.22, 0.16, 0);
  const geoLabel = makeLabel(`GEO  ·  ${REGIME_META.GEO.band}`, REGIME_META.GEO.color);
  geoLabel.position.set(geoR + 0.22, 0.18, 0);
  labels.add(leoLabel, meoLabel, geoLabel);

  const umbra = new THREE.Mesh(
    new THREE.CylinderGeometry(0.98, 1.08, 9.2, 48, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x05070c,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  umbra.frustumCulled = false;
  umbra.visible = false;
  env.add(umbra);

  const belts = new THREE.Group();
  env.add(belts);

  let lastBeltKey = '';

  const setUmbra = (sunDir, on) => {
    umbra.visible = !!on;
    if (!on || !sunDir) return;
    const anti = sunDir.clone().normalize().negate();
    umbra.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), anti);
    umbra.position.copy(anti).multiplyScalar(4.6);
  };

  const setMagnetosphere = (spaceWeather, on) => {
    belts.visible = !!on;
    if (!on) return;
    const model = magnetosphereFromNoaa(spaceWeather);
    const key = `${model.magnetopauseRe.toFixed(2)}:${model.innerBeltRe.toFixed(2)}:${model.outerBeltRe.toFixed(2)}:${model.label}`;
    if (key === lastBeltKey && belts.children.length) return model;
    lastBeltKey = key;
    belts.children.slice().forEach((ch) => { belts.remove(ch); disposeObject(ch); });
    const inner = shellMesh(model.innerBeltRe, 0xC87600, 0.07);
    const outer = shellMesh(model.outerBeltRe, 0x5fd4ff, 0.05);
    const pause = shellMesh(Math.min(6.4, model.magnetopauseRe * 0.52), 0xb48cff, 0.035);
    belts.add(inner, outer, pause);
    return model;
  };

  const setTracks = (trackSets) => {
    tracks.children.slice().forEach((ch) => { tracks.remove(ch); disposeObject(ch); });
    (trackSets || []).forEach(({ pts, color }) => {
      if (!pts || pts.length < 2) return;
      const arr = [];
      for (let i = 0; i < pts.length - 1; i += 1) {
        arr.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 0.38, depthWrite: false,
      }));
      line.frustumCulled = false;
      tracks.add(line);
    });
  };

  return {
    group,
    leoR,
    meoR,
    geoR,
    setVisible(on) { group.visible = !!on; },
    setUmbra,
    setMagnetosphere,
    setTracks,
    dispose() {
      disposeObject(group);
    },
  };
}

export function makeNadirCone(satXYZ, ringLatLon, radiusFn) {
  const apex = new THREE.Vector3(satXYZ[0], satXYZ[1], satXYZ[2]);
  const positions = [];
  for (let i = 0; i < ringLatLon.length - 1; i += 1) {
    const a = ringLatLon[i];
    const b = ringLatLon[i + 1];
    const ra = (radiusFn ? radiusFn(a.lat, a.lon) : 1) + 0.003;
    const rb = (radiusFn ? radiusFn(b.lat, b.lon) : 1) + 0.003;
    const pa = latLonToXYZ(a.lat, a.lon, ra);
    const pb = latLonToXYZ(b.lat, b.lon, rb);
    positions.push(apex.x, apex.y, apex.z, pa[0], pa[1], pa[2], pb[0], pb[1], pb[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0x7be36b,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
