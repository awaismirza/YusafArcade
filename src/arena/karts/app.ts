import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { saveBest, getBest } from "../../ui/arcadeKit";
import { addPadButton, Keys, KEYMAPS, PadButton } from "../kit/controls";
import { clamp, mulberry32 } from "../kit/math";
import { courseRecord } from "../kit/record";
import { startShell } from "../kit/shell";
import { Confetti, disposeScene, gradientTexture, mat } from "../kit/three";
import { addExitButton, el, PLAYER_COLORS, PLAYER_HEX, PLAYER_NAMES, showPicker, toast } from "../kit/ui";
import { MEDALS, Particles, resultCard, Shake, stars } from "./juice";
import { AI_LEVELS, aiDrive, AiState, aiTopScale, createRace, DRIFT_BIG, DRIFT_MIN, driveKart, Kart, LAPS, newAi, placings, Race, stepRace, trackPoint, trialStars } from "./physics";
import "./style.css";
import { buildTrack, Cup, cupOrder, CUP_POINTS, CUPS, indexAt, locate, moverSide, PIT, Track, TrackDef, TRACKS } from "./track";

type Mode = { humans: number; karts: number; level: number };
type Deco = "cone" | "tower" | "cactus" | "crystal" | "ball";
type Theme = { sky: [string, string]; ground: number; fog: number; deco: number; hill: number; pit: number; kind: Deco };
/** pit is the colour of the slow strip behind a ramp: mud, water, jelly, lava... */
const THEMES: Record<TrackDef["theme"], Theme> = {
  city: { sky: ["#14143e", "#d46392"], ground: 0x303853, fog: 0x976899, deco: 0x475180, hill: 0x524969, pit: 0x2563eb, kind: "tower" },
  grass: { sky: ["#7dd3fc", "#e0f2fe"], ground: 0x4d9b3a, fog: 0xcfeefd, deco: 0x15803d, hill: 0x3f6212, pit: 0x6b4423, kind: "cone" },
  jungle: { sky: ["#34d399", "#fef9c3"], ground: 0x2f7d32, fog: 0xbfe8c6, deco: 0x14532d, hill: 0x166534, pit: 0x6b4423, kind: "cone" },
  desert: { sky: ["#fb923c", "#fde68a"], ground: 0xd9a35b, fog: 0xfcd9a0, deco: 0x4d7c0f, hill: 0xc2410c, pit: 0x8a5a2b, kind: "cactus" },
  snow: { sky: ["#93c5fd", "#f1f5f9"], ground: 0xf1f5f9, fog: 0xe2e8f0, deco: 0x14532d, hill: 0xcbd5e1, pit: 0x0ea5e9, kind: "cone" },
  candy: { sky: ["#f9a8d4", "#fef3c7"], ground: 0xfbcfe8, fog: 0xfde2f0, deco: 0xf43f5e, hill: 0xc084fc, pit: 0xdb2777, kind: "ball" },
  lava: { sky: ["#1c0a0a", "#ea580c"], ground: 0x3b2222, fog: 0x7c2d12, deco: 0x1c1917, hill: 0x451a03, pit: 0xff5a1f, kind: "cone" },
  space: { sky: ["#020617", "#4c1d95"], ground: 0x1e1b4b, fog: 0x2e1065, deco: 0x22d3ee, hill: 0x312e81, pit: 0xa855f7, kind: "crystal" },
};
const ordinal = (n: number): string => ["1st", "2nd", "3rd", "4th"][n] ?? `${n + 1}th`;
const fmt = (t: number): string => (t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}` : `${t.toFixed(1)}s`);
const diffStars = (d: number): string => "★".repeat(d) + "☆".repeat(5 - d);
const hazardIcons = (d: TrackDef): string => `${d.jumps ? "⤴️" : ""}${d.oil ? "🛢️" : ""}${d.ice ? "🧊" : ""}${d.movers ? "🚧" : ""}`;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A flat strip along the track between two sideways offsets (negative = left). */
function ribbon(t: Track, from: number, to: number, y: number, vScale: number, i0 = 0, count = t.n): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= count; i++) {
    const k = (i0 + i) % t.n;
    const nx = -t.dz[k];
    const nz = t.dx[k];
    pos.push(t.xs[k] + nx * from, y, t.zs[k] + nz * from, t.xs[k] + nx * to, y, t.zs[k] + nz * to);
    const v = (i / t.n) * (t.length / vScale);
    uv.push(0, v, 1, v);
    if (i < count) {
      const a = i * 2;
      // wound so the strip faces up
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeKart(color: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 1.25), mat(color, { roughness: 0.3, metalness: 0.2 }));
  body.position.y = 0.5;
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 3), mat(color, { roughness: 0.3 }));
  nose.rotation.z = Math.PI / 2;
  nose.rotation.y = Math.PI / 2;
  nose.scale.set(1, 1, 0.9);
  nose.position.set(1.15, 0.46, 0);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.8), mat(0x1f2937));
  seat.position.set(-0.45, 0.85, 0);
  const skin = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), mat(0xffd7b5));
  skin.position.set(-0.15, 1.25, 0);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.33, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), mat(color, { roughness: 0.2 }));
  helmet.position.set(-0.15, 1.3, 0);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.4), mat(0x111827, { roughness: 0.1 }));
  visor.position.set(0.12, 1.3, 0);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 1.5), mat(0x111827));
  spoiler.position.set(-1.05, 1.0, 0);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 0.1), mat(0x111827));
  post.position.set(-1.0, 0.8, 0);
  const tilt = new THREE.Group();
  tilt.name = "tilt";
  tilt.add(body, nose, seat, skin, helmet, visor, spoiler, post);
  g.add(tilt);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 16);
  const wheelM = mat(0x111111, { roughness: 0.8 });
  for (const [x, z] of [[0.75, 0.72], [0.75, -0.72], [-0.75, 0.75], [-0.75, -0.75]]) {
    const w = new THREE.Mesh(wheelGeo, wheelM);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.36, z);
    w.name = "wheel";
    tilt.add(w);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.scale.set(1.3, 0.8, 1);
  shadow.name = "shadow";
  g.add(shadow);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.1, 12), mat(0xf97316, { emissive: 0xf97316, emissiveIntensity: 2.5, transparent: true, opacity: 0.9 }));
  flame.rotation.z = Math.PI / 2;
  flame.position.set(-1.6, 0.5, 0);
  flame.name = "flame";
  flame.visible = false;
  tilt.add(flame);
  g.userData = { roll: 0, pitch: 0, squash: 0, speed: 0 };
  return g;
}

export function start(onExit: () => void): () => void {
  const shell = startShell("#0f172a");
  const { root, renderer } = shell;
  root.classList.add("karts-root");
  renderer.shadowMap.enabled = false; // blob shadows instead: much faster for a big track
  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(40, 80, 30);
  scene.add(sun);
  const world = new THREE.Group();
  scene.add(world);
  const fx = new Particles(scene, 220);

  let mode: Mode = { humans: 1, karts: 4, level: 1 };
  let def: TrackDef = TRACKS[0];
  let track: Track = buildTrack(def);
  let race: Race = createRace(track, 4);
  /** A cup in progress: which race we are on and the points so far. */
  let cup: { cup: Cup; race: number; points: number[] } | null = null;
  let kartMeshes: THREE.Group[] = [];
  let boxMeshes: THREE.Mesh[] = [];
  let moverMeshes: THREE.Mesh[] = [];
  const bananaMeshes = new Map<object, THREE.Mesh>();
  let ais: AiState[] = [];
  let cams: THREE.PerspectiveCamera[] = [];
  let shakes: Shake[] = [];
  let phase: "pick" | "countdown" | "race" | "done" = "pick";
  let countdown = 0;
  let finishTimer = 0;
  /** Hit-stop: the race holds still for a few frames after a big impact. */
  let freeze = 0;
  let confetti: Confetti | null = null;
  let closeCard: (() => void) | null = null;
  const rng = mulberry32((Date.now() & 0xffff) + 21);
  /** ?kartsdemo in the address lets the computer drive the players' karts too (?kartsdemo=4 at 4x speed): used to check tracks end to end. */
  const demoParam = new URLSearchParams(location.search).get("kartsdemo");
  const demo = demoParam !== null;
  const simSteps = clamp(Math.round(Number(demoParam)) || 1, 1, 8);

  // ---------------------------------------------------------------- textures
  const asphalt = canvasTex(64, 128, (g) => {
    g.fillStyle = "#4b5563";
    g.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},0.06)`;
      g.fillRect(Math.random() * 64, Math.random() * 128, 2, 2);
    }
    g.fillStyle = "#f8fafc";
    g.fillRect(30, 10, 4, 50);
    g.fillStyle = "#e5e7eb";
    g.fillRect(0, 0, 3, 128);
    g.fillRect(61, 0, 3, 128);
  });
  const curbTex = canvasTex(8, 64, (g) => {
    g.fillStyle = "#ef4444";
    g.fillRect(0, 0, 8, 32);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 32, 8, 32);
  });
  const checker = canvasTex(64, 16, (g) => {
    for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) {
      g.fillStyle = (x + y) % 2 ? "#111827" : "#ffffff";
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  });
  const chevron = canvasTex(64, 64, (g) => {
    g.fillStyle = "#facc15";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#f97316";
    for (const y of [8, 30]) {
      g.beginPath();
      g.moveTo(8, y + 22);
      g.lineTo(32, y);
      g.lineTo(56, y + 22);
      g.lineTo(46, y + 22);
      g.lineTo(32, y + 10);
      g.lineTo(18, y + 22);
      g.fill();
    }
  });
  const rampTex = canvasTex(64, 64, (g) => {
    g.fillStyle = "#0ea5e9";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#ffffff";
    for (const y of [6, 34]) {
      g.beginPath();
      g.moveTo(6, y + 24);
      g.lineTo(32, y);
      g.lineTo(58, y + 24);
      g.lineTo(46, y + 24);
      g.lineTo(32, y + 11);
      g.lineTo(18, y + 24);
      g.fill();
    }
  });
  const hazardTex = canvasTex(64, 32, (g) => {
    g.fillStyle = "#facc15";
    g.fillRect(0, 0, 64, 32);
    g.fillStyle = "#111827";
    for (let x = -32; x < 64; x += 16) {
      g.beginPath();
      g.moveTo(x, 32);
      g.lineTo(x + 8, 32);
      g.lineTo(x + 40, 0);
      g.lineTo(x + 32, 0);
      g.fill();
    }
  });
  const questionTex = canvasTex(64, 64, (g) => {
    const grad = g.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, "#f472b6");
    grad.addColorStop(0.5, "#a78bfa");
    grad.addColorStop(1, "#38bdf8");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#ffffff";
    g.font = "800 44px Nunito, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("?", 32, 35);
  });
  const towerTex = canvasTex(32, 64, (g) => {
    g.fillStyle = "#1b223e";
    g.fillRect(0, 0, 32, 64);
    for (let y = 3; y < 61; y += 6) for (let x = 3; x < 30; x += 7) {
      g.fillStyle = (x + y) % 5 ? "#93bef9" : "#2f4367";
      g.fillRect(x, y, 4, 2);
    }
  });
  // World textures are shared between tracks, so buildWorld must not dispose them with the old meshes.
  const shared = new Set<THREE.Texture>([asphalt, curbTex, checker, chevron, rampTex, hazardTex, questionTex, towerTex]);
  shell.addCleanup(() => shared.forEach((t) => t.dispose()));
  const disposeKeepTex = (o: THREE.Object3D): void => {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      m.geometry?.dispose?.();
      for (const mt of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mt.dispose();
    });
  };

  // ---------------------------------------------------------------- build the world for a track
  const yaw = (i: number): number => -Math.atan2(track.dz[i], track.dx[i]);
  const buildWorld = (): void => {
    for (const c of [...world.children]) {
      world.remove(c);
      disposeKeepTex(c);
    }
    const th = THEMES[def.theme];
    if (scene.background instanceof THREE.Texture) scene.background.dispose();
    scene.background = gradientTexture(th.sky[0], th.sky[1]);
    scene.fog = new THREE.Fog(th.fog, 60, 200);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), mat(th.ground, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    world.add(ground);
    const w = track.width;
    world.add(new THREE.Mesh(ribbon(track, -w / 2 - 1, -w / 2, 0.03, 3), new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.7 })));
    world.add(new THREE.Mesh(ribbon(track, w / 2, w / 2 + 1, 0.03, 3), new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.7 })));
    world.add(new THREE.Mesh(ribbon(track, -w / 2, w / 2, 0.04, 8), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.85 })));
    // start line
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1.6, w), new THREE.MeshBasicMaterial({ map: checker }));
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -Math.atan2(track.dz[0], track.dx[0]);
    line.position.set(track.xs[0], 0.06, track.zs[0]);
    world.add(line);
    // arch over the start
    const archM = mat(0xdc2626, { roughness: 0.4 });
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), archM);
      post.position.set(track.xs[0] + -track.dz[0] * sgn * (w / 2 + 1.5), 3, track.zs[0] + track.dx[0] * sgn * (w / 2 + 1.5));
      world.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 3.6, 1.2, 0.5), mat(0x111827));
    beam.position.set(track.xs[0], 6, track.zs[0]);
    beam.rotation.y = -Math.atan2(track.dz[0], track.dx[0]) + Math.PI / 2;
    world.add(beam);
    // boost pads
    for (const f of def.boosts) {
      const i = Math.round(f * track.n) % track.n;
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.6, track.width * 0.6), new THREE.MeshBasicMaterial({ map: chevron }));
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = -Math.atan2(track.dz[i], track.dx[i]) - Math.PI / 2;
      pad.position.set(track.xs[i], 0.07, track.zs[i]);
      world.add(pad);
    }
    // ice: a pale glassy sheet over the road
    for (const [from, to] of def.ice ?? []) {
      const i0 = indexAt(track, from * track.length);
      const count = Math.round((to - from) * track.n);
      world.add(new THREE.Mesh(ribbon(track, -w / 2, w / 2, 0.055, 8, i0, count), mat(0xbfe9ff, { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.82, emissive: 0x7dd3fc, emissiveIntensity: 0.25 })));
    }
    // ramps, each with a slow pit behind it
    for (const f of def.jumps ?? []) {
      const i = indexAt(track, f * track.length - 1.2);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, w), [0, 1, 2, 3, 4, 5].map((side) => (side === 2 ? new THREE.MeshBasicMaterial({ map: rampTex }) : mat(0x0369a1))));
      ramp.rotation.order = "YXZ";
      ramp.rotation.y = yaw(i);
      ramp.rotation.z = 0.24;
      ramp.position.set(track.xs[i], 0.42, track.zs[i]);
      // the chevrons point along the road: turn the top face's texture
      (ramp.material as THREE.Material[]).forEach((m) => (m.side = THREE.DoubleSide));
      world.add(ramp);
      const i0 = indexAt(track, f * track.length + PIT.from);
      const glow = def.theme === "lava" || def.theme === "space";
      world.add(new THREE.Mesh(ribbon(track, -w / 2, w / 2, 0.06, 4, i0, PIT.to - PIT.from), mat(th.pit, { roughness: glow ? 0.4 : 0.9, emissive: glow ? th.pit : 0x000000, emissiveIntensity: glow ? 1.2 : 0 })));
    }
    // oil
    for (const [f, lane] of def.oil ?? []) {
      const p = trackPoint(track, f, lane * w);
      const oil = new THREE.Mesh(new THREE.CircleGeometry(1.8, 20), mat(0x0b0b14, { roughness: 0.05, metalness: 0.8 }));
      oil.rotation.x = -Math.PI / 2;
      oil.position.set(p.x, 0.065, p.z);
      const sheen = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.1, 20), new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.45 }));
      sheen.rotation.x = -Math.PI / 2;
      sheen.position.set(p.x + 0.2, 0.07, p.z - 0.1);
      world.add(oil, sheen);
    }
    // sliding obstacles
    moverMeshes = (def.movers ?? []).map(() => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.5, 18), new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5, emissive: 0xfacc15, emissiveIntensity: 0.15 }));
      world.add(m);
      return m;
    });
    // scenery, kept clear of the road
    const n = 170;
    const dummy = new THREE.Object3D();
    const kind = th.kind;
    const decoGeo =
      kind === "tower" ? new THREE.BoxGeometry(3.4, 11, 3.4)
      : kind === "cactus" ? new THREE.CylinderGeometry(0.5, 0.6, 3.2, 8)
      : kind === "crystal" ? new THREE.OctahedronGeometry(1.7, 0)
      : kind === "ball" ? new THREE.SphereGeometry(1.2, 12, 10)
      : new THREE.ConeGeometry(1.6, def.theme === "jungle" ? 5.5 : 4, 7);
    const decoY = kind === "tower" ? 5.5 : kind === "cactus" ? 1.6 : kind === "crystal" ? 2.4 : kind === "ball" ? 2.6 : 3;
    const decoM =
      kind === "tower" ? mat(0xffffff, { map: towerTex, emissiveMap: towerTex, emissive: 0x878bba })
      : kind === "crystal" ? mat(th.deco, { emissive: th.deco, emissiveIntensity: 0.9, roughness: 0.2, flatShading: true })
      : mat(th.deco, { flatShading: def.theme === "lava" });
    const top = new THREE.InstancedMesh(decoGeo, decoM, n);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1.2, 6), mat(kind === "ball" ? 0xffffff : def.theme === "desert" ? 0xb45309 : 0x7c2d12), n);
    let placed = 0;
    for (let tries = 0; tries < 3000 && placed < n; tries++) {
      const x = (rng() - 0.5) * 240;
      const z = (rng() - 0.5) * 190;
      const loc = locate(track, x, z);
      if (Math.abs(loc.side) < track.width / 2 + 5 || Math.hypot(x - track.xs[loc.i], z - track.zs[loc.i]) < track.width / 2 + 5) continue;
      const s = 0.8 + rng() * 0.8;
      dummy.position.set(x, decoY * s, z);
      dummy.scale.setScalar(s);
      dummy.rotation.y = rng() * 6;
      dummy.updateMatrix();
      top.setMatrixAt(placed, dummy.matrix);
      dummy.position.y = 0.6 * s;
      dummy.updateMatrix();
      trunk.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    top.count = trunk.count = placed;
    trunk.visible = kind !== "tower" && kind !== "crystal";
    world.add(top, trunk);
    // mountains far away
    const hillM = mat(th.hill, { roughness: 1, flatShading: true, emissive: def.theme === "lava" ? 0x7c2d12 : 0x000000, emissiveIntensity: 0.4 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(18 + (i % 3) * 8, 26 + (i % 4) * 9, 6), hillM);
      hill.position.set(Math.cos(a) * 185, 10, Math.sin(a) * 160);
      world.add(hill);
    }
  };

  // ---------------------------------------------------------------- cameras, HUD and controls
  type Hud = { view: HTMLDivElement; lines: HTMLDivElement; pos: HTMLDivElement; lap: HTMLDivElement; time: HTMLDivElement; speed: HTMLElement; drift: HTMLElement; item: HTMLDivElement | null; place: number };
  let huds: Hud[] = [];
  let pads: { left: PadButton; right: PadButton; item: PadButton }[] = [];
  const mini = el("canvas", "kt-mini", "", root);
  mini.width = 200;
  mini.height = 150;
  const divider = el("div", "kt-divider", "", root);

  const buildUi = (): void => {
    huds.forEach((h) => h.view.remove());
    pads.forEach((p) => [p.left, p.right, p.item].forEach((b) => b.dispose()));
    huds = [];
    pads = [];
    const split = mode.humans === 2;
    const solo = mode.karts === 1;
    divider.style.display = split ? "" : "none";
    mini.style.display = "";
    Object.assign(mini.style, split ? { left: "50%", right: "auto", transform: "translateX(-50%)" } : { left: "auto", right: "max(10px, env(safe-area-inset-right))", transform: "" });
    for (let p = 0; p < mode.humans; p++) {
      const view = el("div", "kt-view", "", root);
      Object.assign(view.style, { left: split && p === 1 ? "50%" : "0", width: split ? "50%" : "100%" });
      const lines = el("div", "kt-lines", "", view);
      // Player 1's chips sit right of the Menu button; player 2's at the far right of their half (clear of the minimap).
      const top = el("div", "kt-top", "", view);
      if (p === 0) top.style.left = "calc(max(10px, env(safe-area-inset-left)) + 112px)";
      else Object.assign(top.style, { right: "12px", flexDirection: "row-reverse" });
      const pos = el("div", "ar-chip kt-pos", "", top);
      pos.style.borderColor = PLAYER_COLORS[p];
      const col = el("div", "kt-col", "", top);
      const lap = el("div", "ar-chip", "", col);
      const time = el("div", "ar-chip", "", col);
      const speedChip = el("div", "ar-chip kt-speed", `<b>0</b><small>km/h</small><span class="kt-drift"><i></i></span>`, view);
      let item: HTMLDivElement | null = null;
      if (shell.desktop) {
        const m = [["A", "D", "S", "Space"], ["←", "→", "↓", "Enter"]][p];
        el("div", "ar-chip kt-keys", `<kbd>${m[0]}</kbd><kbd>${m[1]}</kbd> steer · <kbd>${m[2]}</kbd> brake${solo ? "" : ` · <kbd>${m[3]}</kbd> item`}`, view);
        if (!solo) item = el("div", "ar-chip kt-item", "", view);
      } else {
        const left = addPadButton(view, { left: "14px", bottom: "16px" }, "◀", PLAYER_COLORS[p], 1.05);
        const right = addPadButton(view, { left: "calc(14px + 19vmin)", bottom: "16px" }, "▶", PLAYER_COLORS[p], 1.05);
        const item2 = addPadButton(view, { right: "14px", bottom: "16px" }, "🎁", "#7c3aed", 1.05);
        if (solo) item2.el.style.display = "none";
        pads.push({ left, right, item: item2 });
      }
      huds.push({ view, lines, pos, lap, time, speed: speedChip.querySelector("b")!, drift: speedChip.querySelector(".kt-drift")!, item, place: -1 });
    }
  };

  const fitCams = (): void => {
    const { w, h } = shell.size();
    const aspect = mode.humans === 2 ? w / 2 / h : w / h;
    for (const c of cams) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  };
  shell.onResize(fitCams);

  const drawMini = (): void => {
    const g = mini.getContext("2d")!;
    g.clearRect(0, 0, mini.width, mini.height);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < track.n; i++) {
      minX = Math.min(minX, track.xs[i]);
      maxX = Math.max(maxX, track.xs[i]);
      minZ = Math.min(minZ, track.zs[i]);
      maxZ = Math.max(maxZ, track.zs[i]);
    }
    const sc = Math.min((mini.width - 24) / (maxX - minX), (mini.height - 24) / (maxZ - minZ));
    const px = (x: number): number => 12 + (x - minX) * sc + ((mini.width - 24) - (maxX - minX) * sc) / 2;
    const pz = (z: number): number => 12 + (z - minZ) * sc + ((mini.height - 24) - (maxZ - minZ) * sc) / 2;
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 6;
    g.lineJoin = "round";
    g.beginPath();
    for (let i = 0; i <= track.n; i += 2) {
      const k = i % track.n;
      if (i === 0) g.moveTo(px(track.xs[k]), pz(track.zs[k]));
      else g.lineTo(px(track.xs[k]), pz(track.zs[k]));
    }
    g.closePath();
    g.stroke();
    // start line
    g.fillStyle = "#111827";
    g.fillRect(px(track.xs[0]) - 2, pz(track.zs[0]) - 5, 4, 10);
    for (const k of [...race.karts].reverse()) {
      g.fillStyle = PLAYER_COLORS[k.id];
      g.beginPath();
      g.arc(px(k.x), pz(k.z), k.id < mode.humans ? 7 : 5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#fff";
      g.lineWidth = 2;
      g.stroke();
    }
  };

  // ---------------------------------------------------------------- race flow
  const name = (id: number): string => (id < mode.humans ? PLAYER_NAMES[id] : `${PLAYER_NAMES[id]} 🤖`);
  const timers: number[] = [];
  const later = (ms: number, fn: () => void): void => void timers.push(window.setTimeout(fn, ms));
  shell.addCleanup(() => timers.forEach((t) => window.clearTimeout(t)));

  const setupRace = (): void => {
    track = buildTrack(def);
    buildWorld();
    race = createRace(track, mode.karts);
    if (mode.karts === 1) race.boxes = [];
    kartMeshes.forEach((m) => {
      scene.remove(m);
      disposeScene(m);
    });
    kartMeshes = race.karts.map((k) => {
      const m = makeKart(PLAYER_HEX[k.id]);
      scene.add(m);
      return m;
    });
    boxMeshes = race.boxes.map((b) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), new THREE.MeshStandardMaterial({ map: questionTex, transparent: true, opacity: 0.92, emissive: 0x6d28d9, emissiveIntensity: 0.25 }));
      m.position.set(b.x, 1.1, b.z);
      world.add(m);
      return m;
    });
    for (const m of bananaMeshes.values()) world.remove(m);
    bananaMeshes.clear();
    ais = race.karts.map((k) => newAi(k.id, mode.level));
    cams = Array.from({ length: mode.humans }, () => new THREE.PerspectiveCamera(62, 1, 0.1, 420));
    shakes = cams.map(() => new Shake());
    fitCams();
    cams.forEach((c, i) => placeCam(c, race.karts[i], 1, i));
    buildUi();
    phase = "countdown";
    countdown = 3.2;
    finishTimer = 0;
    freeze = 0;
    confetti?.dispose();
    confetti = null;
    const run = race;
    const tick = (text: string): void => {
      if (phase !== "countdown" || race !== run) return;
      toast(root, text, 600);
      gameAudio.playNote(440);
    };
    if (cup) toast(root, `Race ${cup.race + 1}/4`, 500, "#facc15");
    later(cup ? 300 : 0, () => tick("3"));
    later(1100, () => tick("2"));
    later(2100, () => tick("1"));
  };

  const placeCam = (c: THREE.PerspectiveCamera, k: Kart, lerpF: number, p: number): void => {
    // Look along a line between where the kart points and where it is sliding, so a drift shows the kart side-on.
    const dir = k.spin > 0 ? k.vd : k.h - k.slip * 0.55;
    const dx = Math.cos(dir);
    const dz = Math.sin(dir);
    const sp = clamp(Math.abs(k.speed) / 33, 0, 1);
    const dist = 7 + sp * 1.5;
    const want = new THREE.Vector3(k.x - dx * dist, 3.3 + k.y * 0.5, k.z - dz * dist);
    c.position.lerp(want, lerpF);
    const sh = shakes[p];
    if (sh) c.position.set(c.position.x + sh.offset(0.35), c.position.y + sh.offset(0.25), c.position.z + sh.offset(0.35));
    c.lookAt(k.x + dx * 4, 1.1 + k.y * 0.6, k.z + dz * 4);
    // The view widens with speed, and a little more on a boost.
    const fov = 56 + sp * 20 + (k.boost > 0 ? 5 : 0);
    if (Math.abs(c.fov - fov) > 0.1) {
      c.fov += (fov - c.fov) * Math.min(1, lerpF * 0.6);
      c.updateProjectionMatrix();
    }
  };

  const raceTable = (order: number[], points?: number[]): string =>
    `<div class="kt-table">${order
      .map((id, i) => {
        const t = race.karts[id].finished;
        return `<div class="kt-row${id < mode.humans ? " me" : ""}"><span>${MEDALS[i] ?? ordinal(i)}</span><span style="color:${PLAYER_COLORS[id]}">${name(id)}</span><span>${t !== null ? fmt(t) : "…"}</span><span class="pts">${points ? `+${CUP_POINTS[i]}` : ""}</span></div>`;
      })
      .join("")}</div>`;

  const again = (): void => {
    gameAudio.startMusic();
    setupRace();
  };
  const menuBtn = { label: "Menu", color: "#475569", onClick: onExit };

  const cupResults = (): void => {
    const c = cup!;
    const order = cupOrder(c.points);
    const rank = order.findIndex((id) => id < mode.humans);
    saveBest(`karts-cup-${c.cup.name}`, 4 - rank);
    if (rank === 0) {
      confetti?.dispose();
      confetti = new Confetti(scene, new THREE.Vector3(race.karts[order[0]].x, 0, race.karts[order[0]].z), 10, 140);
      gameAudio.coin();
    }
    closeCard = resultCard(root, {
      title: rank === 0 ? `🏆 ${name(order[0])} wins the ${c.cup.name}!` : `${name(order[rank])} finished ${ordinal(rank)} in the ${c.cup.name}`,
      html: `<div class="kt-big">${stars(Math.max(0, 3 - rank))}</div><div class="kt-note">${c.cup.icon} ${AI_LEVELS[mode.level]} computers · final standings</div>
        <div class="kt-table">${order.map((id, i) => `<div class="kt-row${id < mode.humans ? " me" : ""}"><span>${MEDALS[i] ?? ordinal(i)}</span><span style="color:${PLAYER_COLORS[id]}">${name(id)}</span><span></span><span class="pts">${c.points[id]} pts</span></div>`).join("")}</div>`,
      buttons: [
        { label: "↻ Cup again", color: "#16a34a", onClick: () => startCup(c.cup) },
        { label: "Change track", color: "#6d5dfc", onClick: () => void choose() },
        menuBtn,
      ],
    });
  };

  const results = (): void => {
    phase = "done";
    gameAudio.stopMusic();
    const order = placings(race);
    const winner = order[0];
    confetti = new Confetti(scene, new THREE.Vector3(race.karts[winner].x, 0, race.karts[winner].z), 8);
    const trial = mode.karts === 1;
    const place = order.findIndex((id) => id < mode.humans);
    const best = order[place];
    const time = race.karts[best].finished ?? 0;
    const before = courseRecord(def.name);
    const record = courseRecord(def.name, time);
    const fresh = record !== null && record !== before;
    if (mode.karts === 4) saveBest(`karts-medal-${def.name}`, 4 - place);
    if (fresh || place === 0) gameAudio.coin();
    const title = trial
      ? "Time trial complete ⏱️"
      : mode.humans === 2
        ? winner < 2
          ? `${PLAYER_NAMES[winner]} wins! 🏆`
          : `${PLAYER_NAMES[best]} beat the other player!`
        : place === 0
          ? "You won the race! 🏆"
          : `You came ${ordinal(place)}!`;
    const starCount = trial ? trialStars(track, time) : mode.karts === 4 ? Math.max(0, 3 - place) : 0;
    const note = `${def.icon} ${def.name}${mode.karts === 4 ? ` · ${AI_LEVELS[mode.level]} computers` : ""}<br>${fresh ? `New best time: ${fmt(time)} 🎉` : record ? `Best time ${fmt(record)}` : ""}`;
    const html = `${trial || mode.karts === 4 ? `<div class="kt-big">${stars(starCount)}</div>` : ""}<div class="kt-note">${note}</div>`;
    if (cup) {
      const c = cup;
      order.forEach((id, i) => (c.points[id] += CUP_POINTS[i]));
      const last = c.race === c.cup.tracks.length - 1;
      const lead = cupOrder(c.points);
      closeCard = resultCard(root, {
        title: `${c.cup.icon} Race ${c.race + 1} of 4: ${title}`,
        html: `${html}${raceTable(order, c.points)}<div class="kt-note">Cup points: ${lead.map((id) => `<b style="color:${PLAYER_COLORS[id]}">${name(id)} ${c.points[id]}</b>`).join(" · ")}</div>`,
        buttons: [
          last
            ? { label: "Cup results 🏆", color: "#ca8a04", onClick: cupResults }
            : {
                label: `Next race ▶<small>${TRACKS[c.cup.tracks[c.race + 1]].icon} ${TRACKS[c.cup.tracks[c.race + 1]].name}</small>`,
                color: "#16a34a",
                onClick: () => {
                  c.race++;
                  def = TRACKS[c.cup.tracks[c.race]];
                  again();
                },
              },
          menuBtn,
        ],
      });
      return;
    }
    closeCard = resultCard(root, {
      title,
      html: html + (trial ? "" : raceTable(order)),
      buttons: [
        { label: "↻ Race again", color: "#16a34a", onClick: again },
        { label: "Change track", color: "#6d5dfc", onClick: () => void choose() },
        menuBtn,
      ],
    });
  };

  const startCup = (c: Cup): void => {
    cup = { cup: c, race: 0, points: Array.from({ length: mode.karts }, () => 0) };
    def = TRACKS[c.tracks[0]];
    again();
  };

  const choose = async (): Promise<void> => {
    phase = "pick";
    cup = null;
    const back = { label: "‹ Back", color: "#475569", value: null };
    for (;;) {
      const m = await showPicker<{ humans: number; karts: number }>(root, {
        title: "Turbo Karts 🏎️",
        subtitle: shell.desktop
          ? "3 laps! Hold a hard turn to charge a drift boost, hit the ramps fast, and dodge the oil.\nRed: A D steer, S brake, Space item · Blue: ← → steer, ↓ brake, Enter item"
          : "3 laps! Your kart drives itself: steer with ◀ ▶ and tap 🎁 to use an item. Hold both arrows to brake.\nHold a hard turn, then let go, for a drift boost!",
        options: [
          { label: "🏁 1 Player", sub: "race 3 computers · cups", color: "#dc2626", value: { humans: 1, karts: 4 } },
          { label: "👫 2 Players (same iPad)", sub: "split screen + 2 computers", color: "#0369a1", value: { humans: 2, karts: 4 } },
          { label: "⚔️ 2 Player duel", sub: "same iPad, just you two", color: "#7c3aed", value: { humans: 2, karts: 2 } },
          { label: "⏱️ Time trial", sub: "solo · beat your best time", color: "#176877", value: { humans: 1, karts: 1 } },
        ],
      });
      gameAudio.unlock();
      let level = 0;
      if (m.karts === 4) {
        const l = await showPicker<number | null>(root, {
          title: "How fast are the computers?",
          options: [
            { label: "🌱 Easy", sub: "they wait for you", color: "#16a34a", value: 0 },
            { label: "🚀 Medium", sub: "a fair race", color: "#0284c7", value: 1 },
            { label: "🔥 Fast", sub: "they take the racing line", color: "#ea580c", value: 2 },
            { label: "👑 Pro", sub: "faster than you: drift to win", color: "#b91c1c", value: 3 },
            back,
          ],
        });
        if (l === null) continue;
        level = l;
      }
      const medal = (key: string): string => MEDALS[4 - getBest(key)] ?? "";
      const pick = await showPicker<{ cup?: Cup; def?: TrackDef } | null>(root, {
        title: m.karts === 4 ? "Pick a cup or a track" : "Pick a track",
        subtitle: "⤴️ ramps · 🛢️ oil · 🧊 ice · 🚧 sliding barrels",
        options: [
          ...(m.karts === 4
            ? CUPS.map((c) => ({ label: `🏆 ${c.name}`, sub: `4 races · ${diffStars(c.difficulty)}${medal(`karts-cup-${c.name}`) ? `<br>Best ${medal(`karts-cup-${c.name}`)}` : ""}`, color: "#ca8a04", value: { cup: c } }))
            : []),
          ...TRACKS.map((t) => {
            const best = courseRecord(t.name);
            const got = `${medal(`karts-medal-${t.name}`)}${best ? ` ⏱ ${fmt(best)}` : ""}`.trim();
            return { label: `${t.icon} ${t.name}`, sub: `${diffStars(t.difficulty)} ${hazardIcons(t)}<br>${got || "not raced yet"}`, color: ["#15803d", "#0f766e", "#c2410c", "#0369a1", "#6d28d9", "#be185d", "#b91c1c", "#312e81"][TRACKS.indexOf(t)] ?? "#475569", value: { def: t } };
          }),
          back,
        ],
      });
      if (!pick) continue;
      mode = { ...m, level };
      if (pick.cup) startCup(pick.cup);
      else {
        def = pick.def!;
        again();
      }
      return;
    }
  };

  // ---------------------------------------------------------------- loop
  const humanInput = (p: number): { steer: number; gas: number; useItem: boolean } => {
    const m = KEYMAPS[p];
    const pad = pads[p];
    const steer = (keys.down(m.right) || pad?.right.held() ? 1 : 0) - (keys.down(m.left) || pad?.left.held() ? 1 : 0);
    const gas = keys.down(m.down) || (pad?.left.held() && pad.right.held()) ? -1 : 1;
    const useItem = keys.pressed(m.act) || (pad?.item.pressed() ?? false);
    return { steer, gas, useItem };
  };

  /** Sound, particles, shake and hit-stop for one race event. Sounds and shakes are for human karts only. */
  const feel = (e: { type: string; kart: number }): void => {
    const k = race.karts[e.kart];
    const human = e.kart < mode.humans;
    const sh = shakes[e.kart];
    if (e.type === "boost" || e.type === "drift") {
      fx.emit(k.x, 0.5, k.z, e.type === "drift" ? 0x38bdf8 : 0xfb923c, 14, { speed: 5, up: 3, life: 0.5, size: 0.2 });
      if (human) e.type === "drift" ? gameAudio.shoot() : gameAudio.jump();
    } else if (e.type === "jump") {
      if (human) gameAudio.jump();
    } else if (e.type === "land") {
      kartMeshes[e.kart].userData.squash = 1;
      fx.emit(k.x, 0.2, k.z, 0xe5e7eb, 16, { speed: 5, up: 2, life: 0.45, size: 0.22 });
      if (human) {
        sh?.add(0.5);
        gameAudio.slash();
      }
    } else if (e.type === "slip") {
      fx.emit(k.x, 0.2, k.z, 0x1f2937, 12, { speed: 4, up: 2, life: 0.6, size: 0.2 });
      if (human) gameAudio.slash();
    } else if (e.type === "crash" || e.type === "spin") {
      fx.emit(k.x, 0.7, k.z, e.type === "crash" ? 0xfacc15 : 0xfde047, 26, { speed: 8, up: 5, life: 0.6, size: 0.2 });
      kartMeshes[e.kart].userData.squash = 0.8;
      if (human) {
        sh?.add(0.9);
        freeze = Math.max(freeze, 0.07);
        gameAudio.hit();
      }
    } else if (e.type === "bump") {
      fx.emit(k.x, 0.6, k.z, 0xffffff, 3, { speed: 4, up: 2, life: 0.3 });
      if (human) sh?.add(0.12);
    } else if (!human) return;
    else if (e.type === "item") gameAudio.coin();
    else if (e.type === "lap") {
      gameAudio.playNote(660);
      toast(root, race.karts[e.kart].lap === LAPS ? "Final lap! 🔔" : `Lap ${race.karts[e.kart].lap}/${LAPS}`, 800, PLAYER_COLORS[e.kart]);
    } else if (e.type === "finish") {
      gameAudio.coin();
      toast(root, `${PLAYER_NAMES[e.kart]} finished ${ordinal(placings(race).indexOf(e.kart))}!`, 1200, PLAYER_COLORS[e.kart]);
    }
  };

  shell.onFrame((dt, t) => {
    if (phase === "countdown") {
      countdown -= dt * simSteps;
      if (countdown <= 0) {
        phase = "race";
        race.started = true;
        toast(root, "GO!", 600, "#facc15");
        gameAudio.playNote(880);
      }
    }
    freeze = Math.max(0, freeze - dt);
    for (let step = 0; step < simSteps && (phase === "race" || phase === "done") && freeze <= 0; step++) {
      const humans = Array.from({ length: mode.humans }, (_, i) => i);
      for (const k of race.karts) {
        const inp = k.id < mode.humans && !demo ? humanInput(k.id) : aiDrive(race, k.id, ais[k.id], dt, rng);
        const scale = k.id < mode.humans ? 1 : aiTopScale(race, k.id, humans, mode.level);
        driveKart(race, k.id, inp, dt, scale).forEach(feel);
      }
      stepRace(race, dt).forEach(feel);
      if (phase === "race") {
        const humansDone = race.karts.slice(0, mode.humans).every((k) => k.finished !== null);
        if (humansDone) {
          finishTimer += dt;
          if (finishTimer > 2.5) results();
        }
      }
    }

    // meshes: lean, pitch, squash and stretch come from the physics state
    const ease = 1 - Math.exp(-dt * 10);
    race.karts.forEach((k, i) => {
      const m = kartMeshes[i];
      if (!m) return;
      const u = m.userData as { roll: number; pitch: number; squash: number; speed: number };
      const off = Math.abs(k.side) > track.width / 2;
      const accel = dt > 0 ? (k.speed - u.speed) / dt : 0;
      u.speed = k.speed;
      u.roll += (clamp(k.slip * 1.6, -0.32, 0.32) - u.roll) * ease;
      const p = k.air > 0 ? 1 - k.air / 0.75 : 0;
      u.pitch += ((k.air > 0 ? 0.35 - p * 0.6 : clamp(accel * 0.006, -0.1, 0.14)) - u.pitch) * ease;
      u.squash = Math.max(0, u.squash - dt * 4);
      m.position.set(k.x, k.y + (off && k.y === 0 ? Math.abs(Math.sin(t * 25)) * 0.06 : 0), k.z);
      m.rotation.y = -k.h;
      for (const c of m.children) {
        if (c.name === "shadow") {
          c.position.y = 0.03 - k.y;
          c.scale.set(1.3 / (1 + k.y * 0.4), 0.8 / (1 + k.y * 0.4), 1);
        } else if (c.name === "tilt") {
          c.rotation.set(u.roll, 0, u.pitch);
          const stretch = k.boost > 0 ? 0.08 : 0;
          c.scale.set(1 + u.squash * 0.18 + stretch, 1 - u.squash * 0.3 - stretch * 0.5, 1 + u.squash * 0.18);
          for (const part of c.children) {
            if (part.name === "wheel") part.rotation.y += k.speed * dt * 2.5;
            else if (part.name === "flame") {
              part.visible = k.boost > 0;
              part.scale.setScalar(0.8 + Math.random() * 0.5);
            }
          }
        }
      }
      // tyre effects from the rear wheels
      if (k.y > 0 || Math.abs(k.speed) < 6 || phase === "pick") return;
      const cs = Math.cos(k.h);
      const sn = Math.sin(k.h);
      const rear = (sgn: number): [number, number] => [k.x - cs * 0.8 - sn * 0.75 * sgn, k.z - sn * 0.8 + cs * 0.75 * sgn];
      const puff = (color: number, o: Parameters<Particles["emit"]>[5]): void => {
        for (const sgn of [-1, 1]) {
          const [x, z] = rear(sgn);
          fx.emit(x, 0.15, z, color, 1, o);
        }
      };
      if (k.drift >= DRIFT_MIN) puff(k.drift >= DRIFT_BIG ? 0xfb923c : 0x38bdf8, { speed: 1.5, up: 2.5, life: 0.35, size: 0.14 });
      else if (k.slick > 0) puff(0x111827, { speed: 1, up: 1, life: 0.5, size: 0.2, gravity: 2 });
      else if (k.onIce && Math.abs(k.slip) > 0.15) puff(0xffffff, { speed: 1.5, up: 1.5, life: 0.4, size: 0.12 });
      else if (off) puff(THEMES[def.theme].ground, { speed: 1.5, up: 2, life: 0.45, size: 0.2 });
      else if (Math.abs(k.slip) > 0.17) puff(0xd1d5db, { speed: 0.8, up: 0.8, life: 0.4, size: 0.18, gravity: 1 });
      if (k.boost > 0) fx.emit(k.x - cs * 1.9, 0.5, k.z - sn * 1.9, Math.random() < 0.5 ? 0xfacc15 : 0xf97316, 1, { speed: 1, up: 0.5, life: 0.3, size: 0.16, gravity: 0 });
    });
    race.boxes.forEach((b, i) => {
      const m = boxMeshes[i];
      if (!m) return;
      m.visible = b.respawn <= 0;
      m.rotation.y = t * 1.5 + i;
      m.rotation.x = t * 0.7;
      m.position.y = 1.1 + Math.sin(t * 2 + i) * 0.2;
    });
    (def.movers ?? []).forEach((mv, i) => {
      const m = moverMeshes[i];
      if (!m) return;
      const side = moverSide(track, mv, race.time);
      const p = trackPoint(track, mv.at, side);
      m.position.set(p.x, 0.75, p.z);
      m.rotation.y = side * 0.8;
    });
    const live = new Set<object>(race.bananas.filter((b) => b.age < 900));
    for (const [b, m] of bananaMeshes) if (!live.has(b)) {
      world.remove(m);
      m.geometry.dispose();
      bananaMeshes.delete(b);
    }
    for (const b of live) {
      if (bananaMeshes.has(b)) continue;
      const bb = b as Race["bananas"][number];
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.14, 8, 16, Math.PI * 1.2), mat(0xfacc15, { roughness: 0.4 }));
      m.position.set(bb.x, 0.35, bb.z);
      m.rotation.set(Math.PI / 2, 0, 0.4);
      world.add(m);
      bananaMeshes.set(b, m);
    }
    fx.update(dt);

    // HUD
    const order = placings(race);
    huds.forEach((h, p) => {
      const k = race.karts[p];
      if (!k) return;
      const place = order.indexOf(p);
      if (mode.karts === 1) h.pos.textContent = "⏱";
      else if (place !== h.place) {
        h.pos.innerHTML = `${ordinal(place)}<small>/${mode.karts}</small>`;
        if (h.place >= 0) {
          h.pos.classList.remove("pop");
          void h.pos.offsetWidth;
          h.pos.classList.add("pop");
        }
        h.place = place;
      }
      const lapText = k.finished !== null ? "🏁 Finished!" : `Lap ${Math.max(1, Math.min(LAPS, k.lap))}/${LAPS}`;
      if (h.lap.textContent !== lapText) h.lap.textContent = lapText;
      h.time.textContent = `⏱ ${fmt(k.finished ?? race.time)}`;
      h.speed.textContent = String(Math.round(Math.abs(k.speed) * 6));
      (h.drift.firstElementChild as HTMLElement).style.width = `${Math.round(clamp(k.drift / DRIFT_BIG, 0, 1) * 100)}%`;
      h.drift.classList.toggle("big", k.drift >= DRIFT_BIG);
      h.lines.style.opacity = k.boost > 0 ? "1" : "0";
      const itemText = k.item === "rocket" ? "🚀" : k.item === "banana" ? "🍌" : "";
      if (h.item) {
        const text = itemText ? `${itemText} ${k.item === "rocket" ? "Rocket" : "Banana"} ready` : "🎁 no item";
        if (h.item.textContent !== text) h.item.textContent = text;
      }
      const pad = pads[p]?.item.el;
      if (pad && pad.textContent !== (itemText || "🎁")) pad.textContent = itemText || "🎁";
      if (pad) pad.style.opacity = itemText ? "1" : "0.45";
    });
    drawMini();

    // render each player's view
    const { w, h } = shell.size();
    shakes.forEach((s) => s.update(dt));
    cams.forEach((c, i) => placeCam(c, race.karts[i], 1 - Math.exp(-dt * simSteps * 7), i));
    if (cams.length === 2) {
      renderer.setScissorTest(true);
      for (let i = 0; i < 2; i++) {
        renderer.setViewport(i * (w / 2), 0, w / 2, h);
        renderer.setScissor(i * (w / 2), 0, w / 2, h);
        renderer.render(scene, cams[i]);
      }
      renderer.setScissorTest(false);
    } else if (cams.length === 1) {
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, cams[0]);
    } else {
      // picker on screen: show a slow fly-over of the track
      const c = flyCam;
      c.aspect = w / h;
      c.updateProjectionMatrix();
      c.position.set(Math.cos(t * 0.15) * 120, 70, Math.sin(t * 0.15) * 100);
      c.lookAt(0, 0, 0);
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, c);
    }
    confetti?.update(dt);
  });
  const flyCam = new THREE.PerspectiveCamera(50, 1, 0.1, 600);

  addExitButton(root, onExit);
  divider.style.display = mini.style.display = "none";
  buildWorld();
  void choose();

  return () => {
    gameAudio.stopMusic();
    closeCard?.();
    pads.forEach((p) => [p.left, p.right, p.item].forEach((b) => b.dispose()));
    confetti?.dispose();
    fx.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
