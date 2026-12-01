import * as THREE from "three";
import { mulberry32 } from "../kit/math";
import { addLights, gradientTexture, mat } from "../kit/three";
import { BOOST_R, STORM_R, type Flight } from "./rules";

const THEMES = [
  { sky: "#448cbb", haze: "#ffe2b5", stone: 0x987477, turf: 0x64a88d, trees: 0x246252 },
  { sky: "#835188", haze: "#ffc39d", stone: 0xa65c44, turf: 0xd39353, trees: 0x544157 },
  { sky: "#c7653f", haze: "#ffe0a8", stone: 0xb5603d, turf: 0xc9a25a, trees: 0x6b5a2e },
  { sky: "#304a84", haze: "#a3ecd6", stone: 0x5b6289, turf: 0x92c1bb, trees: 0x305b66 },
  { sky: "#262b45", haze: "#8d93b8", stone: 0x454a66, turf: 0x5f7f8a, trees: 0x27343f },
];

export function skyLandscape(index: number) {
  const theme = THEMES[index];
  const scene = new THREE.Scene();
  scene.background = gradientTexture(theme.sky, theme.haze);
  scene.fog = new THREE.FogExp2(theme.haze, 0.008);
  const sun = addLights(scene, { hemiSky: 0xfff1d8, hemiGround: 0x8783a5, sun: 0xffe1b6 });
  sun.castShadow = false;
  const random = mulberry32(613 + index);
  const transform = new THREE.Object3D();
  type Part = [number, number, number, number, number, number, number?];
  const batches = (geo: THREE.BufferGeometry, color: number, parts: Part[]) => {
    const obj = new THREE.InstancedMesh(geo, mat(color, { flatShading: true, roughness: 0.95 }), parts.length);
    parts.forEach(([x, y, z, w, h, d, yaw], i) => {
      transform.position.set(x, y, z);
      transform.rotation.set(0, yaw ?? 0, 0);
      transform.scale.set(w, h, d);
      transform.updateMatrix();
      obj.setMatrixAt(i, transform.matrix);
    });
    scene.add(obj);
  };
  const peaks: Part[] = [],
    snow: Part[] = [],
    clouds: Part[] = [];
  const rock: Part[] = [],
    grass: Part[] = [],
    pines: Part[] = [],
    cascades: Part[] = [];
  for (let i = 0; i < 55; i++) {
    const side = i % 2 ? 1 : -1;
    const z = 20 - i * 9;
    const x = side * (32 + random() * 32);
    const h = 11 + random() * 32,
      w = 7 + random() * 13;
    const yaw = random() * Math.PI;
    peaks.push([x, -19 + h / 2, z, w, h, w, yaw]);
    snow.push([x, -19 + h * 0.83, z, w * 0.354, h * 0.345, w * 0.354, yaw]);
    for (let j = 0; j < 3; j++) {
      clouds.push([
        side * (13 + random() * 33),
        -7 + random() * 4,
        z + random() * 6,
        5 + random() * 6,
        1.4 + random(),
        3 + random() * 3,
      ]);
    }
    const ix = side * (15 + random() * 7),
      iy = -3 + random() * 7,
      iz = z + 2;
    const r = 2 + random() * 2.5;
    rock.push([ix, iy - r * 0.65, iz, r, r * 1.55, r * 0.84, yaw]);
    grass.push([ix, iy + r * 0.13, iz, r, 0.35, r * 0.84, yaw]);
    for (let k = 0; k < 4; k++) {
      const size = 0.5 + random();
      pines.push([
        ix + (random() - 0.5) * r,
        iy + r * 0.13 + size,
        iz + (random() - 0.5) * r * 0.8,
        size * 0.5,
        size * 1.8,
        size * 0.5,
      ]);
    }
    if (i % 3 === 0) cascades.push([ix - side * r * 0.84, iy - 3.7, iz, 0.4, 7.2, 0.35]);
  }
  batches(new THREE.ConeGeometry(1, 1, 5), theme.stone, peaks);
  batches(new THREE.ConeGeometry(1, 1, 5), 0xfff4e1, snow);
  batches(new THREE.IcosahedronGeometry(1, 0), 0xfff6e0, clouds);
  batches(new THREE.CylinderGeometry(1, 0.18, 1, 7), theme.stone, rock);
  batches(new THREE.CylinderGeometry(0.9, 1, 1, 7), theme.turf, grass);
  batches(new THREE.ConeGeometry(1, 1, 5), theme.trees, pines);
  batches(new THREE.BoxGeometry(), 0xabeee3, cascades);
  return scene;
}

export function glider() {
  const plane = new THREE.Group();
  const surface = (points: number[], color: number) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    plane.add(new THREE.Mesh(geometry, mat(color, { side: THREE.DoubleSide })));
  };
  for (const side of [-1, 1]) {
    const tip = 2.3 * side,
      root = 0.14 * side,
      seam = 1.6 * side;
    surface([root, 0, -1.1, seam, 0.12, 0.22, root, 0.04, 0.7], 0xff6337);
    surface([seam, 0.12, 0.22, tip, 0.17, 0.79, root, 0.04, 0.7], 0xffd060);
    surface([root, 0.04, 0.7, tip, 0.17, 0.79, 0.9 * side, 0.08, 0.95], 0x204c64);
    surface([root, 0.17, 0.85, 0.73 * side, 0.23, 1.25, root, 0.22, 1.27], 0xffa14e);
  }
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mat(0xffde96));
  body.scale.set(0.21, 0.22, 1.37);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mat(0x22526a, { metalness: 0.32 }));
  canopy.scale.set(0.16, 0.19, 0.49);
  canopy.position.set(0, 0.14, -0.34);
  surface([0, 0.12, 0.61, 0, 0.83, 1.21, 0, 0.15, 1.32], 0x175166);
  plane.add(body, canopy);
  return plane;
}

export function relayGates(scene: THREE.Scene, f: Flight) {
  const tube = new THREE.TorusGeometry(f.course.radius, 0.16, 6, 48);
  const stripes = new THREE.TorusGeometry(f.course.radius, 0.19, 6, 6, Math.PI / 6);
  const white = mat(0xffffdc);
  // sliding gates wear violet bands so you can tell them from a distance
  const violet = mat(0xc4a5ff, { emissive: 0x6d3fd6, emissiveIntensity: 0.6 });
  const rings = f.gates.map((gate) => {
    const group = new THREE.Group();
    const border = new THREE.Mesh(tube, mat(0x509887, { emissive: 0x0b4a42, emissiveIntensity: 0.65 }));
    group.add(border);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(stripes, gate.sway ? violet : white);
      band.rotation.z = (i * Math.PI) / 2 + 0.5;
      group.add(band);
    }
    group.position.set(gate.x, gate.y, -gate.distance);
    scene.add(group);
    return { group, border };
  });
  const aim = new THREE.Group();
  const outline = new THREE.MeshBasicMaterial({ color: 0x1d3b48, depthTest: false, toneMapped: false, fog: false });
  const cross = new THREE.MeshBasicMaterial({ color: 0xfff9d2, depthTest: false, toneMapped: false, fog: false });
  for (const yaw of [0, Math.PI / 2]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.24), outline);
    edge.rotation.z = yaw;
    edge.renderOrder = 2;
    aim.add(edge);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.12), cross);
    line.rotation.z = yaw;
    line.renderOrder = 3;
    aim.add(line);
  }
  scene.add(aim);
  return { rings, aim };
}

/** Storm cells (one instanced mesh of dark, lumpy cloud) and boost rings. */
export function relayHazards(scene: THREE.Scene, f: Flight) {
  const stormMat = mat(0x3a3350, { flatShading: true, roughness: 1, emissive: 0x9f7bff, emissiveIntensity: 0.12 });
  const LUMPS = 5;
  const storms = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), stormMat, Math.max(1, f.storms.length * LUMPS));
  storms.count = f.storms.length * LUMPS;
  const o = new THREE.Object3D();
  const random = mulberry32(91);
  f.storms.forEach((s, i) => {
    for (let k = 0; k < LUMPS; k++) {
      const a = (k / (LUMPS - 1)) * Math.PI * 2;
      const off = k ? STORM_R * 0.5 : 0;
      o.position.set(s.x + Math.cos(a) * off, s.y + Math.sin(a) * off * 0.7, -s.distance + (random() - 0.5) * 1.6);
      o.rotation.set(random() * 3, random() * 3, 0);
      o.scale.setScalar(k ? STORM_R * (0.5 + random() * 0.2) : STORM_R * 0.8);
      o.updateMatrix();
      storms.setMatrixAt(i * LUMPS + k, o.matrix);
    }
  });
  storms.frustumCulled = false;
  scene.add(storms);
  const ringGeo = new THREE.TorusGeometry(BOOST_R, 0.11, 6, 28);
  const ringMat = mat(0x7df9ff, { emissive: 0x22d3ee, emissiveIntensity: 1.1 });
  const boosts = f.boosts.map((b) => {
    const ring = new THREE.Group();
    for (const k of [1, 0.62]) {
      const hoop = new THREE.Mesh(ringGeo, ringMat);
      hoop.scale.setScalar(k);
      ring.add(hoop);
    }
    ring.position.set(b.x, b.y, -b.distance);
    scene.add(ring);
    return ring;
  });
  return { stormMat, boosts };
}

/**
 * Slipstream: streaks of air that rush past the glider, longer and brighter the faster it flies, and blown
 * sideways by the wind. One draw call. Positions are relative to the glider's distance along the route.
 */
export class Slipstream {
  readonly lines: THREE.LineSegments;
  private readonly at: Float32Array;
  private readonly pos: Float32Array;
  private readonly material = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, fog: false });

  constructor(private readonly n = 64) {
    this.at = new Float32Array(n * 3);
    this.pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) this.place(i, -45 + Math.random() * 50);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.frustumCulled = false;
  }

  private place(i: number, z: number): void {
    this.at.set([(Math.random() - 0.5) * 30, Math.random() * 14 - 2, z], i * 3);
  }

  /** `rate` is speed over cruising speed; `wind` is the push of the air. */
  update(dt: number, distance: number, speed: number, rate: number, wind: { x: number; y: number }): void {
    const len = 0.5 + Math.max(0, rate - 0.7) * 5;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      this.at[j] += wind.x * 0.35 * dt;
      this.at[j + 1] += wind.y * 0.35 * dt;
      this.at[j + 2] += speed * 1.3 * dt;
      if (this.at[j + 2] > 6) this.place(i, -45 - Math.random() * 8);
      const x = this.at[j];
      const y = this.at[j + 1];
      const z = this.at[j + 2] - distance;
      this.pos.set([x, y, z, x + wind.x * 0.03 * len, y + wind.y * 0.03 * len, z + len], i * 6);
    }
    this.material.opacity = Math.min(0.75, 0.12 + Math.max(0, rate - 0.8) * 0.9);
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
