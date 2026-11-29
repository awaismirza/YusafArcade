import * as THREE from "three";
import { mulberry32 } from "../kit/math";
import { addLights, gradientTexture, mat } from "../kit/three";
import type { Flight } from "./rules";

const THEMES = [
  { sky: "#448cbb", haze: "#ffe2b5", stone: 0x987477, turf: 0x64a88d, trees: 0x246252 },
  { sky: "#835188", haze: "#ffc39d", stone: 0xa65c44, turf: 0xd39353, trees: 0x544157 },
  { sky: "#304a84", haze: "#a3ecd6", stone: 0x5b6289, turf: 0x92c1bb, trees: 0x305b66 },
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
  const rings = f.gates.map((gate) => {
    const group = new THREE.Group();
    const border = new THREE.Mesh(tube, mat(0x509887, { emissive: 0x0b4a42, emissiveIntensity: 0.65 }));
    group.add(border);
    const white = mat(0xffffdc);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(stripes, white);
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
