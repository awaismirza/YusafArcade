import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { saveBest } from "../../ui/arcadeKit";
import { clamp, segClosest } from "../kit/math";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture, mat } from "../kit/three";
import { addExitButton, el, hud, toast } from "../kit/ui";
import { CampaignLevel, LEVELS, WORLDS } from "./levels";
import {
  Beam, beamLen, checkBeam, createSim, designCost, DT, finishX, freeJoints, isAnchor, levelAnchors, Mat, MAT_ORDER, MATS, P, placeBeam,
  Sim, starsFor, step, stress, VEHICLES, VehicleKind,
} from "./sim";
import "./style.css";

const MAT_HEX: Record<Mat, number> = { road: 0x3b4250, wood: 0xc68a4c, steel: 0x6f93bf, cable: 0x30343c };
const MAT_CSS: Record<Mat, string> = { road: "#3b4250", wood: "#c68a4c", steel: "#6f93bf", cable: "#30343c" };
const VEHICLE_HEX: Record<VehicleKind, number> = { car: 0xef4444, van: 0xfacc15, bus: 0xf97316, truck: 0x2563eb };
const TRUSS_Z = 0.95;
const STORE = "yusaf-span-progress";
const starText = (n: number): string => "★".repeat(n) + `<i>${"★".repeat(3 - n)}</i>`;

type Progress = { stars: number[]; best: number[] };
type Mode = "select" | "edit" | "test" | "replay" | "result";

/** Saved stars and cheapest costs. If storage is blocked everything is unlocked for this visit. */
function loadProgress(): { prog: Progress; saved: boolean } {
  const prog: Progress = { stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) };
  try {
    localStorage.setItem(`${STORE}-probe`, "1");
    localStorage.removeItem(`${STORE}-probe`);
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "null") as Partial<Progress> | null;
    LEVELS.forEach((_, i) => {
      const s = Number(raw?.stars?.[i]);
      const b = Number(raw?.best?.[i]);
      prog.stars[i] = Number.isFinite(s) ? clamp(Math.round(s), 0, 3) : 0;
      prog.best[i] = Number.isFinite(b) && b > 0 ? b : 0;
    });
    return { prog, saved: true };
  } catch {
    return { prog, saved: false };
  }
}
function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(p));
  } catch {
    /* storage unavailable: progress lasts for this visit */
  }
}

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; rot: number; spin: number; life: number; max: number; sx: number; sy: number; sz: number; g: number; debris: boolean; wet: boolean };

export function start(onExit: () => void): () => void {
  const shell = startShell("#0d1a2b");
  const { root, renderer } = shell;
  root.classList.add("span-works");
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 300);
  const sun = addLights(scene, { hemiSky: 0xe0f2ff, hemiGround: 0x4b5d3a, sun: 0xfff1dc });
  sun.castShadow = false;
  sun.position.set(-6, 20, 16);

  const { prog, saved } = loadProgress();
  const designs: Beam[][] = LEVELS.map(() => []);
  let index = 0;
  let level: CampaignLevel = LEVELS[0];
  let beams: Beam[] = [];
  let undo: Beam[][] = [];
  let material: Mat = "road";
  let mode: Mode = "select";
  let sim: Sim | null = null;
  let acc = 0;
  let speed = 1;
  let afterEnd = 0;
  let shownBreaks = 0;
  let replayFrom = 0;
  let focus = -1;
  let disposed = false;
  const splashed = new Set<number>();
  let confetti: Confetti | null = null;
  const wheelTurn: number[] = [];
  let lastTest: { cost: number; sim: Sim } | null = null;

  // ------------------------------------------------------------------------------- shared geometry and materials
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  cyl.rotateX(Math.PI / 2);
  const disc = new THREE.CircleGeometry(1, 24);
  const ring = new THREE.RingGeometry(0.97, 1, 64);
  const hill = new THREE.SphereGeometry(1, 18, 10);
  const mats = new Map<number, THREE.MeshStandardMaterial>();
  const solid = (hex: number): THREE.MeshStandardMaterial => {
    let m = mats.get(hex);
    if (!m) mats.set(hex, (m = mat(hex)));
    return m;
  };
  const sceneryGroup = new THREE.Group();
  scene.add(sceneryGroup);
  const sceneryMats: THREE.Material[] = [];
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, parent: THREE.Object3D = sceneryGroup): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  };

  const MAX_BARS = 700;
  const bars = new THREE.InstancedMesh(box, mat(0xffffff, { roughness: 0.6 }), MAX_BARS);
  bars.frustumCulled = false;
  const pins = new THREE.InstancedMesh(cyl, mat(0xd7dde6, { metalness: 0.4, roughness: 0.35 }), 300);
  pins.frustumCulled = false;
  const anchorPins = new THREE.InstancedMesh(cyl, mat(0xe2483d, { metalness: 0.2 }), 80);
  anchorPins.frustumCulled = false;
  const handles = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }), 300);
  handles.frustumCulled = false;
  handles.renderOrder = 5;
  const bitsMesh = new THREE.InstancedMesh(box, mat(0xffffff, { roughness: 0.8 }), 500);
  bitsMesh.frustumCulled = false;
  scene.add(bars, pins, anchorPins, handles, bitsMesh);
  const ghost = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false }));
  ghost.renderOrder = 8;
  const reach = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false }));
  reach.renderOrder = 7;
  scene.add(ghost, reach);
  ghost.visible = reach.visible = false;
  const focusRing = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, depthTest: false }));
  focusRing.renderOrder = 9;
  focusRing.visible = false;
  scene.add(focusRing);
  let gridDots: THREE.Points | null = null;
  const water = add(box, new THREE.MeshStandardMaterial({ color: 0x3fa7d6, transparent: true, opacity: 0.86, roughness: 0.15, metalness: 0.1 }), 0, 0, 0, 1, 1, 1, scene);
  const boats: THREE.Object3D[] = [];
  const vehicleGroup = new THREE.Group();
  scene.add(vehicleGroup);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // ------------------------------------------------------------------------------- HTML
  addExitButton(root, onExit);
  const levelsBtn = el("button", "ar-exit span-levels-btn", "☰ Levels", root);
  const chips = hud(root, { top: "max(10px,env(safe-area-inset-top))", right: "max(10px,env(safe-area-inset-right))" });
  const hint = el("div", "span-hint", "", root);
  const bar = el("div", "span-bar", "", root);
  const matBox = el("div", "span-group", "", bar);
  const toolBox = el("div", "span-group", "", bar);
  const undoBtn = el("button", "span-btn", "↶ Undo", toolBox);
  const clearBtn = el("button", "span-btn", "✕ Clear", toolBox);
  const testBtn = el("button", "span-btn span-test", "▶ Test", toolBox);
  const lenLabel = el("div", "span-len", "", root);
  lenLabel.style.display = "none";
  const matBtns = new Map<Mat, HTMLButtonElement>();
  for (const m of MAT_ORDER) {
    const b = el("button", "span-btn span-mat", `<b style="background:${MAT_CSS[m]}"></b>${MATS[m].name}<small>$${MATS[m].cost}/m</small>`, matBox);
    b.addEventListener("click", () => setMaterial(m));
    matBtns.set(m, b);
  }
  let overlay: HTMLElement | null = null;
  const closeOverlay = (): void => {
    overlay?.remove();
    overlay = null;
  };

  // ------------------------------------------------------------------------------- scenery
  function buildScenery(): void {
    // Scenery shares geometry and cached materials, so only the per-level extras are freed here.
    sceneryGroup.clear();
    for (const m of sceneryMats.splice(0)) m.dispose();
    hill.dispose();
    boats.length = 0;
    const w = WORLDS[level.world];
    if (scene.background instanceof THREE.Texture) scene.background.dispose();
    scene.background = gradientTexture(w.sky[0], w.sky[1]);
    scene.fog = new THREE.Fog(new THREE.Color(w.sky[1]), 40, 110);
    const rock = solid(w.rock);
    const grass = solid(w.grass);
    const asphalt = solid(0x2f343d);
    const concrete = solid(0xa3abb5);
    const { left: L, right: R, floor } = level;
    const deep = floor - 6;
    // Banks, grass and the approach roads.
    for (const [x0, x1, y] of [[L.x - 40, L.x, L.y], [R.x, R.x + 40, R.y]]) {
      add(box, rock, (x0 + x1) / 2, (y + deep) / 2, -1, x1 - x0, y - deep, 8);
      add(box, grass, (x0 + x1) / 2, y - 0.08, -1, x1 - x0 + 0.02, 0.18, 8.04);
      add(box, asphalt, (x0 + x1) / 2, y + 0.02, 0, x1 - x0, 0.06, 2.1);
    }
    // Piers and towers.
    for (const p of level.piers) {
      const base = p.x < L.x ? L.y : p.x > R.x ? R.y : deep;
      add(box, concrete, p.x, (p.y + base) / 2 - 0.1, 0, 0.7, p.y - base - 0.2, 1.7);
      add(box, solid(0x7c8794), p.x, p.y - 0.15, 0, 0.9, 0.3, 2.3);
    }
    // Rolling hills far behind.
    const hillTone = new THREE.Color(w.grass).lerp(new THREE.Color(w.sky[1]), 0.45).getHex();
    const cx = (L.x + R.x) / 2;
    for (let i = 0; i < 7; i++) {
      const m = mat(hillTone, { roughness: 1 });
      sceneryMats.push(m);
      add(hill, m, cx - 45 + i * 15 + (i % 2) * 4, floor - 2, -30 - (i % 3) * 6, 11 + (i % 3) * 3, 6 + ((i * 7) % 5), 6);
    }
    // Finish flag.
    const fx = finishX(level);
    add(cyl, solid(0xf1f5f9), fx, R.y + 1.1, -1.3, 0.05, 0.05, 2.2).rotation.x = Math.PI / 2;
    add(box, solid(0x22c55e), fx + 0.4, R.y + 1.95, -1.3, 0.8, 0.5, 0.04);
    // Boat channels, each with a sailing boat.
    for (const c of level.clear) {
      const zone = new THREE.MeshBasicMaterial({ color: 0xff5d5d, transparent: true, opacity: 0.2, depthWrite: false });
      sceneryMats.push(zone);
      const top = c.y1;
      add(box, zone, (c.x0 + c.x1) / 2, (top + floor) / 2, 0, c.x1 - c.x0, top - floor, 2.4);
      const boat = new THREE.Group();
      boat.position.set((c.x0 + c.x1) / 2, floor, -3.2);
      add(box, solid(0xf8fafc), 0, 0.25, 0, 2.6, 0.55, 1, boat);
      add(box, solid(0xdc2626), 0, 0.05, 0, 2.62, 0.2, 1.02, boat);
      const mastH = top - floor - 0.3;
      add(cyl, solid(0x6b4f35), 0, 0.5 + mastH / 2, 0, 0.06, 0.06, mastH, boat).rotation.x = Math.PI / 2;
      add(box, solid(0xfff7e6), 0.5, 0.7 + mastH * 0.45, 0, 0.9, mastH * 0.65, 0.03, boat);
      sceneryGroup.add(boat);
      boats.push(boat);
    }
    // Water.
    (water.material as THREE.MeshStandardMaterial).color.setHex(w.water);
    water.position.set(cx, floor - 3, -4);
    water.scale.set(160, 6, 30);
    // Build-grid dots.
    if (gridDots) {
      scene.remove(gridDots);
      gridDots.geometry.dispose();
      (gridDots.material as THREE.Material).dispose();
    }
    const dots: number[] = [];
    const g = level.grid;
    for (let x = g.x0; x <= g.x1; x++) for (let y = g.y0; y <= g.y1; y++) {
      const inRock = (x < L.x && y < L.y) || (x > R.x && y < R.y);
      if (!inRock) dots.push(x, y, TRUSS_Z + 0.05);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
    gridDots = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, opacity: 0.55, depthTest: false }));
    gridDots.renderOrder = 4;
    scene.add(gridDots);
  }

  // ------------------------------------------------------------------------------- vehicles
  type VMesh = { g: THREE.Group; wheels: THREE.Mesh[] };
  let vMeshes: VMesh[] = [];
  function buildVehicles(): void {
    vehicleGroup.clear();
    vMeshes = level.vehicles.map((kind) => {
      const g = new THREE.Group();
      const body = solid(VEHICLE_HEX[kind]);
      const glass = solid(0xbfe3ff);
      const { base, r } = VEHICLES[kind];
      const len = base + r * 2 + 0.3;
      if (kind === "truck") {
        add(box, solid(0x94a3b8), -0.35, r + 0.75, 0, len - 0.9, 1.15, 1.4, g);
        add(box, body, len / 2 - 0.45, r + 0.55, 0, 0.9, 0.95, 1.35, g);
        add(box, glass, len / 2 - 0.12, r + 0.75, 0, 0.3, 0.35, 1.2, g);
      } else if (kind === "bus") {
        add(box, body, 0, r + 0.7, 0, len, 1.1, 1.35, g);
        add(box, glass, 0, r + 0.95, 0, len - 0.2, 0.35, 1.38, g);
      } else {
        const h = kind === "van" ? 0.95 : 0.45;
        add(box, body, 0, r + 0.15 + h / 2, 0, len, h, 1.3, g);
        add(box, kind === "van" ? glass : body, kind === "van" ? len / 2 - 0.2 : -0.05, r + 0.15 + h + 0.2 - (kind === "van" ? 0.45 : 0), 0, kind === "van" ? 0.3 : len * 0.55, 0.4, 1.2, g);
        if (kind === "car") add(box, glass, -0.05, r + 0.15 + h + 0.2, 0, len * 0.5, 0.3, 1.22, g);
      }
      const wheels: THREE.Mesh[] = [];
      for (const wx of [base / 2, -base / 2]) for (const wz of [0.62, -0.62]) {
        const wm = add(cyl, solid(0x1f2328), wx, 0, wz, r, r, 0.28, g);
        add(box, solid(0xcbd5e1), 0, 0, 0, 0.9, 0.25, 1.05, wm);
        wheels.push(wm);
      }
      vehicleGroup.add(g);
      return { g, wheels };
    });
  }
  function drawVehicles(s: Sim): void {
    s.vehicles.forEach((v, i) => {
      const m = vMeshes[i];
      if (!m) return;
      const x = (v.front.x + v.rear.x) / 2;
      const y = Math.max((v.front.y + v.rear.y) / 2, level.floor - 1.5);
      m.g.position.set(x, y - v.front.r, 0);
      m.g.rotation.z = Math.atan2(v.front.y - v.rear.y, v.front.x - v.rear.x);
      const moved = Math.hypot(v.front.x - v.front.px, v.front.y - v.front.py);
      wheelTurn[i] = (wheelTurn[i] ?? 0) - moved / v.front.r;
      for (const w of m.wheels) w.rotation.z = wheelTurn[i];
    });
  }

  // ------------------------------------------------------------------------------- particles and debris
  const bits: Bit[] = [];
  const bitColors: number[] = [];
  function spawn(b: Partial<Bit> & { x: number; y: number }, hex: number): void {
    if (bits.length >= 500) {
      bits.shift();
      bitColors.shift();
    }
    bits.push({ z: 0, vx: 0, vy: 0, vz: 0, rot: 0, spin: 0, life: 0, max: 1.4, sx: 0.12, sy: 0.12, sz: 0.12, g: 9.8, debris: false, wet: false, ...b });
    bitColors.push(hex);
  }
  function splash(x: number, big: number): void {
    gameAudio.shoot();
    for (let i = 0; i < 14 * big; i++) {
      const a = Math.random() * Math.PI;
      const sp = 2 + Math.random() * 3 * Math.sqrt(big);
      spawn({ x, y: level.floor + 0.05, z: (Math.random() - 0.5) * 2, vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp, vz: (Math.random() - 0.5) * 2, max: 0.9 + Math.random() * 0.5, sx: 0.1, sy: 0.1, sz: 0.1 }, 0xe0f2fe);
    }
  }
  function snapped(s: Sim, k: number): void {
    const mb = s.members[k];
    const a = s.joints[mb.a];
    const b = s.joints[mb.b];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const zs = mb.m === "road" ? [0] : [TRUSS_Z, -TRUSS_Z];
    for (const t of [0.25, 0.75]) {
      const vx = ((a.x - a.px) * (1 - t) + (b.x - b.px) * t) / DT;
      const vy = ((a.y - a.py) * (1 - t) + (b.y - b.py) * t) / DT;
      for (const z of zs) {
        spawn({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z, vx: clamp(vx, -6, 6) + (t - 0.5) * 1.5, vy: clamp(vy, -6, 6) + 1, rot: ang, spin: (t - 0.5) * 6, max: 8, sx: len / 2, sy: mb.m === "road" ? 0.18 : 0.12, sz: mb.m === "road" ? 2 : 0.12, debris: true }, MAT_HEX[mb.m]);
      }
    }
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    for (let i = 0; i < 12; i++) {
      spawn({ x: mx, y: my, z: (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 2, spin: 10, max: 1 + Math.random(), sx: 0.08, sy: 0.08, sz: 0.08 }, mb.m === "wood" ? 0xf2c58a : 0xfff3b0);
    }
  }
  function updateBits(dt: number): void {
    let n = 0;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      b.life += dt;
      if (b.life > b.max) continue;
      if (b.debris && b.y < level.floor && !b.wet) {
        b.wet = true;
        splash(b.x, 1);
        b.vx *= 0.2;
        b.vy = -0.6;
        b.g = 0;
        b.spin *= 0.1;
        b.max = b.life + 2;
      }
      b.vy -= b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rot += b.spin * dt;
      const fade = b.debris ? Math.min(1, (b.max - b.life) / 1.2) : 1 - b.life / b.max;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, b.rot);
      dummy.scale.set(b.sx * (b.debris ? 1 : fade), b.sy * fade, b.sz * (b.debris ? 1 : fade));
      dummy.updateMatrix();
      bitsMesh.setMatrixAt(n, dummy.matrix);
      bitsMesh.setColorAt(n, color.setHex(bitColors[i]));
      n++;
    }
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i].life > bits[i].max) {
      bits.splice(i, 1);
      bitColors.splice(i, 1);
    }
    bitsMesh.count = n;
    bitsMesh.instanceMatrix.needsUpdate = true;
    if (bitsMesh.instanceColor) bitsMesh.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------- drawing the bridge
  const stressColor = (s: number): THREE.Color => (s < 0.5 ? color.setRGB(0.25 + s * 1.5, 0.82, 0.32) : color.setRGB(1, 0.82 - (s - 0.5) * 1.5, 0.22 - (s - 0.5) * 0.3));
  function putBar(i: number, ax: number, ay: number, bx: number, by: number, z: number, thick: number, depth: number): void {
    dummy.position.set((ax + bx) / 2, (ay + by) / 2, z);
    dummy.rotation.set(0, 0, Math.atan2(by - ay, bx - ax));
    dummy.scale.set(Math.hypot(bx - ax, by - ay) + (depth > 1 ? 0.05 : 0), thick, depth);
    dummy.updateMatrix();
    bars.setMatrixAt(i, dummy.matrix);
  }
  function putPin(mesh: THREE.InstancedMesh, i: number, x: number, y: number, r: number, depth: number): void {
    dummy.position.set(x, y, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, r, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  const allBeams = (): (Beam & { pre: boolean })[] => [...level.pre.map((b) => ({ ...b, pre: true })), ...beams.map((b) => ({ ...b, pre: false }))];
  function drawBridge(time: number): void {
    let n = 0;
    let np = 0;
    const thick: Record<Mat, number> = { road: 0.2, wood: 0.17, steel: 0.13, cable: 0.05 };
    const drawMember = (ax: number, ay: number, bx: number, by: number, m: Mat): void => {
      if (n > MAX_BARS - 3) return;
      if (m === "road") {
        putBar(n, ax, ay, bx, by, 0, thick.road, 2.1);
        bars.setColorAt(n++, color);
      } else for (const z of [TRUSS_Z, -TRUSS_Z]) {
        putBar(n, ax, ay, bx, by, z, thick[m], m === "cable" ? 0.05 : 0.14);
        bars.setColorAt(n++, color);
      }
    };
    const pinAt = new Set<string>();
    if (sim) {
      const s = sim;
      const live = new Set<number>();
      s.members.forEach((mb, k) => {
        if (mb.broken) return;
        const a = s.joints[mb.a];
        const b = s.joints[mb.b];
        if (mode === "replay" && k === focus) color.setRGB(1, 1, 1).lerp(new THREE.Color(0xffe14d), 0.5 + 0.5 * Math.sin(time * 12));
        else if (mb.m === "cable" && mb.force <= 0.01) color.setHex(0x8b95a5);
        else stressColor(clamp(stress(mb), 0, 1));
        drawMember(a.x, a.y, b.x, b.y, mb.m);
        live.add(mb.a).add(mb.b);
      });
      for (const j of live) {
        const q = s.joints[j];
        if (!q.fixed && np < 300) putPin(pins, np++, q.x, q.y, 0.1, 2.05);
      }
    } else {
      for (const b of allBeams()) {
        color.setHex(MAT_HEX[b.m]);
        if (b.pre) color.multiplyScalar(0.8);
        drawMember(b.a.x, b.a.y, b.b.x, b.b.y, b.m);
        for (const p of [b.a, b.b]) {
          const k = `${p.x},${p.y}`;
          if (!pinAt.has(k) && !isAnchor(level, p) && np < 300) {
            pinAt.add(k);
            putPin(pins, np++, p.x, p.y, 0.1, 2.05);
          }
        }
      }
    }
    bars.count = n;
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    pins.count = np;
    pins.instanceMatrix.needsUpdate = true;
    const anchors = levelAnchors(level);
    anchors.forEach((a, i) => {
      for (const [k, z] of [TRUSS_Z, -TRUSS_Z].entries()) {
        putPin(anchorPins, i * 2 + k, a.x, a.y, 0.24, 0.3);
        anchorPins.getMatrixAt(i * 2 + k, dummy.matrix);
        dummy.matrix.setPosition(a.x, a.y, z);
        anchorPins.setMatrixAt(i * 2 + k, dummy.matrix);
      }
    });
    anchorPins.count = anchors.length * 2;
    anchorPins.instanceMatrix.needsUpdate = true;
    // Big round handles on every joint while building.
    let nh = 0;
    if (mode === "edit") {
      const r = Math.min(0.45, pxToWorld() * 22);
      for (const p of editJoints()) {
        dummy.position.set(p.x, p.y, TRUSS_Z + 0.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(r, r, 1);
        dummy.updateMatrix();
        handles.setMatrixAt(nh, dummy.matrix);
        handles.setColorAt(nh++, color.setHex(isAnchor(level, p) ? 0xff8a7a : 0xffffff));
      }
    }
    handles.count = nh;
    handles.instanceMatrix.needsUpdate = true;
    if (handles.instanceColor) handles.instanceColor.needsUpdate = true;
    if (gridDots) gridDots.visible = mode === "edit";
  }
  function editJoints(): P[] {
    const out = new Map<string, P>();
    for (const p of levelAnchors(level)) out.set(`${p.x},${p.y}`, p);
    for (const b of allBeams()) for (const p of [b.a, b.b]) out.set(`${p.x},${p.y}`, p);
    return [...out.values()];
  }

  // ------------------------------------------------------------------------------- camera
  const cam = { x: 0, y: 0, H: 10 };
  const want = { x: 0, y: 0, H: 10 };
  let snapCam = true;
  function margins(): { top: number; bottom: number } {
    const { h } = shell.size();
    const top = Math.max(60, hint.getBoundingClientRect().bottom + 6);
    const bottom = Math.max(40, h - bar.getBoundingClientRect().top + 6);
    return { top, bottom };
  }
  function fit(): void {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    const g = level.grid;
    const { top, bottom } = margins();
    const frac = Math.max(0.35, (h - top - bottom) / h);
    // Leave room on the left for the waiting traffic.
    const x0 = Math.min(g.x0, level.left.x - 4.5);
    const gw = g.x1 - x0 + 1.6;
    const gh = g.y1 - g.y0 + 1.2;
    const H = Math.max(gh / frac, gw / camera.aspect);
    let x = (x0 + g.x1) / 2;
    const y = (g.y0 + g.y1) / 2 - ((bottom - top) / 2) * (H / h);
    let HH = H;
    if ((mode === "test" || mode === "replay") && sim) {
      HH = mode === "replay" ? Math.min(H, 9) : H * 0.88;
      const vis = HH * camera.aspect;
      let fx = sim.vehicles.reduce((s, v) => s + v.front.x, 0) / Math.max(1, sim.vehicles.length);
      if (mode === "replay" && focus >= 0) {
        const mb = sim.members[focus];
        fx = (sim.joints[mb.a].x + sim.joints[mb.b].x) / 2;
        want.y = (sim.joints[mb.a].y + sim.joints[mb.b].y) / 2;
      }
      x = vis >= gw ? x : clamp(fx, x0 + vis / 2 - 1, g.x1 - vis / 2 + 1);
    }
    want.x = x;
    if (!(mode === "replay" && focus >= 0)) want.y = y;
    want.H = HH;
  }
  function applyCamera(dt: number): void {
    const k = snapCam ? 1 : 1 - Math.exp(-dt * 3.5);
    snapCam = false;
    cam.x += (want.x - cam.x) * k;
    cam.y += (want.y - cam.y) * k;
    cam.H += (want.H - cam.H) * k;
    const d = cam.H / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(cam.x, cam.y + d * 0.09, d);
    camera.lookAt(cam.x, cam.y, 0);
    camera.updateProjectionMatrix();
  }
  const pxToWorld = (): number => cam.H / shell.size().h;
  shell.onResize(() => {
    fit();
    snapCam = true;
  });

  // ------------------------------------------------------------------------------- HUD
  function refreshHud(): void {
    const cost = designCost(beams);
    const over = cost > level.budget;
    chips.set("level", `${index + 1} · ${level.name}`);
    chips.set("cost", `$${cost} / $${level.budget}`, over ? "#ef4444" : cost <= level.target ? "#facc15" : undefined);
    const costChip = chips.el.children[1] as HTMLElement | undefined;
    costChip?.classList.toggle("span-over", over);
    if (level.maxJoints) chips.set("pivots", `Pivots ${freeJoints(level, beams)}/${level.maxJoints}`);
    if (level.wind) chips.set("wind", "💨 Gusts");
    if (sim) chips.set("stress", `Stress ${Math.round(sim.maxStress * 100)}%`);
    else chips.set("stress", `★ $${level.target}`);
    undoBtn.disabled = undo.length === 0 || mode !== "edit";
    clearBtn.disabled = beams.length === 0 || mode !== "edit";
    testBtn.innerHTML = mode === "test" || mode === "replay" ? "■ Stop" : "▶ Test";
    testBtn.classList.toggle("stop", mode === "test" || mode === "replay");
    for (const [m, b] of matBtns) {
      b.style.display = level.mats.includes(m) ? "" : "none";
      b.classList.toggle("on", m === material);
      b.disabled = mode !== "edit";
    }
  }
  function setHint(): void {
    const keysTip = shell.desktop ? " · Keys: 1–4 material, Z undo, Space test" : "";
    hint.innerHTML = `<b>${level.hint}</b><span>Drag from a joint to build · tap a beam to remove${keysTip}</span>`;
  }

  // ------------------------------------------------------------------------------- building
  function setMaterial(m: Mat): void {
    if (!level.mats.includes(m) || mode !== "edit") return;
    material = m;
    gameAudio.playNote(220 + MAT_ORDER.indexOf(m) * 70);
    refreshHud();
  }
  function commit(next: Beam[]): void {
    undo.push(beams);
    if (undo.length > 80) undo.shift();
    beams = next;
    designs[index] = beams;
    refreshHud();
  }
  function doUndo(): void {
    if (mode !== "edit") return;
    const prev = undo.pop();
    if (!prev) return;
    beams = prev;
    designs[index] = beams;
    gameAudio.slash();
    refreshHud();
  }
  function doClear(): void {
    if (mode !== "edit" || beams.length === 0) return;
    commit([]);
    gameAudio.slash();
  }

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hitPoint = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  function toWorld(e: PointerEvent): { x: number; y: number } | null {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(plane, hitPoint) ? { x: hitPoint.x, y: hitPoint.y } : null;
  }
  type Drag = { id: number; from: P | null; sx: number; sy: number; moved: boolean; to: P | null; err: string | null };
  let drag: Drag | null = null;
  /** Grid point to end the beam at: the snapped pointer, pulled back within the material's reach. */
  function target(from: P, w: { x: number; y: number }): P {
    const snap = { x: Math.round(w.x), y: Math.round(w.y) };
    const max = MATS[material].maxLen;
    if (Math.hypot(snap.x - from.x, snap.y - from.y) <= max + 1e-9) return snap;
    let best = from;
    let bd = Infinity;
    const R = Math.floor(max);
    for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) {
      if (Math.hypot(dx, dy) > max + 1e-9) continue;
      const q = { x: from.x + dx, y: from.y + dy };
      const d = Math.hypot(q.x - w.x, q.y - w.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }
  function onDown(e: PointerEvent): void {
    gameAudio.unlock();
    if (mode !== "edit" || drag) return;
    const w = toWorld(e);
    if (!w) return;
    const hitR = Math.max(0.35, pxToWorld() * 28);
    let from: P | null = null;
    let bd = hitR;
    for (const p of editJoints()) {
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d < bd) {
        bd = d;
        from = p;
      }
    }
    drag = { id: e.pointerId, from, sx: e.clientX, sy: e.clientY, moved: false, to: null, err: null };
    try {
      renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* older Safari */
    }
    e.preventDefault();
  }
  function onMove(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 9) drag.moved = true;
    if (!drag.moved || !drag.from) return;
    const w = toWorld(e);
    if (!w) return;
    const to = target(drag.from, w);
    drag.to = to;
    const b: Beam = { a: drag.from, b: to, m: material };
    drag.err = to.x === drag.from.x && to.y === drag.from.y ? "" : checkBeam(level, beams, b);
    const len = beamLen(b);
    const ok = drag.err === null;
    ghost.visible = len > 0;
    dummy.position.set((b.a.x + b.b.x) / 2, (b.a.y + b.b.y) / 2, TRUSS_Z + 0.2);
    dummy.rotation.set(0, 0, Math.atan2(b.b.y - b.a.y, b.b.x - b.a.x));
    ghost.position.copy(dummy.position);
    ghost.rotation.copy(dummy.rotation);
    ghost.scale.set(len, material === "road" ? 0.24 : 0.16, 0.1);
    (ghost.material as THREE.MeshBasicMaterial).color.setHex(ok ? MAT_HEX[material] : 0xef4444).lerp(new THREE.Color(0xffffff), ok ? 0.25 : 0);
    reach.visible = true;
    reach.position.set(drag.from.x, drag.from.y, TRUSS_Z + 0.15);
    const R = MATS[material].maxLen;
    reach.scale.set(R, R, 1);
    lenLabel.style.display = "block";
    lenLabel.classList.toggle("bad", !ok);
    lenLabel.innerHTML = drag.err ? drag.err : `${len.toFixed(1)} m of ${R} · $${Math.round(len * MATS[material].cost)}`;
    const sp = new THREE.Vector3(to.x, to.y, TRUSS_Z).project(camera);
    const { w: sw, h: sh } = shell.size();
    lenLabel.style.left = `${clamp(((sp.x + 1) / 2) * sw, 90, sw - 90)}px`;
    lenLabel.style.top = `${clamp(((1 - sp.y) / 2) * sh - 54, 70, sh - 120)}px`;
  }
  function endDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    ghost.visible = reach.visible = false;
    lenLabel.style.display = "none";
    if (mode !== "edit") return;
    if (!d.moved) {
      // A tap: remove the nearest player beam under the finger.
      const w = toWorld(e);
      if (!w) return;
      const tapR = Math.max(0.3, pxToWorld() * 22);
      let best = -1;
      let bd = tapR;
      allBeams().forEach((b, i) => {
        const c = segClosest(w.x, w.y, b.a.x, b.a.y, b.b.x, b.b.y);
        const dd = Math.hypot(c.x - w.x, c.y - w.y);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      });
      if (best < 0) return;
      if (best < level.pre.length) {
        toast(root, "Built for you", 600, "#fde68a");
        return;
      }
      const gone = beams[best - level.pre.length];
      commit(beams.filter((q) => q !== gone));
      gameAudio.slash();
      return;
    }
    if (!d.from || !d.to || (d.to.x === d.from.x && d.to.y === d.from.y)) return;
    const res = placeBeam(level, beams, { a: d.from, b: d.to, m: material });
    if (typeof res === "string") {
      toast(root, res, 900, "#fca5a5");
      gameAudio.hit();
      return;
    }
    commit(res);
    gameAudio.playNote(330 + beamLen({ a: d.from, b: d.to }) * 90);
  }
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  shell.addCleanup(() => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", endDrag);
    canvas.removeEventListener("pointercancel", endDrag);
  });

  // ------------------------------------------------------------------------------- testing
  function resetRun(): void {
    sim = null;
    acc = 0;
    afterEnd = 0;
    shownBreaks = 0;
    splashed.clear();
    focus = -1;
    focusRing.visible = false;
    wheelTurn.length = 0;
    bits.length = bitColors.length = 0;
    confetti?.dispose();
    confetti = null;
  }
  function startTest(): void {
    if (mode !== "edit") return;
    const cost = designCost(beams);
    if (cost > level.budget) {
      toast(root, `Over budget by $${cost - level.budget}`, 1100, "#fca5a5");
      gameAudio.hit();
      return;
    }
    resetRun();
    sim = createSim(level, beams);
    speed = 1;
    mode = "test";
    gameAudio.jump();
    lastTest = null;
    fit();
    refreshHud();
  }
  function stopTest(): void {
    resetRun();
    mode = "edit";
    buildVehicles();
    fit();
    refreshHud();
  }
  function startReplay(): void {
    if (!lastTest || lastTest.sim.breaks.length === 0) return;
    closeOverlay();
    resetRun();
    const s = createSim(level, beams);
    replayFrom = Math.max(0, lastTest.sim.firstBreakT - 1.4);
    while (s.t < replayFrom) step(s);
    sim = s;
    focus = lastTest.sim.breaks[0];
    speed = 0.22;
    mode = "replay";
    buildVehicles();
    fit();
    snapCam = true;
    refreshHud();
    toast(root, "Slow motion", 900, "#fde68a");
  }
  function finishTest(): void {
    if (!sim) return;
    const s = sim;
    const cost = designCost(beams);
    const stars = starsFor(level, cost, s);
    lastTest = { cost, sim: s };
    if (stars > 0) {
      const prev = prog.stars[index];
      prog.stars[index] = Math.max(prev, stars);
      prog.best[index] = prog.best[index] > 0 ? Math.min(prog.best[index], cost) : cost;
      saveProgress(prog);
      saveBest("span", prog.stars.reduce((a, b) => a + b, 0));
    }
    showResult(stars, cost, s);
  }
  function showResult(stars: number, cost: number, s: Sim): void {
    mode = "result";
    refreshHud();
    closeOverlay();
    const won = s.status === "won";
    const scrim = el("div", "ar-scrim", "", root);
    overlay = scrim;
    const title = won ? (stars === 3 ? "Perfect bridge!" : "Made it across!") : s.reason === "stuck" ? "Stuck!" : "Splash!";
    const why = won
      ? `${cost <= level.target ? "✓" : "✗"} Cost $${cost} (target $${level.target})<br>${s.breaks.length === 0 ? "✓ Nothing broke" : `✗ ${s.breaks.length} beam${s.breaks.length === 1 ? "" : "s"} snapped`}`
      : s.breaks.length
        ? `A ${MATS[s.members[s.breaks[0]].m].name.toLowerCase()} beam snapped first. Watch the slow-motion replay to see where.`
        : s.reason === "stuck" ? "The traffic could not get across. Is the road joined all the way?" : "The road gave way. Add triangles and supports.";
    const card = el("div", "ar-card span-card", `<h2>${title}</h2><div class="span-stars">${starText(stars)}</div><p>${why}</p>`, scrim);
    card.dataset.scroll = "1";
    const grid = el("div", "ar-grid", "", card);
    const btn = (label: string, bg: string, fn: () => void): void => {
      const b = el("button", "ar-btn", label, grid);
      b.style.background = bg;
      b.addEventListener("click", fn);
    };
    if (won && index < LEVELS.length - 1) btn("Next level ›", "#16a34a", () => openLevel(index + 1));
    if (!won && s.breaks.length) btn("🔍 Slow-mo replay", "#b45309", startReplay);
    btn(won ? "Improve bridge" : "Fix the bridge", "#2563eb", () => {
      closeOverlay();
      stopTest();
    });
    btn("Levels", "#475569", showLevels);
  }

  // ------------------------------------------------------------------------------- levels
  const highest = (): number => prog.stars.reduce((h, s, i) => (s > 0 ? i : h), -1);
  const unlocked = (i: number): boolean => !saved || i <= highest() + 2;
  function showLevels(): void {
    closeOverlay();
    resetRun();
    mode = "select";
    refreshHud();
    fit();
    const scrim = el("div", "ar-scrim", "", root);
    overlay = scrim;
    const total = prog.stars.reduce((a, b) => a + b, 0);
    const card = el("div", "ar-card span-select", `<h2>Span Works</h2><p>Build a bridge, then press Test and watch it hold. ★ ${total} / ${LEVELS.length * 3}${saved ? "" : " · progress is not saved on this device"}</p>`, scrim);
    card.dataset.scroll = "1";
    WORLDS.forEach((w, wi) => {
      el("h3", "", `${wi + 1}. ${w.name} <small>${w.blurb}</small>`, card);
      const row = el("div", "span-row", "", card);
      LEVELS.forEach((l, i) => {
        if (l.world !== wi) return;
        const open = unlocked(i);
        const b = el("button", `span-lv${open ? "" : " locked"}`, `<em>${i + 1}</em><span>${l.name}</span><div class="span-stars">${open ? starText(prog.stars[i]) : "🔒"}</div><small>${prog.best[i] ? `Best $${prog.best[i]}` : `Budget $${l.budget}`}</small>`, row);
        b.style.setProperty("--tone", `#${new THREE.Color(w.grass).getHexString()}`);
        b.addEventListener("click", () => {
          if (!open) {
            toast(root, `Cross level ${highest() + 2} first`, 900, "#fde68a");
            return;
          }
          openLevel(i);
        });
      });
    });
  }
  function openLevel(i: number): void {
    closeOverlay();
    resetRun();
    index = i;
    level = LEVELS[i];
    beams = designs[i];
    undo = [];
    material = level.mats.includes(material) ? material : "road";
    if (i === 0 && beams.length === 0) material = "wood";
    mode = "edit";
    buildScenery();
    buildVehicles();
    setHint();
    refreshHud();
    fit();
    snapCam = true;
    gameAudio.unlock();
  }

  testBtn.addEventListener("click", () => (mode === "edit" ? startTest() : mode === "test" || mode === "replay" ? stopTest() : undefined));
  undoBtn.addEventListener("click", doUndo);
  clearBtn.addEventListener("click", doClear);
  levelsBtn.addEventListener("click", showLevels);
  const onKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const digit = /^Digit([1-4])$/.exec(e.code);
    if (digit) setMaterial(MAT_ORDER[Number(digit[1]) - 1]);
    else if (e.code === "KeyZ") doUndo();
    else if (e.code === "Space") {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      if (mode === "edit") startTest();
      else if (mode === "test" || mode === "replay") stopTest();
    } else if (e.code === "Escape" && (mode === "test" || mode === "replay")) stopTest();
  };
  window.addEventListener("keydown", onKey);
  shell.addCleanup(() => window.removeEventListener("keydown", onKey));

  // ------------------------------------------------------------------------------- frame loop
  // Automated checks on slow software renderers may run the simulation faster (?debug=1&simspeed=N).
  const params = new URLSearchParams(window.location.search);
  const debugSpeed = params.get("debug") === "1" ? clamp(Number(params.get("simspeed")) || 1, 1, 40) : 1;
  let parked: Sim | null = null;
  shell.onFrame((dt, time) => {
    if (sim && (mode === "test" || mode === "replay")) {
      const s = sim;
      acc += dt * speed * debugSpeed;
      let n = 0;
      while (acc >= DT && n < 60 * debugSpeed) {
        step(s);
        acc -= DT;
        n++;
      }
      if (n >= 60 * debugSpeed) acc = 0;
      while (shownBreaks < s.breaks.length) {
        snapped(s, s.breaks[shownBreaks]);
        if (shownBreaks < 6) gameAudio.hit();
        shownBreaks++;
      }
      s.vehicles.forEach((v, i) => {
        if (!splashed.has(i) && Math.min(v.front.y, v.rear.y) < level.floor) {
          splashed.add(i);
          splash((v.front.x + v.rear.x) / 2, 3);
        }
      });
      if (mode === "replay") {
        const mb = s.members[focus];
        focusRing.visible = true;
        focusRing.position.set((s.joints[mb.a].x + s.joints[mb.b].x) / 2, (s.joints[mb.a].y + s.joints[mb.b].y) / 2, TRUSS_Z + 0.3);
        const r = 0.6 + 0.15 * Math.sin(time * 8);
        focusRing.scale.set(r, r, 1);
        if (s.t > (lastTest?.sim.firstBreakT ?? 0) + 2.5 && lastTest) showResult(0, lastTest.cost, lastTest.sim);
      } else if (s.status !== "running") {
        afterEnd += dt;
        if (s.status === "won" && !confetti && afterEnd > 0.1) {
          confetti = new Confetti(scene, new THREE.Vector3(finishX(level), level.right.y + 1, 0), 6, 80);
          gameAudio.coin();
        }
        if (afterEnd > (s.status === "won" ? 1.4 : 2.6)) finishTest();
      }
      if ((mode as Mode) !== "result") chips.set("stress", `Stress ${Math.round(s.maxStress * 100)}%`, s.maxStress > 0.85 ? "#ef4444" : undefined);
      drawVehicles(s);
      fit();
    } else if (mode === "edit" || mode === "select") {
      if (!parked || parked.level !== level) parked = createSim(level, []);
      drawVehicles(parked);
    }
    for (const [i, b] of boats.entries()) {
      b.position.y = level.floor + Math.sin(time * 1.6 + i) * 0.06;
      b.rotation.z = Math.sin(time * 1.2 + i) * 0.03;
    }
    if (level.wind && (mode === "test" || mode === "replay") && Math.random() < dt * 6) {
      const g = level.grid;
      spawn({ x: g.x0 - 2, y: g.y0 + Math.random() * (g.y1 - g.y0 + 2), z: -2 + Math.random() * 3, vx: 9 + Math.random() * 4, max: 2.6, sx: 1.4, sy: 0.03, sz: 0.03, g: 0 }, 0xffffff);
    }
    updateBits(dt);
    confetti?.update(dt);
    if (confetti?.done) confetti = null;
    drawBridge(time);
    applyCamera(dt);
    renderer.render(scene, camera);
  });

  // ------------------------------------------------------------------------------- start
  buildScenery();
  buildVehicles();
  setHint();
  refreshHud();
  const jump = Number(new URLSearchParams(window.location.search).get("level"));
  if (Number.isInteger(jump) && jump >= 1 && jump <= LEVELS.length) openLevel(jump - 1);
  else showLevels();
  // Automated browser checks (?debug=1) read where a grid point is on screen.
  const probe = window as unknown as { spanProbe?: (x: number, y: number) => { x: number; y: number }; spanState?: () => unknown };
  if (new URLSearchParams(window.location.search).get("debug") === "1") {
    probe.spanProbe = (x, y) => {
      const v = new THREE.Vector3(x, y, 0).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    probe.spanState = () => ({ mode, beams: beams.length, t: sim?.t ?? 0, breaks: sim?.breaks.length ?? 0, status: sim?.status ?? "" });
  }

  return () => {
    if (disposed) return;
    disposed = true;
    delete probe.spanProbe;
    delete probe.spanState;
    closeOverlay();
    confetti?.dispose();
    if (gridDots) {
      gridDots.geometry.dispose();
      (gridDots.material as THREE.Material).dispose();
    }
    disposeScene(scene);
    for (const m of mats.values()) m.dispose();
    for (const m of sceneryMats) m.dispose();
    shell.dispose();
  };
}

