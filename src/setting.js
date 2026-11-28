// Procedural solitaire setting: rounded band + 4 prongs + gallery rail.
import * as THREE from 'three';

export const METALS = {
  'White Gold': '#dcdcdf',
  Platinum: '#d0d1d4',
  'Yellow Gold': '#f3c97c',
  'Rose Gold': '#eeb49c',
};

export function createMetalMaterial(envMap, color = METALS['White Gold']) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    metalness: 1,
    roughness: 0.07,
    envMap,
    envMapIntensity: 1,
    side: THREE.DoubleSide,
  });
}

export const bandTopY = ({ innerRadius = 8.25, bandThickness = 1.8 } = {}) => innerRadius + bandThickness;

function radiusAtHeight(curve, y) {
  let best = null;
  for (let i = 0; i <= 200; i++) {
    const p = curve.getPoint(i / 200);
    if (!best || Math.abs(p.y - y) < Math.abs(best.y - y)) best = p;
  }
  return Math.hypot(best.x, best.z);
}

export function createSetting({
  metal,
  innerRadius = 8.25,
  bandThickness = 1.8,
  bandWidth = 2.1,
  stoneRadius = 4.05,
  girdleY = 14,
  prongCount = 4,
  railShape = 'round',
}) {
  const group = new THREE.Group();

  // Band: superellipse cross-section lathed around the finger axis.
  const mid = innerRadius + bandThickness / 2;
  const ht = bandThickness / 2;
  const hw = bandWidth / 2;
  const profile = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const e = 2 / 3.2;
    profile.push(new THREE.Vector2(mid + ht * Math.sign(c) * Math.abs(c) ** e, hw * Math.sign(s) * Math.abs(s) ** e));
  }
  const band = new THREE.LatheGeometry(profile, 256);
  band.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(band, metal));

  // Prongs.
  const top = innerRadius + bandThickness;
  const prongR = 0.42;
  const path = [
    [1, top - 0.7],
    [2.2, top + 1.2],
    [stoneRadius * 0.89, girdleY - 1.4],
    [stoneRadius + prongR * 0.6, girdleY - 0.2],
    [stoneRadius + prongR * 0.45, girdleY + 0.45],
    [stoneRadius - 0.35, girdleY + 0.75],
  ];
  const curves = [];
  for (let i = 0; i < prongCount; i++) {
    const a = (i / prongCount) * Math.PI * 2 + Math.PI / prongCount;
    const curve = new THREE.CatmullRomCurve3(
      path.map(([r, y]) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a))),
      false,
      'centripetal',
    );
    curves.push(curve);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, prongR, 16, false), metal));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(prongR, 24, 16), metal);
    tip.position.copy(curve.getPoint(1));
    group.add(tip);
  }

  // Gallery rail joining the prongs under the stone.
  const railY = girdleY - 1.9;
  const railR = radiusAtHeight(curves[0], railY);
  if (railShape === 'square') {
    const corners = curves.map((_, i) => {
      const a = (i / prongCount) * Math.PI * 2 + Math.PI / prongCount;
      return new THREE.Vector3(railR * Math.cos(a), railY, railR * Math.sin(a));
    });
    const loop = new THREE.CurvePath();
    corners.forEach((p, i) => loop.add(new THREE.LineCurve3(p, corners[(i + 1) % corners.length])));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 64, 0.28, 12, true), metal));
  } else {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(railR, 0.28, 16, 96), metal);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = railY;
    group.add(rail);
  }

  group.userData.bandTop = top;
  return group;
}
