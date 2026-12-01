import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addLights, labelSprite, mat } from "../kit/three";
import { mulberry32 } from "../kit/math";
import type { Contract, Raft } from "./rules";

const SHADER_TAIL = `
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`;

/** The scene, its lights and the animated sea. The same sea is reused by every contract. */
export function sea() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x307e8c);
  const sun = addLights(scene, { sun: 0xffe6be, hemiSky: 0xeaffff, hemiGround: 0x7293a2 });
  sun.castShadow = false;
  const water = new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 },
      // The ripples run with the tide, so the water itself shows which way it is pushing.
      tide: { value: new THREE.Vector2(1, 0) },
      deep: { value: new THREE.Color(0x17667a) },
      inlet: { value: new THREE.Color(0x40aaad) },
      crest: { value: new THREE.Color(0x8fd1c6) },
    },
    vertexShader: `varying vec2 sea; void main(){ vec4 p=modelMatrix*vec4(position,1.); sea=p.xz; gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: `varying vec2 sea; uniform float clock; uniform vec2 tide; uniform vec3 deep,inlet,crest;
      void main(){
        float bank=sin(sea.x*.23+sin(sea.y*.22)*2.)*.22+cos(sea.y*.37-sea.x*.15)*.19+.49;
        float along=dot(sea,tide), across=dot(sea,vec2(-tide.y,tide.x));
        float ripple=sin(along*8.+across*.78+sin(across*1.1+clock*.36)*1.45-clock*1.6);
        float fleck=smoothstep(.93,1.,ripple)*smoothstep(.52,.95,sin(across*1.6+sin(along*1.3)-clock*.42))*.38;
        gl_FragColor=vec4(mix(mix(deep,inlet,bank),crest,fleck),1.);${SHADER_TAIL}
      }`,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(130, 100), water);
  ocean.rotation.x = -Math.PI / 2;
  scene.add(ocean);
  return { scene, water };
}

/** Everything that belongs to one contract: islands, lighthouse, quay, harbour ring and whirlpools. */
export function chart(c: Contract) {
  const group = new THREE.Group();
  const PORT = c.port;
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
  c.reefs.forEach((r, i) => island(r.x, r.z, r.r, i === 0));
  island(-16, -6.7, 3, false);
  island(16, 7.6, 2.7, false);
  island(4.7, -11, 2.6, true);
  // A striped harbour light, its lantern room and a roofed keeper's cottage.
  const bx = c.reefs[0].x,
    bz = c.reefs[0].z;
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
  // The quay runs from the lighthouse rock towards the harbour ring.
  const side = Math.sign(PORT.x - bx) || 1,
    qx = PORT.x - 1.65 * side;
  for (let i = 0; i < 9; i++) part(box, i % 2 ? 0xbc895e : 0xd29c71, qx, 0.29, PORT.z - 1.1 + i * 0.25, 0.78, 0.16, 0.215);
  for (let i = 0; i < 3; i++) part(cylinder, 0x6b5147, qx - 0.34 * side, 0.25, PORT.z - 1.1 + i * 0.98, 0.1, 0.85, 0.1);
  for (let i = 0; i < 7; i++) part(box, 0xb3ddd1, PORT.x - 1.22 + i * 0.4, 0.025, PORT.z + 1.42, 0.22, 0.018, 0.05);
  for (let i = 0; i < 2; i++) {
    const x = PORT.x + 1.35 * side,
      z = PORT.z + (i ? 1.2 : -1.2);
    part(cylinder, 0xdd5842, x, 0.19, z, 0.16, 0.39, 0.16);
    part(cylinder, 0xffedcb, x, 0.46, z, 0.1, 0.18, 0.1);
  }
  // Small chart marks bound the navigable channel.
  for (let i = -13; i <= 13; i += 2) for (const z of [-7.6, 7.6]) part(box, 0x82b9ad, i, 0.018, z, 0.46, 0.02, 0.055);
  for (let i = -6; i <= 6; i += 2) for (const x of [-13.9, 13.9]) part(box, 0x82b9ad, x, 0.018, i, 0.055, 0.02, 0.46);
  const joined = mergeGeometries(pieces)!;
  group.add(new THREE.Mesh(joined, mat(0xffffff, { vertexColors: true, flatShading: true })));
  [...pieces, box, cylinder, rock, roof, newPine, tower].forEach((g) => g.dispose());
  const dockRing = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.42, 40),
    new THREE.MeshBasicMaterial({ color: 0xd5ffbb, side: THREE.DoubleSide }),
  );
  dockRing.rotation.x = -Math.PI / 2;
  dockRing.position.set(PORT.x, 0.045, PORT.z);
  group.add(dockRing);
  const portLabel = labelSprite("HARBOUR", "#efffdd", "#205950");
  portLabel.position.set(PORT.x, 1.05, PORT.z + 1.15);
  portLabel.scale.set(2.55, 0.64, 1);
  group.add(portLabel);
  const light = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(0.72, 5, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffecab, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 2.5;
  light.position.set(bx, 2.95, bz);
  light.add(beam);
  group.add(light);

  // A whirlpool is a dark eye with three foam arms; the app spins it.
  const pools = c.whirlpools.map((w) => {
    const pool = new THREE.Group();
    const eye = new THREE.Mesh(new THREE.CircleGeometry(w.r, 28), new THREE.MeshBasicMaterial({ color: 0x0c4a5e, transparent: true, opacity: 0.5, depthWrite: false }));
    const arms: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const at = w.r * (0.24 + (i % 3) * 0.26);
      arms.push(new THREE.RingGeometry(at, at + 0.09 + (i % 3) * 0.03, 20, 1, i * 2.2, 1.5));
    }
    arms.push(new THREE.RingGeometry(w.r - 0.07, w.r, 40));
    const foam = new THREE.Mesh(mergeGeometries(arms)!, new THREE.MeshBasicMaterial({ color: 0xd9f5ec, transparent: true, opacity: 0.75, depthWrite: false }));
    arms.forEach((g) => g.dispose());
    foam.position.z = 0.01;
    pool.add(eye, foam);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(w.x, 0.03, w.z);
    group.add(pool);
    return pool;
  });
  return { group, dockRing, portLabel, light, pools };
}

/**
 * Fog or darkness drawn over the whole sea in one pass. Holes are cut for what the crew can see: the water
 * round the tug, its searchlight, the harbour lamps and the SOS flares.
 */
export function veil() {
  const uniforms = {
    clock: { value: 0 },
    tint: { value: new THREE.Color(0xd3dfdf) },
    dark: { value: 0 },
    boat: { value: new THREE.Vector2() },
    heading: { value: 0 },
    sight: { value: 5 },
    beam: { value: 0 },
    port: { value: new THREE.Vector2() },
    flares: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(130, 100),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 sea; void main(){ vec4 p=modelMatrix*vec4(position,1.); sea=p.xz; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `varying vec2 sea; uniform float clock,dark,heading,sight,beam; uniform vec3 tint; uniform vec2 boat,port; uniform vec3 flares[5];
      void main(){
        float lit=1.-smoothstep(sight*.55,sight,distance(sea,boat));
        lit=max(lit,1.-smoothstep(1.7,3.3,distance(sea,port)));
        if(beam>0.){
          vec2 d=sea-boat, f=vec2(sin(heading),cos(heading));
          float along=dot(d,f), side=abs(dot(d,vec2(f.y,-f.x)));
          lit=max(lit,smoothstep(0.,1.5,along)*(1.-smoothstep(beam*.72,beam,along))*(1.-smoothstep(along*.3,along*.3+.9,side)));
        }
        for(int i=0;i<5;i++){
          float pulse=.72+.28*sin(clock*5.+float(i)*2.1);
          lit=max(lit,(1.-smoothstep(.45,1.5,distance(sea,flares[i].xy)))*pulse*flares[i].z);
        }
        float drift=.94+.06*sin(sea.x*.5+clock*.3)*sin(sea.y*.7-clock*.2);
        gl_FragColor=vec4(tint,dark*drift*(1.-lit));${SHADER_TAIL}
      }`,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.1;
  mesh.renderOrder = 20;
  mesh.visible = false;
  return { mesh, uniforms };
}

/** Foam blobs for the wake and for splashes: one instanced draw call. */
export function spray(count = 56) {
  const geo = new THREE.CircleGeometry(1, 8);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xe2f6ee, transparent: true, opacity: 0.6, depthWrite: false }), count);
  mesh.frustumCulled = false;
  const bits = Array.from({ length: count }, () => ({ x: 0, z: 0, vx: 0, vz: 0, age: 1, life: 1, size: 0 }));
  const pose = new THREE.Object3D();
  let next = 0;
  return {
    mesh,
    emit(x: number, z: number, vx: number, vz: number, size: number, life: number) {
      Object.assign(bits[next], { x, z, vx, vz, size, life, age: 0 });
      next = (next + 1) % count;
    },
    update(dt: number) {
      bits.forEach((b, i) => {
        if (b.age < b.life) {
          b.age += dt;
          b.x += b.vx * dt;
          b.z += b.vz * dt;
          b.vx *= 1 - 2 * dt;
          b.vz *= 1 - 2 * dt;
        }
        // Foam spreads out, then thins away.
        const k = Math.min(1, b.age / b.life);
        const s = b.size * (0.45 + k) * Math.min(1, (1 - k) * 2.2);
        pose.position.set(b.x, 0.05, b.z);
        pose.scale.set(s, 1, s);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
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
  // The searchlight lamp on the wheelhouse roof.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
  lamp.position.set(0, 0.95, 0.4);
  group.add(lamp);
  // The tow rope lives in the scene: the app stretches it from the stern to the raft.
  const rope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1), mat(0xffcf79));
  rope.visible = false;
  // A chevron that circles the tug and points at the next place to go.
  const tip = new THREE.Shape();
  tip.moveTo(0, 0.34);
  tip.lineTo(0.26, -0.16);
  tip.lineTo(0, -0.04);
  tip.lineTo(-0.26, -0.16);
  tip.closePath();
  const pointerGeo = new THREE.ShapeGeometry(tip);
  pointerGeo.rotateX(Math.PI / 2);
  const pointer = new THREE.Mesh(pointerGeo, new THREE.MeshBasicMaterial({ color: 0xfff1a8, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }));
  pointer.renderOrder = 21;
  return { group, rope, pointer };
}

export function raft(point: Raft) {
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
  // A raft that is sinking wears a red ring that closes in as its time runs out.
  let fuse: THREE.Mesh | null = null;
  if (point.fuse) {
    fuse = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 28), new THREE.MeshBasicMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    fuse.rotation.x = -Math.PI / 2;
    fuse.position.y = 0.14;
    group.add(fuse);
  }
  group.position.set(point.x, 0, point.z);
  return { group, label, fuse };
}
