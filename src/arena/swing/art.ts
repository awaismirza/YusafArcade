/** Swing Circuit scenery: the diorama, the robot, the rope ribbon and particles. */
import * as THREE from "three";
import { mulberry32 } from "../kit/math";
import { mat } from "../kit/three";
import { R, anchorPos, type AnchorKind, type Level, type State } from "./physics";

export type Theme = { sky: [string, string]; fog: number; far: number; mid: number; near: number; block: number; cap: number; pit: number };

export const THEMES: Theme[] = [
  { sky: ["#69b7ea", "#fde7c2"], fog: 0xcfe3ee, far: 0x9cc0dc, mid: 0x7c9fbd, near: 0x56708a, block: 0x8a6a4f, cap: 0x7cc56c, pit: 0x2b3f52 },
  { sky: ["#3f4f86", "#f0a978"], fog: 0xd9a58e, far: 0xa58aa5, mid: 0x7a6488, near: 0x4d4060, block: 0x6b6f80, cap: 0xe0a94d, pit: 0x2a2236 },
  { sky: ["#7fd5cb", "#fff3cf"], fog: 0xd8efe2, far: 0xa5d6c3, mid: 0x82bba4, near: 0x5b9580, block: 0x5d8b6c, cap: 0xf3d36b, pit: 0x234239 },
  { sky: ["#2c3d55", "#8ea3b5"], fog: 0x8798a8, far: 0x63768a, mid: 0x4c5d70, near: 0x37465a, block: 0x55616f, cap: 0xa9c1d4, pit: 0x141d29 },
  { sky: ["#1c0d14", "#6e2918"], fog: 0x4a1f17, far: 0x45212a, mid: 0x351a22, near: 0x26131a, block: 0x40363b, cap: 0xb87344, pit: 0x200a08 },
  { sky: ["#170f3d", "#5d3fa0"], fog: 0x40307a, far: 0x3a2d72, mid: 0x2d2360, near: 0x221a4b, block: 0x3a3568, cap: 0xa596ff, pit: 0x0d0a24 },
];

export const KIND_COLOR: Record<AnchorKind, number> = { fixed: 0x5ff2ff, once: 0xffc94a, bungee: 0x7dff8a, timed: 0xff8a3d };

const DEPTH = 4;
/** Blocks sit behind the play plane so the robot runs along their front edge. */
const ZC = 0.8 - DEPTH / 2;
const box = new THREE.BoxGeometry(1, 1, 1);

/** Far hills, factories and girders at three depths: the perspective camera gives the parallax. */
export function buildBackdrop(L: Level, seed: number, th: Theme): THREE.Group {
  const g = new THREE.Group();
  const rng = mulberry32(seed * 977 + 13);
  let x0 = L.start.x;
  let x1 = L.goal.x;
  for (const b of L.blocks) {
    x0 = Math.min(x0, b.x);
    x1 = Math.max(x1, b.x + b.w);
  }
  const base = Math.min(...L.blocks.map((b) => b.y + b.h)) - 12;
  const layer = (z: number, color: number, wMin: number, wMax: number, hMin: number, hMax: number, pad: number, chimneys: boolean): void => {
    const items: { x: number; w: number; h: number }[] = [];
    for (let x = x0 - pad; x < x1 + pad; ) {
      const w = wMin + rng() * (wMax - wMin);
      items.push({ x: x + w / 2, w, h: hMin + rng() * (hMax - hMin) });
      if (chimneys && rng() < 0.35) items.push({ x: x + w * rng(), w: 0.8, h: hMax + 4 + rng() * 6 });
      x += w * (0.7 + rng() * 0.5);
    }
    const m = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color }), items.length);
    const o = new THREE.Object3D();
    items.forEach((it, i) => {
      o.position.set(it.x, base + it.h / 2, z);
      o.scale.set(it.w, it.h, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    g.add(m);
  };
  layer(-70, th.far, 14, 30, 14, 34, 140, false);
  layer(-38, th.mid, 5, 11, 10, 22, 90, true);
  layer(-16, th.near, 1.2, 2.4, 6, 18, 50, false);
  // A girder rail across the near layer.
  const rail = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: th.near }));
  rail.position.set((x0 + x1) / 2, base + 15, -16);
  rail.scale.set(x1 - x0 + 100, 0.6, 1);
  g.add(rail);
  // Soft clouds.
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, fog: false });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(cloudGeo, cloudMat);
    c.position.set(x0 - 40 + rng() * (x1 - x0 + 80), base + 34 + rng() * 14, -60 - rng() * 10);
    c.scale.set(5 + rng() * 6, 1.3 + rng(), 1);
    g.add(c);
  }
  return g;
}

export type AnchorArt = { core: THREE.Mesh; halo: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: number };

export type LevelArt = {
  group: THREE.Group;
  anchors: AnchorArt[];
  bolts: THREE.Mesh[];
  keys: THREE.Group[];
  doors: THREE.Mesh[];
  flags: THREE.MeshStandardMaterial[];
  goal: THREE.Mesh;
  update(t: number, s: State): void;
};

/** Platforms, hazards, hooks and pickups for one level. */
export function buildLevel(L: Level, th: Theme): LevelArt {
  const group = new THREE.Group();
  const o = new THREE.Object3D();
  const solids = L.blocks.filter((b) => b.kind !== "spike");
  // Blocks and their coloured top caps are two instanced meshes.
  const blocks = new THREE.InstancedMesh(box, mat(0xffffff, { roughness: 0.8 }), L.blocks.length);
  const caps = new THREE.InstancedMesh(box, mat(0xffffff, { roughness: 0.6 }), solids.length);
  const blockColor = new THREE.Color(th.block);
  const dark = new THREE.Color(th.block).multiplyScalar(0.55);
  L.blocks.forEach((b, i) => {
    o.position.set(b.x + b.w / 2, b.y + b.h / 2, ZC);
    o.scale.set(b.w, b.h, DEPTH);
    o.updateMatrix();
    blocks.setMatrixAt(i, o.matrix);
    blocks.setColorAt(i, b.kind === "spike" ? new THREE.Color(0x5a2a2a) : b.h > 6 ? dark.clone().lerp(blockColor, 0.6) : blockColor);
  });
  solids.forEach((b, i) => {
    o.position.set(b.x + b.w / 2, b.y + b.h - 0.12, ZC);
    o.scale.set(b.w + 0.12, 0.3, DEPTH + 0.12);
    o.updateMatrix();
    caps.setMatrixAt(i, o.matrix);
    caps.setColorAt(i, new THREE.Color(b.kind === "bounce" ? 0xff5fa8 : th.cap));
  });
  group.add(blocks, caps);

  // Spikes: rows of cones along each spike block.
  const spikes = L.blocks.filter((b) => b.kind === "spike");
  const cones: { x: number; y: number }[] = [];
  for (const b of spikes) for (let x = b.x + 0.25; x < b.x + b.w; x += 0.5) for (let k = 0; k < 3; k++) cones.push({ x, y: b.y + b.h });
  if (cones.length) {
    const cone = new THREE.InstancedMesh(new THREE.ConeGeometry(0.24, 0.6, 6), mat(0xd9dde4, { metalness: 0.7, roughness: 0.3 }), cones.length);
    cones.forEach((c, i) => {
      o.position.set(c.x, c.y + 0.28, ZC + ((i % 3) - 1) * 1.2);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      cone.setMatrixAt(i, o.matrix);
    });
    group.add(cone);
  }

  // Springs under bounce pads.
  for (const b of L.blocks.filter((k) => k.kind === "bounce")) {
    for (let x = b.x + 0.6; x < b.x + b.w; x += 1.2) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 14), mat(0xffd5e8, { metalness: 0.6 }));
      coil.position.set(x, b.y + b.h + 0.05, ZC + DEPTH / 2 - 0.2);
      group.add(coil);
    }
  }

  // Lava sea.
  let lava: THREE.Mesh | null = null;
  if (L.lava !== undefined) {
    lava = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3b00, emissiveIntensity: 1.1, roughness: 0.4 }));
    lava.position.set((L.start.x + L.goal.x) / 2, L.lava - 4, 0);
    lava.scale.set(L.goal.x - L.start.x + 160, 8, 60);
    group.add(lava);
  }

  // Wind tunnels and gravity fields with drifting streaks.
  const zones: { b: { x: number; y: number; w: number; h: number }; dx: number; dy: number; color: number }[] = [];
  for (const w of L.wind ?? []) {
    const m = Math.hypot(w.fx, w.fy) || 1;
    zones.push({ b: w, dx: w.fx / m, dy: w.fy / m, color: 0x9be7ff });
  }
  for (const f of L.flips ?? []) zones.push({ b: f, dx: 0, dy: 1, color: 0xc49bff });
  const streakData: { zone: number; u: number; v: number; z: number }[] = [];
  const zr = mulberry32(5);
  zones.forEach((zn, zi) => {
    const field = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: zn.color, transparent: true, opacity: 0.1, depthWrite: false }));
    field.position.set(zn.b.x + zn.b.w / 2, zn.b.y + zn.b.h / 2, ZC);
    field.scale.set(zn.b.w, zn.b.h, DEPTH);
    group.add(field);
    const n = Math.round((zn.b.w * zn.b.h) / 5);
    for (let i = 0; i < n; i++) streakData.push({ zone: zi, u: zr(), v: zr(), z: ZC + (zr() - 0.5) * DEPTH });
  });
  const streaks = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }), Math.max(1, streakData.length));
  streaks.count = streakData.length;
  streakData.forEach((_, i) => streaks.setColorAt(i, new THREE.Color(zones[streakData[i].zone].color)));
  group.add(streaks);

  // Hooks: a glowing core, a halo ring, and a track for moving ones.
  const anchors: AnchorArt[] = L.anchors.map((a) => {
    const base = KIND_COLOR[a.kind ?? "fixed"];
    const m = new THREE.MeshBasicMaterial({ color: base, toneMapped: false });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(a.kind === "once" ? 0.34 : 0.3, 1), m);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 28), new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.6, toneMapped: false }));
    group.add(core, halo);
    if (a.move) {
      const len = Math.hypot(a.move.dx, a.move.dy) * 2;
      const track = new THREE.Mesh(box, mat(0x2b3444, { metalness: 0.6 }));
      track.position.set(a.x, a.y, -0.5);
      track.scale.set(len + 0.5, 0.14, 0.14);
      track.rotation.z = Math.atan2(a.move.dy, a.move.dx);
      group.add(track);
    }
    if (a.spin) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(a.spin.r, 0.07, 6, 48), mat(0x2b3444, { metalness: 0.6 }));
      ring.position.set(a.x, a.y, -0.5);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.4, 12), mat(0x8a93a6, { metalness: 0.7 }));
      hub.rotation.x = Math.PI / 2;
      hub.position.set(a.x, a.y, -0.5);
      group.add(ring, hub);
    }
    if (!a.move && !a.spin) {
      // A short bracket from above so fixed hooks look mounted.
      const post = new THREE.Mesh(box, mat(0x39404f, { metalness: 0.6 }));
      post.position.set(a.x, a.y + 0.9, -0.4);
      post.scale.set(0.16, 1.4, 0.16);
      group.add(post);
    }
    return { core, halo, mat: m, base };
  });

  // Bolts are hex nuts.
  const nutGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 6);
  const nutMat = mat(0xffd54a, { metalness: 0.3, roughness: 0.3, emissive: 0x9a6a00 });
  const bolts = L.bolts.map((b) => {
    const n = new THREE.Mesh(nutGeo, nutMat);
    n.position.set(b.x, b.y, 0);
    n.rotation.x = Math.PI / 2;
    group.add(n);
    return n;
  });

  const gold = mat(0xffcc33, { metalness: 0.3, roughness: 0.3, emissive: 0x8a5a00 });
  const keys = (L.keys ?? []).map((k) => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 18), gold);
    ring.position.y = 0.25;
    const stem = new THREE.Mesh(box, gold);
    stem.scale.set(0.1, 0.55, 0.1);
    stem.position.y = -0.18;
    const tooth = new THREE.Mesh(box, gold);
    tooth.scale.set(0.2, 0.08, 0.1);
    tooth.position.set(0.12, -0.38, 0);
    g.add(ring, stem, tooth);
    g.position.set(k.x, k.y, 0);
    group.add(g);
    return g;
  });
  const doors = (L.doors ?? []).map((d) => {
    const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xffc23a, emissive: 0x7a4b00, metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.92 }));
    m.position.set(d.x + d.w / 2, d.y + d.h / 2, ZC);
    m.scale.set(d.w, d.h, DEPTH - 0.4);
    group.add(m);
    return m;
  });

  const flags = (L.checkpoints ?? []).map((c) => {
    const pole = new THREE.Mesh(box, mat(0xdfe6ee, { metalness: 0.6 }));
    pole.position.set(c.x, c.y - R + 1.2, -1.2);
    pole.scale.set(0.1, 2.4, 0.1);
    const fm = mat(0x9aa4b2, { emissive: 0x000000, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), fm);
    flag.position.set(c.x + 0.45, c.y - R + 2.1, -1.2);
    group.add(pole, flag);
    return fm;
  });

  // The finish gate: two posts, a chequered bar and a glowing curtain.
  const gx = L.goal.x + L.goal.w / 2;
  const gy = L.goal.y;
  const gh = L.goal.h;
  const postMat = mat(0xf4f6fb, { metalness: 0.4 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(box, postMat);
    p.position.set(gx, gy + gh / 2, ZC + sx * 1.4);
    p.scale.set(0.3, gh, 0.3);
    group.add(p);
  }
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 8;
  const cg = c.getContext("2d")!;
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    cg.fillStyle = (i + j) % 2 ? "#111" : "#fff";
    cg.fillRect(i * 4, j * 4, 4, 4);
  }
  const chk = new THREE.CanvasTexture(c);
  chk.magFilter = THREE.NearestFilter;
  chk.colorSpace = THREE.SRGBColorSpace;
  const bar = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ map: chk }));
  bar.position.set(gx, gy + gh, ZC);
  bar.scale.set(0.4, 0.4, 3.1);
  group.add(bar);
  const goal = new THREE.Mesh(new THREE.PlaneGeometry(2.8, gh), new THREE.MeshBasicMaterial({ color: 0x6dffb4, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  goal.rotation.y = Math.PI / 2;
  goal.position.set(gx, gy + gh / 2, ZC);
  group.add(goal);

  return {
    group, anchors, bolts, keys, doors, flags, goal,
    update(t, s) {
      L.anchors.forEach((a, i) => {
        const p = anchorPos(a, t);
        const art = anchors[i];
        art.core.position.set(p.x, p.y, 0);
        art.halo.position.set(p.x, p.y, 0);
        art.core.rotation.y = t * 1.5 + i;
        const used = s.used[i];
        art.mat.color.setHex(used ? 0x4a5160 : art.base);
        (art.halo.material as THREE.MeshBasicMaterial).opacity = used ? 0.08 : 0.35 + 0.25 * Math.sin(t * 4 + i);
        art.halo.scale.setScalar(1 + 0.08 * Math.sin(t * 3 + i));
      });
      bolts.forEach((b, i) => {
        b.visible = !s.bolts[i];
        b.rotation.z = t * 2 + i;
        b.position.y = L.bolts[i].y + Math.sin(t * 2.4 + i) * 0.08;
      });
      keys.forEach((k, i) => {
        k.visible = !s.keys[i];
        k.rotation.y = t * 2;
      });
      doors.forEach((d, i) => {
        const open = s.keys[i];
        const target = open ? 0.001 : 1;
        d.scale.y += ((L.doors![i].h * target) - d.scale.y) * 0.1;
        d.visible = d.scale.y > 0.05;
      });
      flags.forEach((f, i) => {
        f.color.setHex(i <= s.cp ? 0x3ee07a : 0x9aa4b2);
        f.emissive.setHex(i <= s.cp ? 0x0d5a2a : 0x000000);
      });
      (goal.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.1 * Math.sin(t * 3);
      if (lava) (lava.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.9 + 0.3 * Math.sin(t * 2);
      streakData.forEach((sd, i) => {
        const zn = zones[sd.zone];
        const wrap = (v: number, m: number): number => ((v % m) + m) % m;
        const x = zn.b.x + wrap(sd.u * zn.b.w + zn.dx * t * 6, zn.b.w);
        const y = zn.b.y + wrap(sd.v * zn.b.h + zn.dy * t * 6, zn.b.h);
        o.position.set(x, y, sd.z);
        o.rotation.set(0, 0, Math.atan2(zn.dy, zn.dx));
        o.scale.set(0.9, 0.05, 0.05);
        o.updateMatrix();
        streaks.setMatrixAt(i, o.matrix);
      });
      streaks.instanceMatrix.needsUpdate = true;
      o.rotation.set(0, 0, 0);
    },
  };
}

export type Robot = { group: THREE.Group; body: THREE.Group; eyes: THREE.MeshBasicMaterial; tip: THREE.MeshBasicMaterial; wheel: THREE.Mesh };

/** A round little workshop robot with a visor, an antenna and a single wheel. */
export function buildRobot(): Robot {
  const group = new THREE.Group();
  const body = new THREE.Group();
  // Turn the face a little toward the camera while it heads right.
  body.rotation.y = -0.7;
  group.add(body);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 18), mat(0xf3f5fa, { metalness: 0.25, roughness: 0.35 }));
  body.add(shell);
  const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, 0.06, 8, 30), mat(0xff7a2f, { roughness: 0.4 }));
  band.rotation.x = Math.PI / 2;
  band.position.y = -0.08;
  body.add(band);
  // The dark visor wraps the front (+x) of the shell, with two glowing eyes on it.
  const visor = new THREE.Mesh(new THREE.SphereGeometry(R * 1.03, 20, 10, Math.PI - 0.95, 1.9, 0.85, 0.95), mat(0x1b2333, { metalness: 0.5, roughness: 0.15 }));
  body.add(visor);
  const eyes = new THREE.MeshBasicMaterial({ color: 0x6ff6ff, toneMapped: false });
  for (const side of [-0.32, 0.32]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), eyes);
    const th = 1.2;
    e.position.set(Math.sin(th) * Math.cos(side), Math.cos(th), Math.sin(th) * Math.sin(side)).multiplyScalar(R * 1.07);
    e.scale.set(0.6, 1.3, 1);
    body.add(e);
  }
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 6), mat(0x9aa3b5, { metalness: 0.7 }));
  stalk.position.set(-0.05, R + 0.14, 0);
  stalk.rotation.z = 0.25;
  body.add(stalk);
  const tip = new THREE.MeshBasicMaterial({ color: 0xff5f6d, toneMapped: false });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), tip);
  ball.position.set(-0.1, R + 0.32, 0);
  body.add(ball);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.07, 8, 16), mat(0x2a3142, { roughness: 0.7 }));
  wheel.position.y = -R + 0.05;
  body.add(wheel);
  return { group, body, eyes, tip, wheel };
}

/** A flat strip in the z = 0 plane that follows a polyline (rope and trail). */
export class Ribbon {
  mesh: THREE.Mesh;
  private pos: Float32Array;
  constructor(private n: number, material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array((n + 1) * 6);
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    const idx: number[] = [];
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
  }
  /** pts must hold n + 1 points. width may taper from w0 to w1. */
  set(pts: { x: number; y: number }[], w0: number, w1 = w0, z = 0.05): void {
    for (let i = 0; i <= this.n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(this.n, i + 1)];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const w = (w0 + (w1 - w0) * (i / this.n)) / 2;
      const p = pts[i];
      this.pos.set([p.x - dy * w, p.y + dx * w, z, p.x + dy * w, p.y - dx * w, z], i * 6);
    }
    (this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** A pool of small glowing bits for grabs, landings and pickups. */
export class Particles {
  mesh: THREE.InstancedMesh;
  private p: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number }[] = [];
  private o = new THREE.Object3D();
  private next = 0;
  constructor(private size = 140) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), size);
    for (let i = 0; i < size; i++) {
      this.p.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 1 });
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.frustumCulled = false;
  }
  burst(x: number, y: number, n: number, color: number, speed = 5, up = 0): void {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.size;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      Object.assign(this.p[i], { x, y, z: (Math.random() - 0.5) * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up, vz: (Math.random() - 0.5) * 2, life: 0, max: 0.45 + Math.random() * 0.4, s: 0.6 + Math.random() * 1.1 });
      this.mesh.setColorAt(i, c);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number): void {
    this.p.forEach((q, i) => {
      if (q.life < q.max) {
        q.life += dt;
        q.vy -= 9 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.z += q.vz * dt;
      }
      const k = q.life < q.max ? (1 - q.life / q.max) * q.s : 0;
      this.o.position.set(q.x, q.y, q.z);
      this.o.scale.setScalar(k);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
