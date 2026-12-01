import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addJoystick, keyVec, Keys } from "../kit/controls";
import { courseRecord } from "../kit/record";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { addExitButton, el, hud, toast } from "../kit/ui";
import { LEVELS, WORLDS } from "./levels";
import { DT, newRun, pose, R, respawn, solid, starsFor, step, CRUMBLE_TIME, type Block, type Level, type Run, type V3 } from "./physics";
import "./style.css";

const SAVE_KEY = "yusaf-marble-progress";
const starHtml = (n: number): string => "★".repeat(n) + `<i>${"★".repeat(3 - n)}</i>`;
const fmt = (s: number): string => `${s.toFixed(1)} s`;

/** Saved stars per level. Everything still works (all levels open) when storage is unavailable. */
function loadProgress(): { ok: boolean; stars: number[] } {
  try {
    const probe = "yusaf-marble-probe";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as { stars?: unknown };
    const stars = Array.isArray(raw.stars) ? raw.stars.map((n) => (typeof n === "number" ? Math.max(0, Math.min(3, n)) : 0)) : [];
    return { ok: true, stars };
  } catch {
    return { ok: false, stars: [] };
  }
}

/** A pool of additive glowing particles drawn in one call: sparks, gem bursts, wind streaks and the trail. */
class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private tint: Float32Array;
  private life: Float32Array;
  private span: Float32Array;
  private grav: Float32Array;
  private next = 0;
  constructor(private n: number, size: number, tex: THREE.Texture) {
    this.pos = new Float32Array(n * 3).fill(-999);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.tint = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.span = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
  }
  emit(at: V3, color: number, speed: number, life: number, gravity = 6, dir?: V3): void {
    const c = new THREE.Color(color);
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.6);
    this.pos.set([at.x, at.y, at.z], i * 3);
    if (dir) this.vel.set([dir.x, dir.y, dir.z], i * 3);
    else this.vel.set([Math.cos(a) * s, speed * (0.3 + Math.random() * 0.8), Math.sin(a) * s], i * 3);
    this.tint.set([c.r, c.g, c.b], i * 3);
    this.life[i] = this.span[i] = life * (0.7 + Math.random() * 0.3);
    this.grav[i] = gravity;
  }
  burst(at: V3, count: number, color: number, speed: number, life = 0.6): void {
    for (let k = 0; k < count; k++) this.emit(at, color, speed, life);
  }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        this.pos[j + 1] = -999;
        continue;
      }
      this.vel[j + 1] -= this.grav[i] * dt;
      for (let k = 0; k < 3; k++) this.pos[j + k] += this.vel[j + k] * dt;
      const f = this.life[i] / this.span[i];
      for (let k = 0; k < 3; k++) this.col[j + k] = this.tint[j + k] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,.8)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** The marble's skin: bands and dots so its spin is easy to see. */
function marbleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#60a5fa");
  grad.addColorStop(0.5, "#3b82f6");
  grad.addColorStop(1, "#60a5fa");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#f8fafc";
  g.fillRect(0, 56, 256, 16);
  g.fillStyle = "#facc15";
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(32 + i * 64, 28 + (i % 2) * 72, 11, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#f472b6";
  g.fillRect(124, 0, 8, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Chevrons for a conveyor belt pointing along (u, v) in texture space. */
function beltTexture(bx: number, bz: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#334155";
  g.fillRect(0, 0, 64, 64);
  g.translate(32, 32);
  // Box top faces map u to local +x and v to local -z; the canvas is drawn with y pointing to +z.
  g.rotate(Math.atan2(bz, bx));
  g.strokeStyle = "#facc15";
  g.lineWidth = 9;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(-10, -18);
  g.lineTo(8, 0);
  g.lineTo(-10, 18);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function start(onExit: () => void): () => void {
  const shell = startShell("#121633");
  const { root, renderer } = shell;
  root.classList.add("marble-summit");
  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());
  let disposed = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
  const sun = addLights(scene, { shadowSize: 7, hemiSky: 0xe0e7ff, hemiGround: 0x4c3f73 });
  sun.intensity = 2.4;
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    // Narrow (phone) screens see a little more.
    camera.fov = w / h > 1.9 ? 50 : 55;
    camera.updateProjectionMatrix();
  });

  // ------------------------------------------------------------- persistent scene parts
  const dot = dotTexture();
  const fx = new Particles(420, 0.18, dot);
  scene.add(fx.points);
  shell.addCleanup(() => dot.dispose());

  const ballHolder = new THREE.Group();
  const ballTex = marbleTexture();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshPhysicalMaterial({ map: ballTex, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x1e3a8a, emissiveIntensity: 0.35 }));
  ball.castShadow = true;
  ball.receiveShadow = false;
  ballHolder.add(ball);
  scene.add(ballHolder);
  // A soft halo under the marble so its height is readable even without a shadow.
  const halo = new THREE.Mesh(new THREE.CircleGeometry(R * 1.3, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }));
  halo.rotation.x = -Math.PI / 2;
  scene.add(halo);

  // Clouds drifting far below the course, for depth (one draw call). Placed around each level in buildLevel.
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff, { roughness: 1, emissive: 0xcbd5e1, emissiveIntensity: 0.45, flatShading: true }), 40);
  scene.add(clouds);
  const placeClouds = (): void => {
    const o = new THREE.Object3D();
    const cx = (level.start.x + level.goal.x) / 2, cz = (level.start.z + level.goal.z) / 2;
    const span = Math.hypot(level.goal.x - level.start.x, level.goal.z - level.start.z) / 2;
    for (let i = 0; i < 40; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = span + 14 + ((i * 37) % 23);
      o.position.set(cx + Math.cos(a) * r, Math.min(level.start.y, level.goal.y) - 14 + ((i * 13) % 7), cz + Math.sin(a) * r);
      o.scale.set(3 + (i % 4), 1 + (i % 3) * 0.35, 2.5 + (i % 5) * 0.6);
      o.updateMatrix();
      clouds.setMatrixAt(i, o.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
  };

  // ------------------------------------------------------------- level state
  let li = 0;
  let level: Level = LEVELS[0];
  let run: Run = newRun(level);
  const levelGroup = new THREE.Group();
  scene.add(levelGroup);
  type Inst = { mesh: THREE.InstancedMesh; idx: number; b: Block; i: number; cap: boolean };
  let dynamicInst: Inst[] = [];
  let gates: { mesh: THREE.Mesh; b: Block; i: number; k: number }[] = [];
  let belts: { mesh: THREE.Mesh; b: Block; i: number; tex: THREE.Texture }[] = [];
  let gemMeshes: THREE.Mesh[] = [];
  let bumperMeshes: { g: THREE.Group; pulse: number; x: number; z: number }[] = [];
  let flags: { flag: THREE.Mesh; zone: number }[] = [];
  let buttons: { cap: THREE.Mesh; id: number }[] = [];
  let fans: { blades: THREE.Object3D; zone: number }[] = [];
  let goalRing: THREE.Object3D | null = null;
  let goalBeam: THREE.Mesh | null = null;

  const tq = new THREE.Quaternion();
  const te = new THREE.Euler();
  const tp = new THREE.Vector3();
  const ts = new THREE.Vector3();
  const tm = new THREE.Matrix4();
  const blockMatrix = (b: Block, t: number, cap: boolean, drop = 0, shrink = 1, shake = 0): THREE.Matrix4 => {
    const ps = pose(b, t);
    te.set(b.pitch ?? 0, ps.yaw, b.roll ?? 0, "YXZ");
    tq.setFromEuler(te);
    if (cap) {
      tp.set(0, b.h.y - 0.05, 0).applyQuaternion(tq);
      ts.set(2 * b.h.x + 0.03, 0.12, 2 * b.h.z + 0.03);
    } else {
      tp.set(0, 0, 0);
      ts.set(2 * b.h.x, 2 * b.h.y, 2 * b.h.z);
    }
    tp.x += ps.c.x + (shake ? Math.sin(t * 61) * shake : 0);
    tp.y += ps.c.y - drop;
    tp.z += ps.c.z + (shake ? Math.cos(t * 53) * shake : 0);
    ts.multiplyScalar(shrink);
    return tm.compose(tp, tq, ts);
  };

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const buildLevel = (): void => {
    for (const c of [...levelGroup.children]) {
      levelGroup.remove(c);
      if (c instanceof THREE.InstancedMesh || c instanceof THREE.Mesh) {
        // the shared unit box is reused; dispose only materials and unique geometries
        const m = c as THREE.Mesh;
        if (m.geometry !== unit) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const x of mats) {
          (x as THREE.MeshStandardMaterial).map?.dispose();
          x.dispose();
        }
      } else disposeScene(c);
    }
    dynamicInst = [];
    gates = [];
    belts = [];
    gemMeshes = [];
    bumperMeshes = [];
    flags = [];
    buttons = [];
    fans = [];
    const world = WORLDS[level.world];
    (scene.background as THREE.Texture | null)?.dispose();
    scene.background = gradientTexture(world.sky[0], world.sky[1]);
    scene.fog = new THREE.Fog(new THREE.Color(world.sky[1]), 35, 110);
    placeClouds();

    const kinds = level.blocks.map((b) => (b.gate !== undefined ? "gate" : b.belt ? "belt" : b.surf === "wall" ? "wall" : b.surf === "ice" ? "ice" : "floor"));
    const count = (k: string): number => Math.max(1, kinds.filter((x) => x === k).length);
    const bodies = new THREE.InstancedMesh(unit, mat(world.body, { roughness: 0.9 }), count("floor") + count("ice"));
    const caps = new THREE.InstancedMesh(unit, mat(0xffffff, { roughness: 0.7 }), count("floor"));
    const iceCaps = new THREE.InstancedMesh(unit, mat(0xc4ecff, { roughness: 0.06, metalness: 0.25, emissive: 0x38bdf8, emissiveIntensity: 0.3 }), count("ice"));
    const walls = new THREE.InstancedMesh(unit, mat(0xf8fafc, { roughness: 0.4 }), count("wall"));
    for (const m of [bodies, caps, iceCaps, walls]) m.count = 0;
    const col = new THREE.Color();
    const add = (mesh: THREE.InstancedMesh, b: Block, i: number, cap: boolean, color?: number): void => {
      const idx = mesh.count++;
      mesh.setMatrixAt(idx, blockMatrix(b, 0, cap));
      if (color !== undefined) mesh.setColorAt(idx, col.setHex(color));
      if (b.move || b.spin || b.surf === "crumble") dynamicInst.push({ mesh, idx, b, i, cap });
    };
    level.blocks.forEach((b, i) => {
      const k = kinds[i];
      if (k === "gate") {
        const m = new THREE.Mesh(unit, mat(0xef4444, { transparent: true, opacity: 0.75, emissive: 0xb91c1c, emissiveIntensity: 0.5 }));
        m.matrixAutoUpdate = false;
        m.matrix.copy(blockMatrix(b, 0, false));
        levelGroup.add(m);
        gates.push({ mesh: m, b, i, k: 1 });
      } else if (k === "belt") {
        const tex = beltTexture(b.belt!.x, b.belt!.z);
        tex.repeat.set(2 * b.h.x, 2 * b.h.z);
        const m = new THREE.Mesh(unit, mat(0xffffff, { map: tex, roughness: 0.6 }));
        m.matrixAutoUpdate = false;
        m.matrix.copy(blockMatrix(b, 0, false));
        m.receiveShadow = true;
        levelGroup.add(m);
        belts.push({ mesh: m, b, i, tex });
      } else if (k === "wall") add(walls, b, i, false);
      else {
        add(bodies, b, i, false);
        if (k === "ice") add(iceCaps, b, i, true);
        else {
          const shade = i % 2 ? 0.92 : 1;
          const base = b.surf === "sticky" ? 0xec6fb4 : b.surf === "crumble" ? 0xc9a27a : b.surf === "jump" ? 0xff8a3d : world.top;
          add(caps, b, i, true, col.setHex(base).multiplyScalar(shade).getHex());
          if (b.surf === "jump") {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(b.h.x, b.h.z) * 0.7, 0.07, 8, 28), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(b.c.x, b.c.y + b.h.y + 0.03, b.c.z);
            levelGroup.add(ring);
          }
        }
      }
    });
    for (const m of [bodies, caps, iceCaps, walls]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      levelGroup.add(shadowed(m, m !== bodies, true));
    }

    // bumpers
    for (const bu of level.bumpers) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(bu.r, bu.r * 1.1, 0.8, 24), mat(0xef4444, { roughness: 0.3, emissive: 0x7f1d1d, emissiveIntensity: 0.4 }));
      body.position.y = 0.4;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(bu.r * 0.95, 0.07, 8, 24), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.82;
      g.add(body, ring);
      g.position.set(bu.x, bu.y, bu.z);
      levelGroup.add(shadowed(g));
      bumperMeshes.push({ g, pulse: 0, x: bu.x, z: bu.z });
    }
    // gems
    for (const gp of level.gems) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), mat(0x67e8f9, { roughness: 0.15, metalness: 0.3, emissive: 0x0891b2, emissiveIntensity: 0.6 }));
      m.position.set(gp.x, gp.y, gp.z);
      m.scale.y = 1.4;
      levelGroup.add(m);
      gemMeshes.push(m);
    }
    // goal: glowing ring, light beam and flag
    const goal = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.04, 32), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.55 }));
    pad.position.y = 0.03;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.08, 10, 40), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    goalRing = ring;
    goalBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 6, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    goalBeam.position.y = 3;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 8), mat(0xf8fafc));
    pole.position.set(0.95, 0.9, 0);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38), new THREE.MeshStandardMaterial({ color: 0xf43f5e, side: THREE.DoubleSide }));
    flag.position.set(1.25, 1.6, 0);
    goal.add(pad, ring, goalBeam, pole, flag);
    goal.position.set(level.goal.x, level.goal.y, level.goal.z);
    levelGroup.add(goal);
    // zones
    level.zones.forEach((z, zi) => {
      const floor = z.c.y - z.h.y;
      if (z.kind === "check") {
        const g = new THREE.Group();
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 8), mat(0xe2e8f0));
        p.position.y = 0.65;
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshStandardMaterial({ color: 0x94a3b8, side: THREE.DoubleSide }));
        f.position.set(0.27, 1.12, 0);
        g.add(p, f);
        g.position.set(z.c.x + z.h.x + 0.1, floor, z.c.z);
        levelGroup.add(g);
        flags.push({ flag: f, zone: zi });
      } else if (z.kind === "switch") {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.08, 24), mat(0x1e293b));
        base.position.set(z.c.x, floor + 0.04, z.c.z);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.16, 24), mat(0x3b82f6, { emissive: 0x1d4ed8, emissiveIntensity: 0.6 }));
        cap.position.set(z.c.x, floor + 0.12, z.c.z);
        levelGroup.add(base, cap);
        buttons.push({ cap, id: z.id ?? 0 });
      } else if (z.kind === "wind" && z.f) {
        const f = z.f;
        const fl = Math.hypot(f.x, f.y, f.z);
        const dir = new THREE.Vector3(f.x / fl, f.y / fl, f.z / fl);
        const box = new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.07, depthWrite: false }));
        box.position.set(z.c.x, z.c.y, z.c.z);
        box.scale.set(2 * z.h.x, 2 * z.h.y, 2 * z.h.z);
        levelGroup.add(box);
        // the fan sits on the upwind face
        const reach = Math.abs(dir.x) * z.h.x + Math.abs(dir.y) * z.h.y + Math.abs(dir.z) * z.h.z;
        const fan = new THREE.Group();
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.1, 8, 28), mat(0x94a3b8, { metalness: 0.5, roughness: 0.3 }));
        const blades = new THREE.Group();
        for (let k = 0; k < 4; k++) {
          const bl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.04), mat(0xe2e8f0));
          bl.rotation.z = (k * Math.PI) / 4;
          blades.add(bl);
        }
        fan.add(rim, blades);
        fan.position.set(z.c.x - dir.x * reach, z.c.y - dir.y * reach, z.c.z - dir.z * reach);
        fan.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        levelGroup.add(fan);
        fans.push({ blades, zone: zi });
      }
    });
    sun.shadow.camera.updateProjectionMatrix();
  };

  // ------------------------------------------------------------- HUD and controls
  const info = hud(root, {});
  info.el.classList.add("ms-hud");
  const tools = el("div", "ms-tools", "", root);
  const restartBtn = el("button", "ms-tool", "↻", tools);
  restartBtn.setAttribute("aria-label", "Restart level");
  const pauseBtn = el("button", "ms-tool", "❚❚", tools);
  pauseBtn.setAttribute("aria-label", "Pause");
  const tip = el("div", "ar-chip ms-tip", "", root);
  const stick = shell.desktop ? null : addJoystick(root, { left: "max(18px, env(safe-area-inset-left))", bottom: "max(18px, env(safe-area-inset-bottom))" }, "#60a5fa", 1.25);
  if (stick) shell.addCleanup(() => stick.dispose());
  addExitButton(root, onExit);
  const showPlayUi = (on: boolean): void => {
    for (const e of [info.el, tools, tip, stick?.el]) if (e) e.style.display = on ? "" : "none";
  };
  showPlayUi(false);

  // Drag anywhere on the canvas to tilt, like an invisible stick.
  let drag: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (e) => {
    gameAudio.unlock();
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* older Safari */
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const s = Math.max(50, Math.min(shell.size().w, shell.size().h) * 0.12);
    drag.dx = (e.clientX - drag.x) / s;
    drag.dy = (e.clientY - drag.y) / s;
  });
  const endDrag = (e: PointerEvent): void => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // ------------------------------------------------------------- game flow
  const progress = loadProgress();
  let unlockAll = !progress.ok;
  const saveProgress = (): void => {
    if (!progress.ok) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ stars: progress.stars }));
    } catch {
      progress.ok = false;
      unlockAll = true;
    }
  };
  const sessionBest: number[] = [];
  const bestTime = (i: number): number | null => sessionBest[i] ?? courseRecord(`marble-${i + 1}`);
  const unlocked = (i: number): boolean => unlockAll || i === 0 || (progress.stars[i - 1] ?? 0) > 0;

  let phase: "menu" | "play" | "won" | "paused" = "menu";
  let started = false;
  let timer = 0;
  let falls = 0;
  let fallWait = 0;
  let winWait = 0;
  let tipTime = 0;
  let acc = 0;
  let squash = 0;
  let shake = 0;
  let confetti: Confetti | null = null;
  const tilt = { x: 0, z: 0 };
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let overlay: HTMLElement | null = null;
  const closeOverlay = (): void => {
    overlay?.remove();
    overlay = null;
  };

  const setTip = (html: string, secs = 5): void => {
    tip.innerHTML = html;
    tip.classList.remove("hide");
    tipTime = secs;
  };
  const controlsTip = (): string =>
    shell.desktop ? "<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows tilt · <kbd>R</kbd> restart · <kbd>P</kbd> pause" : "Use the stick, or drag anywhere, to tilt the world";

  const placeCamera = (): void => {
    const p = run.ball.p;
    camPos.set(p.x, p.y + 4.6, p.z + 7);
    camLook.set(p.x, p.y, p.z - 2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  };

  const begin = (i: number): void => {
    closeOverlay();
    li = i;
    level = LEVELS[i];
    run = newRun(level);
    buildLevel();
    started = false;
    timer = 0;
    falls = 0;
    fallWait = winWait = 0;
    acc = 0;
    ball.quaternion.identity();
    placeCamera();
    phase = "play";
    shell.setPaused(false);
    showPlayUi(true);
    const w = level.world;
    toast(root, level.name, 1100, "#fde68a");
    setTip(`<b>${w + 1}-${(i % 4) + 1}</b> · ${level.hint}<br>${controlsTip()}`, 6);
    renderHud();
  };
  const restart = (): void => {
    if (phase === "play" || phase === "paused" || phase === "won") begin(li);
  };

  const renderHud = (): void => {
    const got = run.gems.filter(Boolean).length;
    info.set("lv", `${level.world + 1}-${(li % 4) + 1} · ${level.name}`);
    const under = timer <= level.par;
    info.set("time", `⏱ <span class="${started ? (under ? "ms-under" : "ms-over") : ""}">${timer.toFixed(1)}</span>`);
    info.set("par", `Par ${level.par}s`);
    info.set("gems", `💎 ${got}/${level.gems.length}`);
  };

  const button = (parent: HTMLElement, label: string, color: string, onClick: () => void): HTMLButtonElement => {
    const b = el("button", "ar-btn", label, parent);
    b.style.background = color;
    b.addEventListener("click", () => {
      gameAudio.unlock();
      onClick();
    });
    return b;
  };

  const showSelect = (): void => {
    closeOverlay();
    phase = "menu";
    showPlayUi(false);
    const scrim = el("div", "ar-scrim", "", root);
    overlay = scrim;
    const total = progress.stars.reduce((a, b) => a + (b ?? 0), 0);
    const card = el("div", "ar-card ms-select", `<h2>Marble Summit</h2><p>Tilt the world to roll your marble to the glowing ring. ★ finish · ★ beat par · ★ every gem. Stars: ${total}/${LEVELS.length * 3}</p>`, scrim);
    card.dataset.scroll = "1";
    const worlds = el("div", "ms-worlds", "", card);
    WORLDS.forEach((w, wi) => {
      const box = el("div", "ms-world", `<h3>${wi + 1}. ${w.name}</h3>`, worlds);
      const grid = el("div", "ms-levels", "", box);
      LEVELS.forEach((lv, i) => {
        if (lv.world !== wi) return;
        const open = unlocked(i);
        const st = progress.stars[i] ?? 0;
        const best = bestTime(i);
        const b = el(
          "button",
          `ms-lv${open ? "" : " locked"}${st ? " done" : ""}`,
          `<b>${wi + 1}-${(i % 4) + 1} ${lv.name}</b><span>${open ? `<i>${"★".repeat(st)}<u>${"★".repeat(3 - st)}</u></i> ${best ? fmt(best) : ""}` : "🔒 Locked"}</span>`,
          grid,
        );
        b.setAttribute("aria-label", `${lv.name}${open ? "" : " (locked)"}`);
        if (open) b.addEventListener("click", () => {
          gameAudio.unlock();
          begin(i);
        });
      });
    });
    const foot = el("div", "ms-foot", "", card);
    if (!progress.ok) el("span", "ms-note", "Saving is off on this browser, so every level is open.", foot);
    else if (!unlockAll && LEVELS.some((_, i) => !unlocked(i))) button(foot, "Unlock all", "#64748b", () => {
      unlockAll = true;
      showSelect();
    });
    const next = LEVELS.findIndex((_, i) => unlocked(i) && !(progress.stars[i] ?? 0));
    button(foot, next >= 0 ? `▶ Play ${LEVELS[next].name}` : "▶ Play", "#16a34a", () => begin(Math.max(0, next)));
  };

  const pause = (): void => {
    if (phase !== "play") return;
    phase = "paused";
    shell.setPaused(true);
    const scrim = el("div", "ar-scrim", "", root);
    overlay = scrim;
    const card = el("div", "ar-card", `<h2>Paused</h2><p>${level.name} · ${level.hint}</p>`, scrim);
    const grid = el("div", "ar-grid", "", card);
    button(grid, "▶ Resume", "#16a34a", () => {
      closeOverlay();
      phase = "play";
      shell.setPaused(false);
    });
    button(grid, "↻ Restart", "#2563eb", () => begin(li));
    button(grid, "Levels", "#7c3aed", showSelect);
  };
  restartBtn.addEventListener("click", () => {
    gameAudio.unlock();
    if (phase === "play") restart();
  });
  pauseBtn.addEventListener("click", () => {
    gameAudio.unlock();
    pause();
  });

  const win = (): void => {
    phase = "won";
    const got = run.gems.filter(Boolean).length;
    const stars = starsFor(level, timer, got);
    const before = bestTime(li);
    const best = before === null || timer < before;
    if (best) sessionBest[li] = timer;
    courseRecord(`marble-${li + 1}`, timer);
    progress.stars[li] = Math.max(progress.stars[li] ?? 0, stars);
    saveProgress();
    saveBest("marble", progress.stars.reduce((a, b) => a + (b ?? 0), 0));
    const last = li === LEVELS.length - 1;
    showPlayUi(false);
    const scrim = el("div", "ar-scrim", "", root);
    overlay = scrim;
    const card = el(
      "div",
      "ar-card",
      `<h2>${last ? "You conquered the Summit!" : "Level complete!"}</h2><div class="ms-stars">${starHtml(stars)}</div>
      <div class="ms-rows"><span>Time</span><b>${fmt(timer)}${best ? " · best!" : ""}</b><span>Par</span><b>${level.par} s ${timer <= level.par ? "✓" : ""}</b>
      <span>Gems</span><b>${got}/${level.gems.length} ${got === level.gems.length ? "✓" : ""}</b><span>Falls</span><b>${falls}</b>
      <span>Total stars</span><b>${Math.max(getBest("marble"), progress.stars.reduce((a, b) => a + (b ?? 0), 0))}</b></div>`,
      scrim,
    );
    const grid = el("div", "ar-grid", "", card);
    if (!last) button(grid, "Next level ▶", "#16a34a", () => begin(li + 1));
    button(grid, "↻ Retry", "#2563eb", () => begin(li));
    button(grid, "Levels", "#7c3aed", showSelect);
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.code === "KeyR") restart();
    else if ((e.code === "KeyP" || e.code === "Escape") && phase === "play") pause();
  };
  window.addEventListener("keydown", onKey);

  // ------------------------------------------------------------- per-frame
  const handleEvents = (): void => {
    for (const ev of run.events) {
      const p = run.ball.p;
      switch (ev.k) {
        case "land":
          squash = Math.min(0.32, ev.speed * 0.045);
          if (ev.speed > 4) {
            fx.burst({ x: p.x, y: p.y - R, z: p.z }, 8, 0xffffff, 1.6, 0.35);
            gameAudio.playNote(150 + ev.speed * 10);
          }
          break;
        case "bump":
          fx.burst(ev.at, 10, 0xfca5a5, 3, 0.4);
          shake = Math.min(0.25, ev.speed * 0.025);
          for (const b of bumperMeshes) if (Math.hypot(b.x - ev.at.x, b.z - ev.at.z) < 1.5) b.pulse = 1;
          gameAudio.shoot();
          break;
        case "jump":
          fx.burst(ev.at, 16, 0xfdba74, 3, 0.5);
          gameAudio.jump();
          break;
        case "gem": {
          const g = level.gems[ev.i];
          fx.burst(g, 24, 0x67e8f9, 3.5, 0.7);
          gameAudio.coin();
          break;
        }
        case "switch":
          fx.burst(p, 18, 0x93c5fd, 3, 0.6);
          gameAudio.playNote(660);
          window.setTimeout(() => gameAudio.playNote(990), 120);
          toast(root, "Gate open!", 700, "#93c5fd");
          break;
        case "check":
          fx.burst(p, 18, 0x86efac, 2.5, 0.6);
          gameAudio.playNote(784);
          setTip("Checkpoint! You will start here if you fall.", 2.5);
          break;
        case "crumble":
          gameAudio.slash();
          break;
        case "goal":
          fx.burst(level.goal, 60, 0xfde68a, 5, 1);
          confetti?.dispose();
          confetti = new Confetti(scene, new THREE.Vector3(level.goal.x, level.goal.y, level.goal.z), 6, 70);
          gameAudio.coin();
          [523, 659, 784, 1047].forEach((f, k) => window.setTimeout(() => gameAudio.playNote(f), 120 * k + 80));
          winWait = 1.1;
          break;
        case "fall":
          falls++;
          gameAudio.hit();
          toast(root, "Whoops!", 600, "#fca5a5");
          fallWait = 0.9;
          break;
      }
    }
    run.events.length = 0;
  };

  const updateLevelVisuals = (dt: number, t: number): void => {
    const rt = run.t;
    const touched = new Set<THREE.InstancedMesh>();
    for (const d of dynamicInst) {
      const c = run.crumble[d.i];
      let drop = 0, shrink = 1, sh = 0;
      if (d.b.surf === "crumble" && c >= 0) {
        if (c < CRUMBLE_TIME) sh = 0.04;
        else {
          const k = Math.min(1, (c - CRUMBLE_TIME) / 0.6);
          drop = k * k * 4;
          shrink = 1 - k;
        }
      }
      d.mesh.setMatrixAt(d.idx, blockMatrix(d.b, rt, d.cap, drop, Math.max(0.0001, shrink), sh));
      touched.add(d.mesh);
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    for (const g of gates) {
      const open = !solid(run, level, g.i);
      g.k += ((open ? 0 : 1) - g.k) * Math.min(1, dt * 5);
      g.mesh.visible = g.k > 0.02;
      g.mesh.matrix.copy(blockMatrix(g.b, rt, false, (1 - g.k) * g.b.h.y * 2, 1));
    }
    for (const b of belts) {
      b.tex.offset.x -= b.b.belt!.x * dt;
      b.tex.offset.y += b.b.belt!.z * dt;
      b.mesh.matrix.copy(blockMatrix(b.b, rt, false));
    }
    gemMeshes.forEach((m, i) => {
      m.visible = !run.gems[i];
      m.rotation.y = t * 2 + i;
      m.position.y = level.gems[i].y + Math.sin(t * 3 + i) * 0.08;
    });
    for (const b of bumperMeshes) {
      b.pulse = Math.max(0, b.pulse - dt * 4);
      const s = 1 + b.pulse * 0.25;
      b.g.scale.set(s, 1, s);
    }
    for (const f of flags) (f.flag.material as THREE.MeshStandardMaterial).color.setHex(run.checkIndex >= f.zone ? 0x22c55e : 0x94a3b8);
    for (const b of buttons) {
      const on = run.switches[b.id];
      (b.cap.material as THREE.MeshStandardMaterial).color.setHex(on ? 0x22c55e : 0x3b82f6);
      (b.cap.material as THREE.MeshStandardMaterial).emissive.setHex(on ? 0x15803d : 0x1d4ed8);
      b.cap.scale.y = on ? 0.4 : 1;
    }
    for (const f of fans) {
      f.blades.rotation.z += dt * 14;
      const z = level.zones[f.zone];
      const fv = z.f!;
      const fl = Math.hypot(fv.x, fv.y, fv.z);
      if (Math.random() < dt * 40) {
        const at = { x: z.c.x + (Math.random() * 2 - 1) * z.h.x, y: z.c.y + (Math.random() * 2 - 1) * z.h.y, z: z.c.z + (Math.random() * 2 - 1) * z.h.z };
        fx.emit(at, 0xbae6fd, 0, 0.5, 0, { x: (fv.x / fl) * 7, y: (fv.y / fl) * 7, z: (fv.z / fl) * 7 });
      }
    }
    if (goalRing) goalRing.rotation.z = t * 1.5;
    if (goalBeam) (goalBeam.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(t * 3) * 0.05;
  };

  const wq = new THREE.Quaternion();
  const wv = new THREE.Vector3();
  shell.onFrame((dt, t) => {
    if (phase === "play") {
      // input: stick, drag and both keyboard layouts, in screen space (x right, y down)
      let ix = 0, iy = 0;
      const k1 = keyVec(keys, 0), k2 = keyVec(keys, 1);
      ix += k1.x + k2.x;
      iy += k1.y + k2.y;
      if (stick) {
        const v = stick.vec();
        ix += v.x;
        iy += v.y;
      }
      if (drag) {
        ix += drag.dx;
        iy += drag.dy;
      }
      const m = Math.hypot(ix, iy);
      if (m > 1) {
        ix /= m;
        iy /= m;
      }
      if (!started && m > 0.05 && run.status === "play") {
        started = true;
        gameAudio.unlock();
      }
      // The camera looks along -z, so screen right is +x and screen down is +z.
      const ease = 1 - Math.exp(-dt * 12);
      tilt.x += (ix - tilt.x) * ease;
      tilt.z += (iy - tilt.z) * ease;
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 12) {
        acc -= DT;
        n++;
        if (run.status === "play") step(run, level, started ? tilt : { x: 0, z: 0 });
      }
      if (started && run.status === "play") timer += dt;
      handleEvents();
      if (fallWait > 0 && (fallWait -= dt) <= 0) {
        respawn(run);
        ball.quaternion.identity();
        fx.burst({ x: run.check.x, y: run.check.y + 0.5, z: run.check.z }, 20, 0xc7d2fe, 2.5, 0.5);
      }
      if (winWait > 0 && (winWait -= dt) <= 0) win();
      if (tipTime > 0 && (tipTime -= dt) <= 0) tip.classList.add("hide");
      renderHud();
    }

    // marble: position, spin, squash, trail
    const b = run.ball;
    ballHolder.position.set(b.p.x, b.p.y, b.p.z);
    const w = Math.hypot(b.w.x, b.w.y, b.w.z);
    if (w > 1e-4 && run.status !== "won") {
      wv.set(b.w.x / w, b.w.y / w, b.w.z / w);
      wq.setFromAxisAngle(wv, w * dt);
      ball.quaternion.premultiply(wq);
    }
    squash = Math.max(0, squash - dt * 2.2);
    const sq = squash * 0.6;
    ballHolder.scale.set(1 + sq * 0.45, 1 - sq, 1 + sq * 0.45);
    if (run.status === "won") ballHolder.scale.multiplyScalar(Math.max(0.01, winWait / 1.1));
    const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
    if (speed > 3 && run.status === "play" && Math.random() < dt * 30) fx.emit({ x: b.p.x, y: b.p.y, z: b.p.z }, 0x93c5fd, 0, 0.45, 0, { x: 0, y: 0.2, z: 0 });
    halo.visible = b.grounded;
    halo.position.set(b.p.x, b.p.y - R + 0.02, b.p.z);

    updateLevelVisuals(dt, t);
    fx.update(dt);
    if (confetti) {
      confetti.update(dt);
      if (confetti.done) confetti = null;
    }

    // chase camera: eases harder when the marble is fast, leans with the tilt
    const followY = run.status === "fell" ? camLook.y : b.p.y;
    const desired = tp.set(b.p.x + b.v.x * 0.15, followY + 4.4 - tilt.z * 0.6, b.p.z + 6.8 + Math.max(-1.5, Math.min(1.5, b.v.z * 0.15)));
    const k = 1 - Math.exp(-dt * (2.5 + speed * 0.35));
    camPos.lerp(desired, k);
    camLook.lerp(ts.set(b.p.x + b.v.x * 0.25, followY, b.p.z - 2 + b.v.z * 0.2), Math.min(1, k * 1.6));
    camera.position.copy(camPos);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 1.5);
    }
    camera.up.set(Math.sin(-tilt.x * 0.07), 1, 0).normalize();
    camera.lookAt(camLook);
    // the shadow-casting sun follows the marble so its shadow map stays small and sharp
    sun.position.set(b.p.x + 5, b.p.y + 14, b.p.z + 6);
    sun.target.position.set(b.p.x, b.p.y, b.p.z);
    renderer.render(scene, camera);
  });

  // Dev-only hook for the headless browser checks: move the marble somewhere (e.g. off an edge or onto the goal).
  if (import.meta.env.DEV) {
    (window as unknown as { __marble?: unknown }).__marble = {
      teleport: (x: number, y: number, z: number) => {
        started = true;
        run.ball.p = { x, y, z };
        run.ball.v = { x: 0, y: 0, z: 0 };
      },
      state: () => ({ level: li, t: run.t, p: run.ball.p, status: run.status, phase, cam: camera.position.toArray(), look: camLook.toArray(), fov: camera.fov, aspect: camera.aspect, hs: ballHolder.scale.toArray(), q: ball.quaternion.toArray(), w: run.ball.w }),
    };
    shell.addCleanup(() => delete (window as unknown as { __marble?: unknown }).__marble);
  }

  // ------------------------------------------------------------- start
  buildLevel();
  placeCamera();
  const q = Number(new URLSearchParams(window.location.search).get("level"));
  if (Number.isInteger(q) && q >= 1 && q <= LEVELS.length) begin(q - 1);
  else showSelect();

  return () => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener("keydown", onKey);
    confetti?.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
