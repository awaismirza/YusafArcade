import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { startShell } from "../kit/shell";
import { addLights, disposeScene, gradientTexture, labelSprite, mat } from "../kit/three";
import { addExitButton, el, hud, showPicker, toast } from "../kit/ui";
import { LEVELS, WORLDS, worldOf } from "./levels";
import { DT, MIN_POW, STAR_R, burn, createSim, goalPos, launch, rocksOf, starsFor, step, type Body, type Level, type Sim } from "./physics";
import "./style.css";

const SAVE_KEY = "yusaf-orbit-sling";
const D2R = Math.PI / 180;
const TRAIL_MAX = 1400;
const PREVIEW_MAX = 240;
const FOV = 42;
const TILT = 0.16;

type Phase = "select" | "aim" | "fly" | "over";

/** Stars per level from storage. `ok` is false when storage is unavailable (then every level is open). */
function loadProgress(): { stars: number[]; ok: boolean } {
  const empty = LEVELS.map(() => 0);
  try {
    const probe = `${SAVE_KEY}-probe`;
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    const raw: unknown = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "[]");
    const arr = Array.isArray(raw) ? raw : [];
    return { stars: empty.map((_, i) => Math.max(0, Math.min(3, Number(arr[i]) || 0))), ok: true };
  } catch {
    return { stars: empty, ok: false };
  }
}
function saveProgress(stars: number[]): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(stars));
  } catch {
    /* storage unavailable: progress lives for this session only */
  }
}

function radialTexture(stops: [number, string][], size = 128): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Banded "gas giant" texture so planets read as round, spinning worlds. */
function planetTexture(color: number, seed: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d")!;
  const base = new THREE.Color(color);
  let s = seed * 9301 + 49297;
  const rnd = (): number => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let y = 0; y < 64; y += 2) {
    const k = 0.72 + rnd() * 0.5 + Math.sin(y * 0.35 + seed) * 0.08;
    const col = base.clone().multiplyScalar(k);
    g.fillStyle = `#${col.getHexString()}`;
    g.fillRect(0, y, 128, 2);
  }
  for (let i = 0; i < 10; i++) {
    g.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.08})`;
    g.beginPath();
    g.ellipse(rnd() * 128, rnd() * 64, 4 + rnd() * 10, 1.5 + rnd() * 2.5, 0, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Fixed pool of additive glowing particles (burn exhaust, crashes, pickups, arrival). One draw call. */
class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private base: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private span: Float32Array;
  private next = 0;
  constructor(private n: number, tex: THREE.Texture) {
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.col = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 2);
    this.life = new Float32Array(n);
    this.span = new Float32Array(n).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.32, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  emit(x: number, y: number, count: number, color: number, speed: number, life = 0.7, dirX = 0, dirY = 0, spread = Math.PI * 2): void {
    const c = new THREE.Color(color);
    const a0 = Math.atan2(dirY, dirX);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const a = dirX || dirY ? a0 + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.7);
      this.pos.set([x, y, 0.1], i * 3);
      this.vel.set([Math.cos(a) * sp, Math.sin(a) * sp], i * 2);
      this.base.set([c.r, c.g, c.b], i * 3);
      this.life[i] = this.span[i] = life * (0.6 + Math.random() * 0.4);
    }
  }
  update(dt: number): void {
    const damp = Math.exp(-2.2 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.span[i]);
      this.pos[i * 3] += this.vel[i * 2] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 2 + 1] * dt;
      this.vel[i * 2] *= damp;
      this.vel[i * 2 + 1] *= damp;
      for (let c = 0; c < 3; c++) this.col[i * 3 + c] = this.base[i * 3 + c] * k;
      if (this.life[i] <= 0) this.pos[i * 3] = -9999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

function lineCircle(r: number, color: number, opacity: number, segs = 96): THREE.LineLoop {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segs; i++) pts.push(new THREE.Vector3(Math.cos((i / segs) * Math.PI * 2) * r, Math.sin((i / segs) * Math.PI * 2) * r, 0));
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}

function starShape(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

const starsHtml = (n: number, of = 3): string => `<span class="os-st">${"★".repeat(n)}<i>${"★".repeat(of - n)}</i></span>`;

export function start(onExit: () => void): () => void {
  const shell = startShell("#03040d");
  const { root, renderer } = shell;
  root.classList.add("orbit-sling");
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = gradientTexture("#0b1238", "#010208");
  const sun = addLights(scene, { hemiSky: 0x9fb4ff, hemiGround: 0x150a2a, sun: 0xfff1dc });
  sun.castShadow = false;
  sun.position.set(-14, 16, 22);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);

  // Shared textures (kept for the whole session, freed on exit).
  const dotTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,.85)"], [1, "rgba(255,255,255,0)"]], 32);
  const glowTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,.55)"], [0.45, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]]);
  const shared = new Set<THREE.Texture>([dotTex, glowTex]);
  const glow = (color: number, size: number, opacity = 1): THREE.Sprite => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(size, size, 1);
    return s;
  };

  // ---------------------------------------------------------------- backdrop: instanced star field and nebulae
  {
    const n = 1600;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const tints = [0xffffff, 0xcfe0ff, 0xffe6c4, 0xb4c8ff];
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 260, (Math.random() - 0.5) * 160, -30 - Math.random() * 40], i * 3);
      const c = new THREE.Color(tints[i % tints.length]).multiplyScalar(0.35 + Math.random() * 0.65);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.55, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  const nebulae: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const s = glow(0x4338ca, 70 + i * 20, 0.22);
    s.position.set(-40 + i * 40, (i - 1) * 18, -45);
    scene.add(s);
    nebulae.push(s);
  }

  // ---------------------------------------------------------------- persistent actors
  const fx = new Particles(700, dotTex);
  scene.add(fx.points);

  const probe = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 14), mat(0xf8fafc, { emissive: 0x38bdf8, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.3 }));
    body.rotation.z = -Math.PI / 2;
    probe.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.05), mat(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.5 }));
    wing.position.x = -0.12;
    probe.add(wing);
    probe.add(glow(0x7dd3fc, 1.6, 0.9));
  }
  const flame = glow(0xff9a3c, 1.4, 0);
  flame.position.x = -0.5;
  probe.add(flame);
  probe.position.z = 0.2;
  scene.add(probe);

  // Fading trail of the current flight and a dim ghost of the last one.
  const trailPos = new Float32Array(TRAIL_MAX * 3), trailCol = new Float32Array(TRAIL_MAX * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 3));
  trailGeo.setDrawRange(0, 0);
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false;
  scene.add(trail);
  let trailN = 0;
  const ghostGeo = new THREE.BufferGeometry();
  ghostGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_MAX * 3), 3));
  ghostGeo.setDrawRange(0, 0);
  const ghost = new THREE.Line(ghostGeo, new THREE.LineDashedMaterial({ color: 0xa5b4fc, dashSize: 0.35, gapSize: 0.25, transparent: true, opacity: 0.45, depthWrite: false }));
  ghost.frustumCulled = false;
  scene.add(ghost);

  // Dotted prediction (only the first part of the path).
  const prevPos = new Float32Array(PREVIEW_MAX * 3), prevCol = new Float32Array(PREVIEW_MAX * 3);
  const prevGeo = new THREE.BufferGeometry();
  prevGeo.setAttribute("position", new THREE.BufferAttribute(prevPos, 3));
  prevGeo.setAttribute("color", new THREE.BufferAttribute(prevCol, 3));
  const preview = new THREE.Points(prevGeo, new THREE.PointsMaterial({ size: 0.26, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  preview.frustumCulled = false;
  scene.add(preview);

  // Aim arrow: shaft + head, coloured by power.
  const arrow = new THREE.Group();
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.9 });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(1, 0.07, 0.02), arrowMat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 12), arrowMat);
  head.rotation.z = -Math.PI / 2;
  arrow.add(shaft, head);
  arrow.position.z = 0.15;
  scene.add(arrow);

  // ---------------------------------------------------------------- level visuals
  let levelGroup = new THREE.Group();
  scene.add(levelGroup);
  let bodyObjs: THREE.Group[] = [];
  let spinners: { obj: THREE.Object3D; speed: number }[] = [];
  let pulses: { obj: THREE.Mesh; phase: number }[] = [];
  let beltObjs: { group: THREE.Group; spin: number }[] = [];
  let gateObjs: { ring: THREE.Mesh; label: THREE.Sprite }[] = [];
  let starObjs: THREE.Group[] = [];
  let goalObj = new THREE.Group();
  let goalRing: THREE.Mesh | null = null;

  const disposeLevel = (g: THREE.Object3D): void => {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mt of mats) {
        for (const v of Object.values(mt)) if (v instanceof THREE.Texture && !shared.has(v)) v.dispose();
        mt.dispose();
      }
    });
  };

  function bodyVisual(b: Body, i: number): THREE.Group {
    const g = new THREE.Group();
    if (b.kind === "hole") {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(b.r, 32, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })));
      const diskTex = radialTexture([[0, "rgba(0,0,0,0)"], [0.36, "rgba(0,0,0,0)"], [0.4, "rgba(255,240,200,1)"], [0.55, "rgba(255,150,60,.8)"], [0.8, "rgba(170,60,255,.25)"], [1, "rgba(0,0,0,0)"]], 256);
      const disk = new THREE.Mesh(new THREE.PlaneGeometry(b.r * 9, b.r * 9), new THREE.MeshBasicMaterial({ map: diskTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      disk.rotation.x = -1.05;
      disk.rotation.y = 0.35;
      g.add(disk);
      const lens = lineCircle(b.r * 1.35, 0xffe7b0, 0.75, 64);
      g.add(lens);
      g.add(glow(0x7c3aed, b.r * 10, 0.5));
    } else if (b.kind === "white") {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(b.r, 32, 16), new THREE.MeshBasicMaterial({ color: 0xf0f9ff })));
      g.add(glow(0xbae6fd, b.r * 6, 0.9));
      for (let k = 0; k < 3; k++) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
        g.add(ring);
        pulses.push({ obj: ring, phase: k / 3 });
      }
    } else if (b.kind === "star") {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(b.r, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(b.color).lerp(new THREE.Color(0xffffff), 0.45) })));
      g.add(glow(b.color, b.r * 7, 1));
      g.add(glow(0xffffff, b.r * 3, 0.8));
    } else {
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(b.r, 40, 20), mat(0xffffff, { map: planetTexture(b.color, i + 3), roughness: 0.85, emissive: b.color, emissiveIntensity: 0.12 }));
      sphere.rotation.x = 0.35;
      spinners.push({ obj: sphere, speed: b.kind === "moon" ? 0.25 : 0.12 });
      g.add(sphere);
      g.add(glow(b.color, b.r * 3.4, 0.35));
      if (b.atmo) {
        const haze = new THREE.Mesh(new THREE.CircleGeometry(b.atmo, 64), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "rgba(255,255,255,.0)"], [b.r / b.atmo * 0.9, "rgba(255,210,170,.55)"], [1, "rgba(255,190,140,0)"]]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        haze.position.z = -0.05;
        g.add(haze);
        g.add(lineCircle(b.atmo, 0xfed7aa, 0.35));
      }
    }
    // Gravity-well rings where the pull is strong, medium and weak.
    if (b.mu > 0) {
      [3, 1.2, 0.5].forEach((a, k) => {
        const r = Math.sqrt(b.mu / a);
        if (r > b.r * 1.25 && r < 14) {
          const ring = lineCircle(r, b.kind === "hole" ? 0xc4b5fd : b.color, [0.26, 0.15, 0.08][k]);
          ring.position.z = -0.1;
          g.add(ring);
        }
      });
    }
    return g;
  }

  function buildLevel(L: Level): void {
    scene.remove(levelGroup);
    disposeLevel(levelGroup);
    levelGroup = new THREE.Group();
    scene.add(levelGroup);
    bodyObjs = [];
    spinners = [];
    pulses = [];
    beltObjs = [];
    gateObjs = [];
    starObjs = [];
    goalRing = null;
    const s0 = createSim(L);
    const tint = new THREE.Color(WORLDS[worldOf(level)].color);
    nebulae.forEach((n, i) => (n.material as THREE.SpriteMaterial).color.copy(tint).offsetHSL(i * 0.06, 0, 0.05));

    // Faint field border.
    const { w, h } = L.field;
    const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w / 2, -h / 2, -0.2), new THREE.Vector3(w / 2, -h / 2, -0.2), new THREE.Vector3(w / 2, h / 2, -0.2), new THREE.Vector3(-w / 2, h / 2, -0.2)]),
      new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35 }));
    levelGroup.add(border);

    L.bodies.forEach((b, i) => {
      const g = bodyVisual(b, i);
      g.position.set(s0.pos[i * 2], s0.pos[i * 2 + 1], 0);
      levelGroup.add(g);
      bodyObjs.push(g);
      if (b.rail) {
        const rail = lineCircle(b.rail.r, 0x94a3b8, 0.22, 128);
        if (b.rail.around !== undefined) rail.position.set(s0.pos[b.rail.around * 2], s0.pos[b.rail.around * 2 + 1], -0.15);
        else rail.position.set(b.rail.cx ?? 0, b.rail.cy ?? 0, -0.15);
        levelGroup.add(rail);
      }
    });

    for (const belt of L.belts) {
      const rocks = rocksOf(belt);
      const geo = new THREE.IcosahedronGeometry(1, 0);
      const inst = new THREE.InstancedMesh(geo, mat(0x9ca3af, { roughness: 0.95, flatShading: true }), rocks.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
      const c = new THREE.Color();
      rocks.forEach((r, k) => {
        e.set(k * 1.7, k * 0.9, k * 2.3);
        q.setFromEuler(e);
        sc.set(r.s, r.s * 0.8, r.s * 0.9);
        p.set(Math.cos(r.a) * r.rr, Math.sin(r.a) * r.rr, 0);
        inst.setMatrixAt(k, m.compose(p, q, sc));
        inst.setColorAt(k, c.setHSL(0.07 + (k % 5) * 0.015, 0.18, 0.42 + (k % 3) * 0.08));
      });
      const g = new THREE.Group();
      g.position.set(belt.cx, belt.cy, 0);
      g.add(inst);
      levelGroup.add(g);
      beltObjs.push({ group: g, spin: belt.spin * D2R });
    }

    L.gates.forEach((gt, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(gt.r, 0.08, 8, 48), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9 }));
      ring.position.set(gt.x, gt.y, 0);
      const label = labelSprite(String(i + 1), "#0b1120", "rgba(103,232,249,0.95)");
      label.scale.set(3.2, 0.8, 1);
      label.position.set(gt.x, gt.y + gt.r + 0.6, 0.3);
      levelGroup.add(ring, label);
      gateObjs.push({ ring, label });
    });

    const starGeo = new THREE.ExtrudeGeometry(starShape(0.5, 0.22), { depth: 0.14, bevelEnabled: false });
    starGeo.center();
    L.stars.forEach((p) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(starGeo, mat(0xfacc15, { emissive: 0xf59e0b, emissiveIntensity: 0.7, metalness: 0.3 }));
      g.add(m, glow(0xfde68a, STAR_R * 3, 0.7));
      g.position.set(p.x, p.y, 0.1);
      levelGroup.add(g);
      starObjs.push(g);
      spinners.push({ obj: m, speed: 1.8 });
    });

    goalObj = new THREE.Group();
    const G = L.goal;
    if (G.type === "reach") {
      const zone = new THREE.Mesh(new THREE.CircleGeometry(G.r, 48), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.14, depthWrite: false }));
      goalRing = new THREE.Mesh(new THREE.TorusGeometry(G.r, 0.07, 8, 64), new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.95 }));
      const station = new THREE.Group();
      station.add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 12), mat(0xe2e8f0, { metalness: 0.5, roughness: 0.3 })));
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.04), mat(0x1d4ed8, { emissive: 0x1e3a8a, emissiveIntensity: 0.6, metalness: 0.6 }));
      station.add(panel);
      const hab = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 8, 24), mat(0xcbd5e1, { metalness: 0.5 }));
      hab.rotation.x = Math.PI / 2;
      station.add(hab);
      station.rotation.x = 0.6;
      spinners.push({ obj: station, speed: 0.5 });
      goalObj.add(zone, goalRing, station, glow(0x4ade80, G.r * 2.6, 0.35));
      if (G.rail) {
        const rail = lineCircle(G.rail.r, 0x4ade80, 0.2, 128);
        rail.position.set(G.rail.around !== undefined ? s0.pos[G.rail.around * 2] : G.rail.cx ?? 0, G.rail.around !== undefined ? s0.pos[G.rail.around * 2 + 1] : G.rail.cy ?? 0, -0.15);
        levelGroup.add(rail);
      }
    } else {
      const band = new THREE.Mesh(new THREE.RingGeometry(G.rIn, G.rOut, 96), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide }));
      band.position.z = -0.12;
      goalRing = band;
      goalObj.add(band, lineCircle(G.rIn, 0x4ade80, 0.7), lineCircle(G.rOut, 0x4ade80, 0.7));
    }
    const gp = goalPos(L, s0.pos, 0);
    goalObj.position.set(gp.x, gp.y, 0);
    levelGroup.add(goalObj);
  }

  /** Moves every body, belt and the goal to where they are in `s`. */
  function pose(s: Sim): void {
    bodyObjs.forEach((g, i) => g.position.set(s.pos[i * 2], s.pos[i * 2 + 1], 0));
    beltObjs.forEach((b) => (b.group.rotation.z = b.spin * s.t));
    const gp = goalPos(L(), s.pos, s.t);
    goalObj.position.set(gp.x, gp.y, 0);
    gateObjs.forEach((g, i) => {
      const done = i < s.gate, next = i === s.gate;
      const m = g.ring.material as THREE.MeshBasicMaterial;
      m.color.setHex(done ? 0x22c55e : next ? 0x67e8f9 : 0x64748b);
      m.opacity = done ? 0.55 : next ? 0.95 : 0.5;
    });
    starObjs.forEach((o, i) => (o.visible = !s.got[i]));
  }

  // ---------------------------------------------------------------- game state
  const progress = loadProgress();
  const params = new URLSearchParams(window.location.search);
  let level = 0;
  const L = (): Level => LEVELS[level];
  let phase: Phase = "select";
  let aimAngle = 0, aimPower = 0.6;
  let sim: Sim = createSim(LEVELS[0]);
  let launchesUsed = 0;
  let warp = 1;
  let acc = 0;
  let overTimer = -1;
  let burnGlow = 0;
  let previewDirty = true;
  let disposed = false;
  let cardEl: HTMLElement | null = null;
  const unlocked = (i: number): boolean => !progress.ok || i === 0 || progress.stars[i - 1] > 0 || progress.stars[i] > 0;

  // ---------------------------------------------------------------- HUD and controls
  const top = el("div", "os-top", "", root);
  const exitBtn = addExitButton(root, onExit);
  top.appendChild(exitBtn);
  const levelsBtn = el("button", "os-btn", "☰ Levels", top);
  const retryBtn = el("button", "os-btn", "↻ Retry", top);
  const chips = hud(root, { top: "max(10px,env(safe-area-inset-top))", right: "max(10px,env(safe-area-inset-right))" });
  chips.el.classList.add("os-chips");
  const banner = el("div", "os-banner", "", root);
  const aimPad = el("div", "os-aimpad", "", root);
  const readout = el("div", "os-readout", "", aimPad);
  const padRow = el("div", "os-row", "", aimPad);
  const mkBtn = (parent: HTMLElement, html: string, cls: string, label: string, fn: () => void): HTMLButtonElement => {
    const b = el("button", `os-btn ${cls}`, html, parent);
    b.setAttribute("aria-label", label);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      gameAudio.unlock();
      fn();
    });
    return b;
  };
  const nudge = (da: number, dp: number): void => {
    if (phase !== "aim") return;
    aimAngle = (((aimAngle + da) % 360) + 360) % 360;
    aimPower = Math.max(MIN_POW, Math.min(1, Math.round((aimPower + dp) * 1000) / 1000));
    previewDirty = true;
    refreshHud();
  };
  mkBtn(padRow, "⟲", "os-sq", "Turn aim left", () => nudge(0.25, 0));
  mkBtn(padRow, "⟳", "os-sq", "Turn aim right", () => nudge(-0.25, 0));
  mkBtn(padRow, "−", "os-sq", "Less power", () => nudge(0, -0.01));
  mkBtn(padRow, "+", "os-sq", "More power", () => nudge(0, 0.01));
  const actions = el("div", "os-actions", "", root);
  const warpBtn = mkBtn(actions, "⏩ 1×", "os-warp", "Time warp", () => {
    warp = warp === 1 ? 2 : warp === 2 ? 4 : 1;
    warpBtn.innerHTML = `⏩ ${warp}×`;
  });
  const brakeBtn = mkBtn(actions, "▼ Brake", "os-brake", "Brake: burn against your path", () => fire(-1));
  const boostBtn = mkBtn(actions, "▲ Boost", "os-boost", "Boost: burn along your path", () => fire(1));
  const launchBtn = mkBtn(actions, "🚀 Launch", "os-launch", "Launch the probe", () => doLaunch());

  levelsBtn.addEventListener("click", () => openSelect());
  retryBtn.addEventListener("click", () => retryLevel());

  function refreshHud(): void {
    const Lv = L();
    const w = worldOf(level);
    chips.set("lvl", `${w + 1}-${level - WORLDS.slice(0, w).reduce((a, x) => a + x.levels.length, 0) + 1} · ${Lv.name}`);
    chips.set("launch", Lv.launches ? `🚀 ${Math.max(0, Lv.launches - launchesUsed)} left` : `🚀 ${launchesUsed} used`);
    if (Lv.burns) chips.set("fuel", `⛽ ${"●".repeat(sim.burnsLeft)}<i>${"●".repeat(Lv.burns - sim.burnsLeft)}</i>`);
    else chips.set("fuel", "");
    chips.set("stars", `★ ${sim.got.filter(Boolean).length}/${Lv.stars.length}`);
    const G = Lv.goal;
    const gates = Lv.gates.length ? `Rings ${sim.gate}/${Lv.gates.length} · ` : "";
    chips.set("goal", G.type === "orbit" ? `${gates}Orbit ${sim.hold.toFixed(1)}/${G.hold}s` : `${gates}Reach the station`);
    for (const c of Array.from(chips.el.children) as HTMLElement[]) c.style.display = c.innerHTML ? "" : "none";
    const flying = phase === "fly";
    aimPad.style.display = phase === "aim" ? "" : "none";
    launchBtn.style.display = phase === "aim" ? "" : "none";
    const canBurn = flying && Lv.burns > 0;
    boostBtn.style.display = brakeBtn.style.display = canBurn ? "" : "none";
    boostBtn.disabled = brakeBtn.disabled = sim.burnsLeft <= 0;
    warpBtn.style.display = flying ? "" : "none";
    readout.innerHTML = `Angle <b>${aimAngle.toFixed(2)}°</b> · Power <b>${Math.round(aimPower * 100)}%</b>`;
    top.style.display = chips.el.style.display = phase === "select" ? "none" : "";
  }

  // ---------------------------------------------------------------- flow
  function resetSim(): void {
    sim = createSim(L());
    trailN = 0;
    trailGeo.setDrawRange(0, 0);
    acc = 0;
    burnGlow = 0;
    pose(sim);
    previewDirty = true;
  }

  function closeCard(): void {
    cardEl?.remove();
    cardEl = null;
  }

  function enterLevel(i: number): void {
    closeCard();
    level = i;
    launchesUsed = 0;
    warp = 1;
    warpBtn.innerHTML = "⏩ 1×";
    ghostGeo.setDrawRange(0, 0);
    buildLevel(L());
    // A sensible first aim: straight at the goal, medium power.
    const s0 = createSim(L());
    const gp = goalPos(L(), s0.pos, 0);
    aimAngle = Math.round(((Math.atan2(gp.y - L().probe.y, gp.x - L().probe.x) / D2R + 360) % 360) * 4) / 4;
    aimPower = 0.6;
    phase = "aim";
    resetSim();
    snapCamera = true;
    banner.innerHTML = `<b>${L().name}</b>${L().tip}`;
    banner.classList.remove("hide");
    bannerTime = 7;
    refreshHud();
  }

  function retryLevel(): void {
    if (phase === "select") return;
    closeCard();
    if (phase === "fly" && trailN > 2) keepGhost();
    launchesUsed = 0;
    phase = "aim";
    resetSim();
    refreshHud();
  }

  function keepGhost(): void {
    const a = ghostGeo.attributes.position as THREE.BufferAttribute;
    (a.array as Float32Array).set(trailPos.subarray(0, trailN * 3));
    a.needsUpdate = true;
    ghostGeo.setDrawRange(0, trailN);
    ghost.computeLineDistances();
  }

  function doLaunch(): void {
    if (phase !== "aim") return;
    const Lv = L();
    if (Lv.launches && launchesUsed >= Lv.launches) return;
    closeBanner();
    launchesUsed++;
    resetSim();
    launch(sim, aimAngle, aimPower);
    phase = "fly";
    addTrail();
    fx.emit(sim.x, sim.y, 26, 0x7dd3fc, 5, 0.6, -sim.vx, -sim.vy, 1.2);
    gameAudio.jump();
    refreshHud();
  }

  function fire(dir: 1 | -1): void {
    if (phase !== "fly") return;
    if (!burn(sim, dir)) return;
    burnGlow = 0.45;
    const sp = Math.hypot(sim.vx, sim.vy) || 1;
    fx.emit(sim.x, sim.y, 30, dir > 0 ? 0xff9a3c : 0x60a5fa, 6, 0.6, -dir * sim.vx / sp, -dir * sim.vy / sp, 0.9);
    gameAudio.shoot();
    refreshHud();
  }

  function addTrail(): void {
    if (trailN >= TRAIL_MAX) {
      trailPos.copyWithin(0, 3);
      trailN--;
    }
    trailPos.set([sim.x, sim.y, 0.05], trailN * 3);
    trailN++;
  }

  function onStepEvents(prev: { got: number; gate: number }): void {
    const got = sim.got.filter(Boolean).length;
    if (got > prev.got) {
      const i = sim.got.findIndex((g, k) => g && !starObjs[k].userData.taken);
      if (i >= 0) starObjs[i].userData.taken = true;
      fx.emit(sim.x, sim.y, 34, 0xfde047, 5, 0.8);
      gameAudio.coin();
    }
    if (sim.gate > prev.gate) {
      const g = L().gates[sim.gate - 1];
      fx.emit(g.x, g.y, 30, 0x67e8f9, 4, 0.7);
      gameAudio.playNote(660 + sim.gate * 110);
    }
    if (got > prev.got || sim.gate > prev.gate) refreshHud();
  }

  function endFlight(): void {
    keepGhost();
    const Lv = L();
    if (sim.status === "won") {
      phase = "over";
      overTimer = 1.1;
      fx.emit(sim.x, sim.y, 90, 0x4ade80, 7, 1.2);
      fx.emit(sim.x, sim.y, 50, 0xfde047, 4, 1.4);
      gameAudio.coin();
      [523, 659, 784, 1047].forEach((f, k) => window.setTimeout(() => !disposed && gameAudio.playNote(f), 140 * k + 120));
      const stars = starsFor(Lv, sim, launchesUsed);
      if (stars > progress.stars[level]) {
        progress.stars[level] = stars;
        saveProgress(progress.stars);
      }
      pendingStars = stars;
    } else {
      phase = "over";
      overTimer = 1.4;
      if (sim.status === "crash") {
        const col = sim.hit === "hole" ? 0xa78bfa : sim.hit === "white" ? 0xe0f2fe : 0xfb923c;
        fx.emit(sim.x, sim.y, 80, col, 6, 1);
        fx.emit(sim.x, sim.y, 30, 0xffffff, 3, 0.5);
        gameAudio.hit();
        toast(root, sim.hit === "hole" ? "Swallowed!" : sim.hit === "rock" ? "Hit a rock!" : "Crashed!", 900, "#fca5a5");
      } else {
        gameAudio.slash();
        toast(root, sim.status === "escaped" ? "Lost in space!" : "Out of time!", 900, "#c4b5fd");
      }
    }
    refreshHud();
  }
  let pendingStars = 0;

  function afterOver(): void {
    const Lv = L();
    if (sim.status === "won") return showWin(pendingStars);
    if (Lv.launches && launchesUsed >= Lv.launches) {
      cardEl = null;
      void showPicker(root, {
        title: "Out of launches",
        subtitle: `${Lv.name} allows ${Lv.launches} launches. Your dashed ghost path shows the last try.`,
        options: [
          { label: "↻ Try again", color: "#2563eb", value: "retry" },
          { label: "☰ Levels", color: "#475569", value: "levels" },
        ],
      }).then((v) => {
        if (disposed) return;
        if (v === "retry") retryLevel();
        else openSelect();
      });
      return;
    }
    phase = "aim";
    resetSim();
    refreshHud();
  }

  function showWin(stars: number): void {
    const Lv = L();
    const allStars = sim.got.every(Boolean);
    const fuelUsed = Lv.burns - sim.burnsLeft;
    const par = launchesUsed <= Lv.par.launches && fuelUsed <= Lv.par.fuel;
    const parText = `Par: ${Lv.par.launches} launch${Lv.par.launches > 1 ? "es" : ""}${Lv.burns ? `, ${Lv.par.fuel} burn${Lv.par.fuel === 1 ? "" : "s"}` : ""} (you: ${launchesUsed}${Lv.burns ? `, ${fuelUsed}` : ""})`;
    const scrim = el("div", "ar-scrim", "", root);
    cardEl = scrim;
    const card = el("div", "ar-card os-card", "", scrim);
    card.dataset.scroll = "1";
    el("h2", "", Lv.goal.type === "orbit" ? "In orbit!" : "Docked!", card);
    el("div", "os-bigstars", starsHtml(stars), card);
    el("ul", "os-checks", [
      `<li class="ok">${Lv.goal.type === "orbit" ? "Held the orbit" : "Reached the station"}</li>`,
      `<li class="${allStars ? "ok" : "no"}">Data stars ${sim.got.filter(Boolean).length}/${Lv.stars.length}</li>`,
      `<li class="${par ? "ok" : "no"}">${parText}</li>`,
    ].join(""), card);
    const grid = el("div", "ar-grid", "", card);
    const add = (html: string, color: string, fn: () => void): void => {
      const b = el("button", "ar-btn", html, grid);
      b.style.background = color;
      b.addEventListener("click", () => {
        gameAudio.unlock();
        fn();
      });
    };
    if (level < LEVELS.length - 1) add("Next ▶", "#16a34a", () => enterLevel(level + 1));
    add("↻ Retry", "#2563eb", () => retryLevel());
    add("☰ Levels", "#475569", () => openSelect());
  }

  function openSelect(): void {
    closeCard();
    phase = "select";
    refreshHud();
    const scrim = el("div", "ar-scrim", "", root);
    cardEl = scrim;
    const card = el("div", "ar-card os-select", "", scrim);
    card.dataset.scroll = "1";
    const total = progress.stars.reduce((a, b) => a + b, 0);
    el("h2", "", "Orbit Slingshot", card);
    el("p", "", `Aim, launch and let gravity bend your path to the green goal. ★ ${total}/${LEVELS.length * 3}${progress.ok ? "" : "\nProgress can't be saved on this device, so every level is open."}`, card);
    let idx = 0;
    WORLDS.forEach((w, wi) => {
      const row = el("div", "os-world", "", card);
      el("div", "os-wname", `<b style="color:${wi === 3 ? "#a5b4fc" : w.color}">${wi + 1}. ${w.name}</b><small>${w.blurb}</small>`, row);
      const tiles = el("div", "os-tiles", "", row);
      w.levels.forEach((lv) => {
        const i = idx++;
        const open = unlocked(i);
        const b = el("button", `os-tile${open ? "" : " locked"}`, open
          ? `<span class="n">${wi + 1}-${w.levels.indexOf(lv) + 1}</span><span class="t">${lv.name}</span>${starsHtml(progress.stars[i])}`
          : `<span class="n">🔒</span><span class="t">${lv.name}</span>`, tiles);
        b.style.setProperty("--wc", w.color);
        b.disabled = !open;
        b.setAttribute("aria-label", `${lv.name}${open ? `, ${progress.stars[i]} stars` : ", locked"}`);
        b.addEventListener("click", () => {
          gameAudio.unlock();
          enterLevel(i);
        });
      });
    });
    const foot = el("div", "ar-grid", "", card);
    const back = el("button", "ar-btn", "‹ Arcade", foot);
    back.style.background = "#475569";
    back.addEventListener("click", onExit);
    if (shell.desktop) el("p", "os-keys", "Keys: ← → aim (Shift = faster) · ↑ ↓ power · Space launch / boost · B brake · W warp · R retry", card);
  }

  let bannerTime = 0;
  function closeBanner(): void {
    bannerTime = 0;
    banner.classList.add("hide");
  }

  // ---------------------------------------------------------------- input: slingshot drag on the canvas
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  let dragId = -1;
  const worldAt = (cx: number, cy: number): THREE.Vector3 | null => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(plane, hit);
  };
  const aimFrom = (e: PointerEvent): void => {
    const p = worldAt(e.clientX, e.clientY);
    if (!p) return;
    const dx = L().probe.x - p.x, dy = L().probe.y - p.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.4) return;
    aimAngle = Math.round(((Math.atan2(dy, dx) / D2R + 360) % 360) * 4) / 4 % 360;
    // Pull length for full power is a fixed share of the screen, whatever the zoom.
    const { h } = shell.size();
    const unitsPerPx = (2 * camera.position.z * Math.tan((FOV / 2) * D2R)) / h;
    const full = Math.min(shell.size().w, h) * 0.32 * unitsPerPx;
    aimPower = Math.max(MIN_POW, Math.min(1, Math.round((MIN_POW + (1 - MIN_POW) * Math.min(1, len / full)) * 100) / 100));
    previewDirty = true;
    refreshHud();
  };
  const onDown = (e: PointerEvent): void => {
    gameAudio.unlock();
    if (phase !== "aim" || dragId !== -1) return;
    dragId = e.pointerId;
    renderer.domElement.setPointerCapture?.(e.pointerId);
    closeBanner();
    aimFrom(e);
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerId === dragId && phase === "aim") aimFrom(e);
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId === dragId) dragId = -1;
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointercancel", onUp);

  const onKey = (e: KeyboardEvent): void => {
    gameAudio.unlock();
    if (e.target instanceof HTMLButtonElement && (e.code === "Space" || e.code === "Enter")) return;
    const fine = e.shiftKey ? 4 : 1;
    if (phase === "aim") {
      if (e.code === "ArrowLeft") nudge(0.25 * fine, 0);
      else if (e.code === "ArrowRight") nudge(-0.25 * fine, 0);
      else if (e.code === "ArrowUp") nudge(0, 0.01 * fine);
      else if (e.code === "ArrowDown") nudge(0, -0.01 * fine);
      else if ((e.code === "Space" || e.code === "Enter") && !e.repeat) doLaunch();
      else if (e.code === "KeyR" && !e.repeat) retryLevel();
      else return;
      e.preventDefault();
      refreshHud();
    } else if (phase === "fly") {
      if (e.repeat) return;
      if (e.code === "Space" || e.code === "ArrowUp") fire(1);
      else if (e.code === "KeyB" || e.code === "ArrowDown") fire(-1);
      else if (e.code === "KeyW") warpBtn.click();
      else if (e.code === "KeyR") retryLevel();
      else return;
      e.preventDefault();
    } else if (e.code === "KeyR" && !e.repeat && phase === "over" && cardEl) retryLevel();
  };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- camera
  const camTarget = new THREE.Vector3();
  const camNow = new THREE.Vector3(0, 0, 40);
  let snapCamera = true;
  function frameBox(minX: number, maxX: number, minY: number, maxY: number): void {
    const { w, h } = shell.size();
    const aspect = w / h;
    const t = Math.tan((FOV / 2) * D2R);
    const usable = Math.max(0.55, (h - 150) / h);
    const halfH = ((maxY - minY) / 2) * 1.06 / usable;
    const halfW = ((maxX - minX) / 2) * 1.06 / Math.max(0.7, (w - 24) / w);
    const D = Math.max(halfH / t, halfW / (t * aspect), 12);
    camTarget.set((minX + maxX) / 2, (minY + maxY) / 2, D);
  }
  function updateCamera(dt: number): void {
    const { w, h } = L().field;
    let minX = -w / 2, maxX = w / 2, minY = -h / 2, maxY = h / 2;
    if (phase === "fly" || phase === "over") {
      minX = Math.min(minX, sim.x - 3);
      maxX = Math.max(maxX, sim.x + 3);
      minY = Math.min(minY, sim.y - 3);
      maxY = Math.max(maxY, sim.y + 3);
    }
    frameBox(minX, maxX, minY, maxY);
    if (snapCamera) {
      camNow.copy(camTarget);
      snapCamera = false;
    } else {
      const k = 1 - Math.exp(-2.4 * dt);
      camNow.lerp(camTarget, k);
    }
    camera.position.set(camNow.x, camNow.y - camNow.z * TILT, camNow.z);
    camera.lookAt(camNow.x, camNow.y, 0);
  }
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    snapCamera = true;
  });

  // ---------------------------------------------------------------- per frame
  function updatePreview(): void {
    if (phase !== "aim") {
      prevGeo.setDrawRange(0, 0);
      return;
    }
    if (!previewDirty) return;
    previewDirty = false;
    const s = createSim(L());
    launch(s, aimAngle, aimPower);
    const steps = Math.round(L().preview / DT);
    let n = 0;
    for (let i = 0; i < steps && s.status === "flying"; i++) {
      step(s);
      if (i % 5 === 4 && n < PREVIEW_MAX) {
        prevPos.set([s.x, s.y, 0.1], n * 3);
        const k = 1 - (i / steps) * 0.8;
        prevCol.set([0.55 * k + 0.2, 0.85 * k + 0.1, 1 * k], n * 3);
        n++;
      }
    }
    prevGeo.setDrawRange(0, n);
    prevGeo.attributes.position.needsUpdate = true;
    prevGeo.attributes.color.needsUpdate = true;
  }

  shell.onFrame((dt, time) => {
    if (phase === "fly") {
      acc += dt * warp;
      let steps = 0;
      while (acc >= DT && phase === "fly" && steps < 80) {
        acc -= DT;
        steps++;
        const prev = { got: sim.got.filter(Boolean).length, gate: sim.gate };
        step(sim);
        if (sim.n % 2 === 0) addTrail();
        onStepEvents(prev);
        if (sim.status !== "flying") {
          addTrail();
          endFlight();
        }
      }
      if (steps >= 80) acc = 0;
      pose(sim);
      if (sim.inAtmo && Math.random() < 0.5) fx.emit(sim.x, sim.y, 1, 0xfdba74, 1, 0.4);
      if (L().goal.type === "orbit") refreshHud();
    }
    if (phase === "over" && overTimer > 0 && (overTimer -= dt) <= 0) afterOver();

    // Probe pose.
    probe.position.set(sim.x, sim.y, 0.2);
    probe.visible = !(phase === "over" && sim.status === "crash") && phase !== "select";
    probe.rotation.z = phase === "aim" ? aimAngle * D2R : Math.atan2(sim.vy, sim.vx);
    burnGlow = Math.max(0, burnGlow - dt);
    (flame.material as THREE.SpriteMaterial).opacity = Math.min(1, burnGlow * 3);
    if (phase === "fly" && Math.random() < 0.6) fx.emit(sim.x, sim.y, 1, 0x38bdf8, 0.4, 0.35);

    // Trail colours fade with age.
    for (let i = 0; i < trailN; i++) {
      const k = Math.pow(i / Math.max(1, trailN - 1), 1.6);
      trailCol.set([0.2 + 0.6 * k, 0.55 + 0.4 * k, 1 * k + 0.15], i * 3);
    }
    trailGeo.setDrawRange(0, trailN);
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;

    // Aim arrow.
    arrow.visible = phase === "aim";
    if (arrow.visible) {
      const len = 1 + aimPower * 3.2;
      arrow.position.set(L().probe.x, L().probe.y, 0.15);
      arrow.rotation.z = aimAngle * D2R;
      shaft.scale.x = len;
      shaft.position.x = 0.35 + len / 2;
      head.position.x = 0.35 + len + 0.2;
      arrowMat.color.setHSL(0.33 - aimPower * 0.33, 0.85, 0.58);
    }
    updatePreview();

    // Ambient motion.
    for (const s of spinners) s.obj.rotation.y += s.speed * dt;
    for (const p of pulses) {
      const f = (time * 0.5 + p.phase) % 1;
      const b = L().bodies.find((x) => x.kind === "white");
      const r = (b?.r ?? 1) * (1.2 + f * 3);
      p.obj.scale.set(r, r, 1);
      (p.obj.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - f);
    }
    if (goalRing) (goalRing.material as THREE.MeshBasicMaterial).opacity = L().goal.type === "orbit" ? 0.09 + 0.05 * Math.sin(time * 3) + (sim.hold > 0 ? 0.12 : 0) : 0.75 + 0.2 * Math.sin(time * 3);
    gateObjs.forEach((g, i) => i === sim.gate && g.ring.scale.setScalar(1 + 0.05 * Math.sin(time * 5)));
    fx.update(dt);
    if (bannerTime > 0 && (bannerTime -= dt) <= 0) closeBanner();
    updateCamera(dt);
    renderer.render(scene, camera);
  });

  // ---------------------------------------------------------------- start
  const direct = Number(params.get("level"));
  if (direct >= 1 && direct <= LEVELS.length) enterLevel(direct - 1);
  else {
    enterLevel(Math.max(0, progress.stars.findIndex((s, i) => s === 0 && unlocked(i))));
    openSelect();
  }

  return () => {
    disposed = true;
    window.removeEventListener("keydown", onKey);
    renderer.domElement.removeEventListener("pointerdown", onDown);
    renderer.domElement.removeEventListener("pointermove", onMove);
    renderer.domElement.removeEventListener("pointerup", onUp);
    renderer.domElement.removeEventListener("pointercancel", onUp);
    disposeLevel(levelGroup);
    scene.remove(levelGroup);
    disposeScene(scene);
    shell.dispose();
  };
}
