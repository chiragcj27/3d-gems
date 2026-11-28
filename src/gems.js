// Procedural gem cuts. Each returns a convex, unit-diameter BufferGeometry with
// userData { yTable, yCulet, girdle, radius }.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const V = THREE.Vector3;

/** Classic 57-facet round brilliant (girdle split into small segments). */
export function makeRoundBrilliant({
  table = 0.57,
  crownAngle = 34.5,
  pavilionAngle = 40.75,
  girdle = 0.03,
  starLength = 0.5,
  lowerHalfLength = 0.77,
  girdleSegments = 4,
} = {}) {
  const halfTable = table / 2;
  const tanCrown = Math.tan(crownAngle * DEG);
  const tanPav = Math.tan(pavilionAngle * DEG);
  const half = Math.PI / 8;
  const cosHalf = Math.cos(half);
  const N = 16 * girdleSegments;
  const dTheta = (Math.PI * 2) / N;

  const polar = (r, a, y) => new V(r * Math.cos(a), y, r * Math.sin(a));
  const octant = (i) => i * (Math.PI / 4);

  const yTable = (0.5 - halfTable) * tanCrown;
  const tableV = [...Array(8)].map((_, i) => polar(halfTable, octant(i), yTable));

  const starR = halfTable * cosHalf + starLength * (0.5 - halfTable * cosHalf);
  const starV = [...Array(8)].map((_, i) => polar(starR, octant(i) + half, (0.5 - starR * cosHalf) * tanCrown));

  const yCulet = -girdle - 0.5 * tanPav;
  const culet = new V(0, yCulet, 0);

  const lowerR = (0.5 * (1 - lowerHalfLength)) / cosHalf;
  const lowerV = [...Array(8)].map((_, i) => polar(lowerR, octant(i) + half, -girdle - (0.5 - lowerR * cosHalf) * tanPav));

  // y on the plane through a,b,c at (x,z)
  const planeY = (a, b, c, x, z) => {
    const n = new V().subVectors(b, a).cross(new V().subVectors(c, a));
    return a.y - (n.x * (x - a.x) + n.z * (z - a.z)) / n.y;
  };

  const upperG = [];
  const lowerG = [];
  for (let q = 0; q < N; q++) {
    const theta = q * dTheta;
    const k = Math.floor(q / girdleSegments);
    const main = Math.floor(k / 2);
    const a0 = octant(main) + (k % 2) * half;
    const g0 = polar(0.5, a0, 0);
    const g1 = polar(0.5, a0 + half, 0);
    const l0 = polar(0.5, a0, -girdle);
    const l1 = polar(0.5, a0 + half, -girdle);
    const x = 0.5 * Math.cos(theta);
    const z = 0.5 * Math.sin(theta);
    upperG.push(new V(x, planeY(starV[main], g0, g1, x, z), z));
    lowerG.push(new V(x, planeY(lowerV[main], l0, l1, x, z), z));
  }

  const at = (arr, i) => arr[((i % N) + N) % N];
  const tris = [];
  const tri = (a, b, c) => tris.push([a, b, c]);
  const tableCenter = new V(0, yTable, 0);

  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    const prev = (i + 7) % 8;
    const g = i * 2 * girdleSegments;
    tri(tableCenter, tableV[i], tableV[next]);
    tri(tableV[i], tableV[next], starV[i]);
    tri(tableV[i], starV[i], at(upperG, g));
    tri(tableV[i], at(upperG, g), starV[prev]);
    for (let h = 0; h < 2; h++) {
      const base = g + h * girdleSegments;
      for (let s = 0; s < girdleSegments; s++) tri(starV[i], at(upperG, base + s), at(upperG, base + s + 1));
    }
    for (let h = 0; h < 2; h++) {
      const base = g + h * girdleSegments;
      for (let s = 0; s < girdleSegments; s++) tri(lowerV[i], at(lowerG, base + s), at(lowerG, base + s + 1));
    }
    tri(culet, lowerV[prev], at(lowerG, g));
    tri(culet, at(lowerG, g), lowerV[i]);
  }
  for (let q = 0; q < N; q++) {
    tri(at(upperG, q), at(lowerG, q), at(lowerG, q + 1));
    tri(at(upperG, q), at(lowerG, q + 1), at(upperG, q + 1));
  }

  // Orient every triangle outward.
  const center = new V(0, (yTable + yCulet) / 2, 0);
  const pos = new Float32Array(tris.length * 9);
  const e1 = new V(), e2 = new V(), c = new V();
  tris.forEach(([a, b, d], t) => {
    e1.subVectors(b, a);
    e2.subVectors(d, a);
    const n = e1.cross(e2);
    c.copy(a).add(b).add(d).divideScalar(3).sub(center);
    (n.dot(c) >= 0 ? [a, b, d] : [a, d, b]).forEach((p, j) => p.toArray(pos, t * 9 + j * 3));
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  geo.userData = { yTable, yCulet, girdle, radius: 0.5 };
  return geo;
}

/** Build a convex polyhedron from half-spaces {n, w} (n·x <= w). */
function polyhedronFromPlanes(planes, eps = 1e-6) {
  const verts = [];
  const m = new THREE.Matrix3();
  const rhs = new V();
  for (let a = 0; a < planes.length; a++)
    for (let b = a + 1; b < planes.length; b++)
      for (let c = b + 1; c < planes.length; c++) {
        const [p, q, r] = [planes[a], planes[b], planes[c]];
        m.set(p.n.x, p.n.y, p.n.z, q.n.x, q.n.y, q.n.z, r.n.x, r.n.y, r.n.z);
        if (Math.abs(m.determinant()) < 1e-9) continue;
        const x = rhs.set(p.w, q.w, r.w).clone().applyMatrix3(m.clone().invert());
        if (planes.every((pl) => pl.n.dot(x) <= pl.w + eps) && !verts.some((v) => v.distanceToSquared(x) < 1e-12)) verts.push(x);
      }

  const out = [];
  for (const pl of planes) {
    const face = verts.filter((v) => Math.abs(pl.n.dot(v) - pl.w) < 1e-5);
    if (face.length < 3) continue;
    const ctr = face.reduce((s, v) => s.add(v), new V()).divideScalar(face.length);
    const u = new V().subVectors(face[0], ctr).normalize();
    const w = new V().crossVectors(pl.n, u);
    face.sort((A, B) => {
      const a = A.clone().sub(ctr), b = B.clone().sub(ctr);
      return Math.atan2(a.dot(w), a.dot(u)) - Math.atan2(b.dot(w), b.dot(u));
    });
    for (let i = 1; i < face.length - 1; i++) out.push(...face[0].toArray(), ...face[i].toArray(), ...face[i + 1].toArray());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Princess cut (square brilliant with chevron pavilion). */
export function makePrincess({
  crownHeight = 0.1,
  girdle = 0.025,
  crownAngles = [42, 26],
  pavilionTiers = [[62, 0.5], [54, 0.42], [47, 0.32], [42, 0.18]],
  chevronSplit = 14,
  cornerChamfer = 0.69,
} = {}) {
  const planes = [];
  const add = (n, p) => planes.push({ n: n.clone().normalize(), w: n.clone().normalize().dot(p) });
  const dir = (deg) => new V(Math.cos(deg * DEG), 0, Math.sin(deg * DEG));
  const tilted = (az, ang, up) => dir(az).multiplyScalar(Math.sin(ang * DEG)).add(new V(0, (up ? 1 : -1) * Math.cos(ang * DEG), 0));
  const pt = (az, r, y) => dir(az).multiplyScalar(r).setY(y);

  add(new V(0, 1, 0), new V(0, crownHeight, 0));
  for (let i = 0; i < 4; i++) {
    const side = i * 90;
    const corner = side + 45;
    add(dir(side), pt(side, 0.5, 0));
    add(dir(corner), pt(corner, cornerChamfer, 0));
    add(tilted(side, crownAngles[0], true), pt(side, 0.5, 0));
    const r2 = 0.5 - 0.06 / Math.tan(crownAngles[0] * DEG);
    add(tilted(side, crownAngles[1], true), pt(side, r2, 0.06));
    add(tilted(corner, crownAngles[0] - 4, true), pt(corner, cornerChamfer, 0));

    let y = -girdle;
    let r = 0.5;
    pavilionTiers.forEach(([ang, rr], t) => {
      if (t > 0) {
        y -= (r - rr) * Math.tan(pavilionTiers[t - 1][0] * DEG);
        r = rr;
      }
      const p = pt(side, r, y);
      add(tilted(side - chevronSplit, ang, false), p);
      add(tilted(side + chevronSplit, ang, false), p);
    });
    const yTip = y - r * Math.tan(pavilionTiers.at(-1)[0] * DEG);
    add(tilted(corner, Math.atan(-yTip / cornerChamfer) / DEG, false), pt(corner, cornerChamfer, -girdle));
  }

  const geo = polyhedronFromPlanes(planes);
  geo.computeBoundingBox();
  geo.userData = { yTable: crownHeight, yCulet: geo.boundingBox.min.y, girdle, radius: cornerChamfer };
  return geo;
}

/** Facet planes straight from a (convex) mesh's triangles. */
export function planesFromGeometry(geo) {
  const pos = geo.attributes.position;
  const a = new V(), b = new V(), c = new V();
  const list = [];
  const count = geo.index ? geo.index.count / 3 : pos.count / 3;
  for (let t = 0; t < count; t++) {
    const idx = (k) => (geo.index ? geo.index.getX(t * 3 + k) : t * 3 + k);
    a.fromBufferAttribute(pos, idx(0));
    b.fromBufferAttribute(pos, idx(1));
    c.fromBufferAttribute(pos, idx(2));
    const n = new V().subVectors(b, a).cross(new V().subVectors(c, a));
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    const w = n.dot(a);
    if (!list.some((p) => p.n.dot(n) > 0.99999 && Math.abs(p.w - w) < 1e-5)) list.push({ n, w });
  }
  return list.map((p) => new THREE.Vector4(p.n.x, p.n.y, p.n.z, p.w));
}

/**
 * Facet planes for imported CAD stones: keeps only supporting planes of the
 * convex hull (largest triangles first), merging near-duplicates.
 */
export function hullPlanesFromGeometry(geo) {
  const { position } = geo.attributes;
  const pts = Array.from({ length: position.count }, (_, i) => new V().fromBufferAttribute(position, i));
  const box = new THREE.Box3().setFromPoints(pts);
  const center = box.getCenter(new V());
  const diag = box.getSize(new V()).length();
  const tol = diag * 0.001;
  const tmp = new V();
  const faces = [];
  let signedVolume = 0;
  const index = geo.index;
  for (let i = 0; i < index.count; i += 3) {
    const p0 = pts[index.getX(i)], p1 = pts[index.getX(i + 1)], p2 = pts[index.getX(i + 2)];
    const n = new V().subVectors(p1, p0).cross(tmp.subVectors(p2, p0));
    const area = n.length();
    if (area < diag * diag * 1e-8) continue;
    n.divideScalar(area);
    signedVolume += area * (n.dot(p0) - n.dot(center));
    faces.push({ normal: n, point: p0, area });
  }
  const planes = [];
  faces.sort((x, y) => y.area - x.area);
  for (const { normal, point } of faces) {
    if (signedVolume < 0) normal.negate();
    let maxD = -Infinity;
    for (const p of pts) maxD = Math.max(maxD, normal.dot(p));
    if (maxD - normal.dot(point) > tol) continue; // not a hull face
    if (planes.some((p) => p.normal.dot(normal) > 0.9999 && Math.abs(p.distance - maxD) < tol)) continue;
    planes.push({ normal, distance: maxD });
  }
  return planes.map(({ normal, distance }) => new THREE.Vector4(normal.x, normal.y, normal.z, distance));
}
