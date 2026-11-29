import * as THREE from "three";
import { mulberry32 } from "../kit/math";
import { mat } from "../kit/three";
import { terrain, type Contract } from "./physics";

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ color }) : mat(color, { flatShading: true }));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function rod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, color: number): void {
  const delta = b.clone().sub(a);
  const m = part(parent, new THREE.CylinderGeometry(radius, radius, delta.length(), 6), color, 0, 0, 0);
  m.position.copy(a).lerp(b, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
}

export function buildLander(): { ship: THREE.Group; flame: THREE.Mesh; jets: THREE.Mesh[] } {
  const ship = new THREE.Group();
  const body = part(ship, new THREE.CylinderGeometry(0.41, 0.63, 0.60, 8), 0xf3e5c9, 0, 1.06, 0);
  body.rotation.y = Math.PI / 8;
  part(ship, new THREE.CylinderGeometry(0.48, 0.53, 0.23, 8), 0xdb8842, 0, 0.66, 0);
  part(ship, new THREE.BoxGeometry(0.48, 0.22, 0.14), 0x17344e, 0, 1.12, 0.48);
  part(ship, new THREE.BoxGeometry(0.34, 0.11, 0.16), 0x95eefe, 0, 1.15, 0.49, true);
  part(ship, new THREE.CylinderGeometry(0.06, 0.06, 0.33, 6), 0xf4c475, 0.2, 1.48, 0);
  part(ship, new THREE.SphereGeometry(0.09, 8, 6), 0xffaa62, 0.2, 1.66, 0, true);
  part(ship, new THREE.CylinderGeometry(0.17, 0.25, 0.24, 8), 0x273951, 0, 0.4, 0);
  const jets: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    part(ship, new THREE.CapsuleGeometry(0.15, 0.33, 3, 6), 0xefb96a, s * 0.51, 0.83, 0);
    const jet = part(ship, new THREE.ConeGeometry(0.11, 0.48, 8), 0x74e3fa, s * 0.80, 0.85, 0, true);
    jet.rotation.z = s * -Math.PI / 2;
    jets.push(jet);
    for (const z of [-0.32, 0.32]) {
      rod(ship, new THREE.Vector3(s * 0.38, 0.67, z * 0.75), new THREE.Vector3(s * 0.7, 0.11, z), 0.047, 0xe4be91);
      rod(ship, new THREE.Vector3(s * 0.25, 0.44, z), new THREE.Vector3(s * 0.63, 0.26, z), 0.032, 0x8d95a2);
      part(ship, new THREE.CylinderGeometry(0.11, 0.16, 0.1, 8), 0x394656, s * 0.71, 0.05, z);
    }
  }
  const flame = part(ship, new THREE.ConeGeometry(0.2, 0.79, 8), 0xffc36c, 0, -0.04, 0, true);
  flame.rotation.z = Math.PI;
  return { ship, flame, jets };
}

export function buildSky(scene: THREE.Scene): void {
  const rng = mulberry32(873);
  const starPositions: number[] = [];
  for (let i = 0; i < 560; i++) starPositions.push((rng() - 0.5) * 90, 1 + rng() * 35, -23);
  const stars = new THREE.BufferGeometry();
  stars.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xe8f3ff, size: 0.075, sizeAttenuation: true })));
  const planet = part(scene, new THREE.SphereGeometry(1.85, 36, 24), 0xffe9dc, 7.6, 8.1, -14);
  const colors = [];
  const pos = planet.geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const c = new THREE.Color().lerpColors(new THREE.Color(0xf5d5b6), new THREE.Color(0x996986), 0.5 + 0.42 * Math.sin(y * 5 + Math.sin(y * 6)));
    colors.push(c.r, c.g, c.b);
  }
  planet.geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  (planet.material as THREE.MeshStandardMaterial).vertexColors = true;
  planet.rotation.z = -0.21;
  const bands = new THREE.Group();
  bands.position.copy(planet.position);
  bands.rotation.set(1.22, -0.19, -0.29);
  for (const [inner, outer, color] of [[2.12, 2.29, 0xceac99], [2.33, 2.82, 0xdfbb9f], [2.89, 2.98, 0x9b7690]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 68), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    bands.add(ring);
  }
  scene.add(bands);
}

// Each strip is a single low-poly mesh. The playable strip samples the same surface as the flight simulation.
function landscape(group: THREE.Group, depth: number, rows: number, baseColor: number, seed: number, height: (x: number, z: number) => number): void {
  const positions: number[] = [], colors: number[] = [];
  const rng = mulberry32(seed), tint = new THREE.Color();
  const facets: THREE.Vector3[][] = [];
  for (let z = 0; z <= rows; z++) {
    const row: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const x = -32 + i * 0.5, distance = depth + z * 1.1;
      row.push(new THREE.Vector3(x, height(x, distance), distance));
    }
    facets.push(row);
  }
  for (let z = 0; z < rows; z++) for (let i = 0; i < 128; i++) {
    const a = facets[z][i], b = facets[z][i + 1], c = facets[z + 1][i], d = facets[z + 1][i + 1];
    for (const triangle of [[a, c, b], [b, c, d]]) {
      tint.setHex(baseColor).multiplyScalar(0.82 + 0.23 * rng());
      for (const p of triangle) {
        positions.push(p.x, p.y, p.z);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, mat(0xffffff, { vertexColors: true, flatShading: true, side: THREE.DoubleSide })));
}

export function buildSite(c: Contract): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(481 + c.ridge);
  landscape(group, -13, 6, 0x53557a, 14, (x, z) => 0.9 + 1.6 * Math.sin(x * 0.49 + z * 0.75 + c.ridge) + 0.8 * Math.cos(x * 1.1 - z));
  landscape(group, -6.5, 5, 0x665e77, 28, (x, z) => 0.14 + 0.9 * Math.sin(0.72 * x - 0.75 * z) + 0.4 * Math.cos(x * 1.6 + c.ridge));
  landscape(group, -1.4, 7, 0x9a91a0, 34, (x, z) => terrain(c, x) - Math.max(0, z) * 0.76 + Math.max(0, Math.abs(z) - 1) * 0.14 * Math.sin(1.4 * x + z));
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat(0x8a829e, { flatShading: true }), 62);
  const pose = new THREE.Object3D();
  for (let i = 0; i < 62; i++) {
    const x = -22 + 44 * rng(), z = 1 + 3.4 * rng(), r = 0.13 + 0.32 * rng();
    pose.position.set(x, terrain(c, x) - z * 0.76 + r * 0.16, z);
    pose.rotation.set(rng(), rng(), rng());
    pose.scale.set(r * 1.3, r * 0.7, r);
    pose.updateMatrix();
    rocks.setMatrixAt(i, pose.matrix);
  }
  group.add(rocks);
  const { padX: x, padWidth: w } = c;
  part(group, new THREE.BoxGeometry(w, 0.26, 1.95), 0x273a55, x, -0.1, 0);
  part(group, new THREE.BoxGeometry(w, 0.045, 0.1), 0x84ffe3, x, 0.055, 0.94, true);
  for (const s of [-1, 1]) {
    const px = x + s * (w / 2 - 0.09);
    part(group, new THREE.BoxGeometry(0.16, 0.59, 0.18), 0xffb350, px, 0.28, -0.85);
    part(group, new THREE.SphereGeometry(0.13, 8, 6), 0x9bffda, px, 0.65, -0.85, true);
    for (let i = 0; i < 3; i++) {
      const stripe = part(group, new THREE.BoxGeometry(0.10, 0.025, 0.36), 0xfaca71, px - s * i * 0.24, 0.046, 0.6);
      stripe.rotation.y = -0.37;
    }
  }
  const baseX = x < 0 ? 8.2 : -8.2;
  const station = new THREE.Group();
  station.position.y = 0.95;
  group.add(station);
  part(station, new THREE.CylinderGeometry(1.28, 1.48, 1.6, 12), 0x6a6982, baseX, -0.22, -3.8);
  const dome = part(station, new THREE.SphereGeometry(0.96, 10, 6, 0, 2 * Math.PI, 0, Math.PI / 2), 0xdcd2d7, baseX, 0.7, -3.8);
  dome.scale.set(1.45, 1, 1);
  part(station, new THREE.CylinderGeometry(1.25, 1.33, 0.42, 12), 0x746e89, baseX, 0.55, -3.8);
  part(station, new THREE.BoxGeometry(0.75, 0.17, 0.16), 0x96dddd, baseX, 0.99, -2.9, true);
  part(station, new THREE.CylinderGeometry(0.044, 0.075, 2.3, 6), 0xc7bcbc, baseX + 1.6, 1.56, -3.8);
  const dish = part(station, new THREE.SphereGeometry(0.48, 12, 5, 0, Math.PI * 2, 0, 0.8), 0xe8c9ad, baseX + 1.6, 2.57, -3.8);
  dish.rotation.z = -2.0;
  return group;
}
