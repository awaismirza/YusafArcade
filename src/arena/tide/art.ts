import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addLights, labelSprite, mat } from "../kit/three";
import { mulberry32 } from "../kit/math";
import { PORT, REEFS, type WaterPoint } from "./rules";

export function harbour() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x307e8c);
  const sun = addLights(scene, { sun: 0xffe6be, hemiSky: 0xeaffff, hemiGround: 0x7293a2 });
  sun.castShadow = false;
  const water = new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 },
      deep: { value: new THREE.Color(0x17667a) },
      inlet: { value: new THREE.Color(0x40aaad) },
      crest: { value: new THREE.Color(0x8fd1c6) },
    },
    vertexShader: `varying vec2 sea; void main(){ vec4 p=modelMatrix*vec4(position,1.); sea=p.xz; gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: `varying vec2 sea; uniform float clock; uniform vec3 deep,inlet,crest;
      void main(){
        float bank=sin(sea.x*.23+sin(sea.y*.22)*2.)*.22+cos(sea.y*.37-sea.x*.15)*.19+.49;
        float ripple=sin(sea.y*8.+sea.x*.78+sin(sea.x*1.1+clock*.36)*1.45-clock*1.6);
        float fleck=smoothstep(.93,1.,ripple)*smoothstep(.52,.95,sin(sea.x*1.6+sin(sea.y*1.3)-clock*.42))*.38;
        gl_FragColor=vec4(mix(mix(deep,inlet,bank),crest,fleck),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(130, 100), water);
  ocean.rotation.x = -Math.PI / 2;
  scene.add(ocean);

  // All stationary pieces share one draw call, including the rocks, cottages and quay.
  const pieces: THREE.BufferGeometry[] = [];
  const transform = new THREE.Object3D(),
    tint = new THREE.Color();
  const box = new THREE.BoxGeometry(),
    cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
  const rock = new THREE.IcosahedronGeometry(1, 0),
    roof = new THREE.ConeGeometry(1, 1, 4);
  const part = (
    geo: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
  ) => {
    const shape = geo.index ? geo.toNonIndexed() : geo.clone();
    shape.deleteAttribute("uv");
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, 0);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    shape.applyMatrix4(transform.matrix);
    tint.setHex(color);
    const rgb = new Float32Array(shape.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
    shape.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    pieces.push(shape);
  };
  const random = mulberry32(221);
  const island = (x: number, z: number, r: number, settled: boolean) => {
    part(cylinder, 0x78c9b9, x, 0.018, z, r * 1.28, 0.025, r * 1.18);
    part(cylinder, 0xf1d59d, x, 0.06, z, r * 0.97, 0.12, r * 0.89);
    part(rock, 0x69877a, x, 0.13, z, r, 0.67, r * 0.86, 0.5);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4,
        rr = r * (0.6 + random() * 0.13);
      part(
        rock,
        i % 2 ? 0x607776 : 0x82938a,
        x + Math.sin(a) * rr,
        0.18,
        z + Math.cos(a) * rr,
        r * 0.36,
        0.32 + random() * 0.35,
        r * 0.39,
        a,
      );
    }
    if (!settled) {
      for (let i = 0; i < 3; i++)
        part(newPine, 0x325f53, x + (i - 1) * r * 0.34, 0.99, z + (i % 2) * 0.3, 0.32, 1.45 - i * 0.22, 0.32);
    }
  };
  const newPine = new THREE.ConeGeometry(1, 1, 6);
  REEFS.forEach((r, i) => island(r.x, r.z, r.r, i === 0));
  island(-16, -6.7, 3, false);
  island(16, 7.6, 2.7, false);
  island(4.7, -11, 2.6, true);
  // A striped harbour light, its lantern room and a roofed keeper's cottage.
  const bx = REEFS[0].x,
    bz = REEFS[0].z;
  const tower = new THREE.CylinderGeometry(0.8, 1, 1, 12);
  part(tower, 0xf8ebcd, bx, 0.95, bz, 0.53, 1.2, 0.53);
  part(tower, 0xce4e37, bx, 1.78, bz, 0.44, 0.55, 0.44);
  part(tower, 0xffedcd, bx, 2.32, bz, 0.37, 0.57, 0.37);
  part(cylinder, 0x2f4e52, bx, 2.66, bz, 0.52, 0.12, 0.52);
  part(cylinder, 0xffc14b, bx, 2.93, bz, 0.29, 0.45, 0.29);
  part(roof, 0xc64437, bx, 3.35, bz, 0.57, 0.4, 0.57, Math.PI / 4);
  const cottage = (x: number, z: number) => {
    part(box, 0xffdda9, x, 0.78, z, 0.98, 0.77, 0.83);
    part(roof, 0xb94c3d, x, 1.32, z, 0.91, 0.52, 0.79, Math.PI / 4);
    part(box, 0x355461, x, 0.68, z + 0.42, 0.25, 0.47, 0.022);
  };
  cottage(bx - 0.72, bz + 0.1);
  cottage(4.7, -11);
  cottage(5.9, -10.7);
  for (let i = 0; i < 13; i++) part(box, i % 2 ? 0xbc895e : 0xd29c71, -11.65, 0.29, 1.72 + i * 0.25, 0.78, 0.16, 0.215);
  for (let i = 0; i < 4; i++) part(cylinder, 0x6b5147, -11.99, 0.25, 1.72 + i * 0.98, 0.1, 0.85, 0.1);
  for (let i = 0; i < 7; i++) part(box, 0xb3ddd1, PORT.x - 1.22 + i * 0.4, 0.025, PORT.z + 1.42, 0.22, 0.018, 0.05);
  for (let i = 0; i < 2; i++) {
    const x = PORT.x + 1.35,
      z = PORT.z + (i ? 1.2 : -1.2);
    part(cylinder, 0xdd5842, x, 0.19, z, 0.16, 0.39, 0.16);
    part(cylinder, 0xffedcb, x, 0.46, z, 0.1, 0.18, 0.1);
  }
  // Small chart marks bound the navigable channel.
  for (let i = -13; i <= 13; i += 2) for (const z of [-7.6, 7.6]) part(box, 0x82b9ad, i, 0.018, z, 0.46, 0.02, 0.055);
  for (let i = -6; i <= 6; i += 2) for (const x of [-13.9, 13.9]) part(box, 0x82b9ad, x, 0.018, i, 0.055, 0.02, 0.46);
  const joined = mergeGeometries(pieces)!;
  scene.add(new THREE.Mesh(joined, mat(0xffffff, { vertexColors: true, flatShading: true })));
  [...pieces, box, cylinder, rock, roof, newPine, tower].forEach((g) => g.dispose());
  const dockRing = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.42, 40),
    new THREE.MeshBasicMaterial({ color: 0xd5ffbb, side: THREE.DoubleSide }),
  );
  dockRing.rotation.x = -Math.PI / 2;
  dockRing.position.set(PORT.x, 0.045, PORT.z);
  scene.add(dockRing);
  const portLabel = labelSprite("HARBOUR", "#efffdd", "#205950");
  portLabel.position.set(PORT.x, 1.05, PORT.z + 1.15);
  portLabel.scale.set(2.55, 0.64, 1);
  scene.add(portLabel);
  const light = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(0.72, 5, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffecab, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 2.5;
  light.position.set(bx, 2.95, bz);
  light.add(beam);
  scene.add(light);
  return { scene, water, dockRing, portLabel, light };
}

export function boat() {
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(geo, mat(color, { flatShading: true }));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
    return mesh;
  };
  const hull = new THREE.Shape();
  hull.moveTo(-0.43, -0.78);
  hull.lineTo(0.43, -0.78);
  hull.lineTo(0.47, 0.29);
  hull.lineTo(0.28, 0.66);
  hull.lineTo(0, 0.93);
  hull.lineTo(-0.28, 0.66);
  hull.lineTo(-0.47, 0.29);
  hull.closePath();
  const geometry = new THREE.ExtrudeGeometry(hull, { depth: 0.28, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2);
  add(geometry, 0xf16936, 0, 0.34, 0, 1, 1, 1);
  add(geometry, 0xf5d8a0, 0, 0.37, 0, 0.9, 0.24, 0.93);
  const box = new THREE.BoxGeometry(),
    stack = new THREE.CylinderGeometry(1, 1, 1, 8);
  add(box, 0xffe9bd, 0, 0.57, 0.08, 0.63, 0.46, 0.66);
  add(box, 0x234454, 0, 0.67, 0.1, 0.65, 0.17, 0.64);
  add(box, 0xf8903b, 0, 0.83, 0.1, 0.79, 0.11, 0.76);
  add(stack, 0x244451, -0.12, 0.68, -0.42, 0.14, 0.66, 0.14);
  add(stack, 0xffd09c, -0.12, 0.92, -0.42, 0.145, 0.1, 0.145);
  const rope = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.78), mat(0xffcf79));
  rope.position.set(0, 0.16, -1.13);
  group.add(rope);
  const foam = new THREE.Group();
  const foamColor = new THREE.MeshBasicMaterial({ color: 0xc9e9d6, transparent: true, opacity: 0.72 });
  const streak = new THREE.SphereGeometry(1, 6, 4);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const ripple = new THREE.Mesh(streak, foamColor);
      ripple.position.set(side * (0.35 + i * 0.26), 0.065, -0.55 - i * 0.59);
      ripple.scale.set(0.06 + i * 0.018, 0.025, 0.3);
      ripple.rotation.y = -side * 0.4;
      foam.add(ripple);
    }
  }
  group.add(foam);
  return { group, rope, foam };
}

export function raft(point: WaterPoint) {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.12, 6, 16), mat(0xff7e2d));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.4, 0.1, 12), mat(0xf7bf65));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.31, 8), mat(0xffb619));
  body.position.y = 0.29;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 8, 6), mat(0x9d674c));
  head.position.y = 0.52;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.035), mat(0xff5e28));
  flag.position.set(0.48, 0.92, 0.02);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.04, 5), mat(0xffedcb));
  mast.position.set(0.29, 0.51, 0.02);
  group.add(ring, deck, body, head, flag, mast);
  const label = labelSprite("SOS", "#352a21", "#ffca67");
  label.position.y = 1.55;
  label.scale.set(1.55, 0.49, 1);
  group.add(label);
  group.position.set(point.x, 0, point.z);
  return { group, label };
}
