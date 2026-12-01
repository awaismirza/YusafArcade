import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addJoystick, addPadButton, Joystick, Keys, KEYMAPS, keyVec, PadButton } from "../kit/controls";
import { mulberry32 } from "../kit/math";
import { courseRecord } from "../kit/record";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { addExitButton, el, hud, PLAYER_COLORS, PLAYER_HEX, PLAYER_NAMES, showPicker, toast } from "../kit/ui";
import {
  aiInput, alive, Arena, beltDir, BOT_SPEED, createGame, CRATE, CRYSTAL_COUNT, cx, cy, F_ICE, F_TELE, FLAME_TIME, FUSE, Game, GameEvent, H,
  markCrystalCrates, movePlayer, PILLAR, placeBomb, playerCell, Power, shrinkEnd, tick, W,
} from "./rules";
import { Stage, STAGES, Theme } from "./stages";
import "./style.css";

type Mode = { humans: number; total: number; rush?: boolean; ladder?: boolean };
type Look = { sky: [string, string]; floor: [string, string]; base: number; wall: number; pillar: number; crate: [string, string]; accent: string };

const LOOKS: Record<Theme, Look> = {
  meadow: { sky: ["#7dd3fc", "#14532d"], floor: ["#5dbb4f", "#4fae43"], base: 0x3f6212, wall: 0x94a3b8, pillar: 0x64748b, crate: ["#c98a3d", "#7c4a1a"], accent: "#16a34a" },
  hedge: { sky: ["#a7f3d0", "#064e3b"], floor: ["#86c96f", "#75ba5f"], base: 0x14532d, wall: 0x166534, pillar: 0x15803d, crate: ["#d6a04a", "#7c4a1a"], accent: "#0f766e" },
  frost: { sky: ["#bae6fd", "#1e3a8a"], floor: ["#f1f5f9", "#dbe7f3"], base: 0x1e40af, wall: 0x93c5fd, pillar: 0x60a5fa, crate: ["#8ecae6", "#2f6690"], accent: "#0284c7" },
  factory: { sky: ["#fcd34d", "#451a03"], floor: ["#a8adb7", "#979da8"], base: 0x374151, wall: 0x52525b, pillar: 0x3f3f46, crate: ["#e08a1e", "#78350f"], accent: "#b45309" },
  lab: { sky: ["#c4b5fd", "#1e1b4b"], floor: ["#eceef2", "#d9dce3"], base: 0x312e81, wall: 0x6366f1, pillar: 0x4338ca, crate: ["#a78bfa", "#4c1d95"], accent: "#6d28d9" },
  ruins: { sky: ["#fde68a", "#57534e"], floor: ["#d6c49a", "#c9b588"], base: 0x57534e, wall: 0xa8a29e, pillar: 0x78716c, crate: ["#b08968", "#5c4033"], accent: "#92400e" },
  forge: { sky: ["#fb923c", "#450a0a"], floor: ["#6b6460", "#5c5551"], base: 0x450a0a, wall: 0x7f1d1d, pillar: 0x292524, crate: ["#ef4444", "#7f1d1d"], accent: "#b91c1c" },
  storm: { sky: ["#94a3b8", "#0f172a"], floor: ["#e2ecfb", "#cddcf5"], base: 0x0f172a, wall: 0x475569, pillar: 0x334155, crate: ["#e2e8f0", "#64748b"], accent: "#334155" },
};
/** Crystal Rush keeps the classic mine: no hazards, no sudden death. */
const MINE: Stage = { id: "mine", name: "Crystal Mine", blurb: "", theme: "ruins", difficulty: 1, bots: 0, skill: 0, shrinkAt: 0, shrinkStep: 0 };

const POWER_ICON: Record<Power, string> = { bomb: "💣", fire: "🔥", speed: "👟", kick: "🥾", pierce: "⚡", shield: "🛡️" };
const POWER_BG: Record<Power, string> = { bomb: "#7c3aed", fire: "#dc2626", speed: "#0284c7", kick: "#ca8a04", pierce: "#ea580c", shield: "#0891b2" };
const POWER_TIP: Record<Power, string> = {
  bomb: "💣 One more bomb at a time",
  fire: "🔥 Longer flames",
  speed: "👟 Faster feet",
  kick: "🥾 Kick: walk into a bomb to slide it away",
  pierce: "⚡ Pierce: flames burn through crates",
  shield: "🛡️ Shield: survive one blast",
};

const wx = (x: number): number => x - (W - 1) / 2;
const wz = (y: number): number => y - (H - 1) / 2;
const stars = (n: number): string => `${"★".repeat(n)}<span class="bb-dim">${"★".repeat(3 - n)}</span>`;
const pips = (n: number): string => `${"●".repeat(n)}<span class="bb-dim">${"●".repeat(5 - n)}</span>`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function canvasTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 128, h = w): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function start(onExit: () => void): () => void {
  const shell = startShell("#123018");
  const { root, renderer } = shell;
  root.classList.add("bombs-root");
  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  addLights(scene, { shadowSize: 10, hemiGround: 0x2f4f2f });

  // ---------------------------------------------------------------- shared geometry and materials
  const wallGeo = new THREE.BoxGeometry(1, 0.9, 1);
  const pillarGeo = new THREE.BoxGeometry(0.92, 0.9, 0.92);
  const crateGeo = new THREE.BoxGeometry(0.86, 0.8, 0.86);
  const bombGeo = new THREE.SphereGeometry(0.32, 20, 14);
  const bombMat = mat(0x111827, { roughness: 0.25, metalness: 0.3 });
  const pierceMat = mat(0x7c2d12, { roughness: 0.25, metalness: 0.3, emissive: 0xea580c, emissiveIntensity: 0.5 });
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const fuseGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8);
  const fuseMat = mat(0x92400e);
  const sparkGeo = new THREE.SphereGeometry(0.07, 8, 6);
  const powerGeo = new THREE.CircleGeometry(0.36, 28);
  const powerMat = Object.fromEntries(
    (Object.keys(POWER_ICON) as Power[]).map((pw) => [
      pw,
      new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        map: canvasTexture((g, s) => {
          g.fillStyle = POWER_BG[pw];
          g.beginPath();
          g.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = "#ffffff";
          g.lineWidth = s * 0.06;
          g.stroke();
          g.font = `${Math.round(s * 0.56)}px system-ui, 'Apple Color Emoji', sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(POWER_ICON[pw], s / 2, s / 2 + s * 0.03);
        }),
      }),
    ])
  ) as Record<Power, THREE.MeshBasicMaterial>;
  const crystalGeo = new THREE.OctahedronGeometry(0.35);
  const crystalMat = mat(0x82faff, { metalness: 0.4, emissive: 0x15949f });
  const ringGeo = new THREE.RingGeometry(0.72, 1, 40);
  const portalGeo = new THREE.TorusGeometry(0.33, 0.06, 8, 24);
  const portalMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });
  const bubbleGeo = new THREE.SphereGeometry(0.5, 18, 12);
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.3, depthWrite: false });

  const makeBomber = (color: number): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.24, 6, 16), mat(color, { roughness: 0.4 }));
    body.position.y = 0.38;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), mat(0xfff1e6, { roughness: 0.5 }));
    head.position.y = 0.78;
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(color, { roughness: 0.35 }));
    hat.position.y = 0.8;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), mat(0xfacc15, { emissive: 0xfacc15, emissiveIntensity: 0.6 }));
    ball.position.y = 1.1;
    const eyeM = mat(0x111111);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), eyeM);
      e.position.set(s * 0.09, 0.78, 0.21);
      g.add(e);
    }
    g.add(body, head, hat, ball);
    shadowed(g, true, false);
    const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
    bubble.position.y = 0.55;
    bubble.name = "bubble";
    bubble.visible = false;
    g.add(bubble);
    return g;
  };

  // ---------------------------------------------------------------- effects: one instanced mesh each
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const col = new THREE.Color();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
  const SPIN_AXIS = new THREE.Vector3(0.6, 0.5, 0.6).normalize();

  const P_MAX = 220;
  const partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), new THREE.MeshBasicMaterial(), P_MAX);
  partMesh.frustumCulled = false;
  const parts = Array.from({ length: P_MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, grav: 0, spin: 0 }));
  for (let i = 0; i < P_MAX; i++) {
    partMesh.setMatrixAt(i, HIDE);
    partMesh.setColorAt(i, col.set(0xffffff));
  }
  scene.add(partMesh);
  let partNext = 0;
  /** A burst of little cubes: debris, sparks, dust, sparkle. */
  const burst = (x: number, y: number, z: number, color: number, n: number, o: { speed?: number; up?: number; size?: number; life?: number; grav?: number } = {}): void => {
    for (let i = 0; i < n; i++) {
      const p = parts[partNext];
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 2.5) * (0.4 + Math.random() * 0.6);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: (o.up ?? 3) * (0.5 + Math.random() * 0.5), life: 0, max: (o.life ?? 0.6) * (0.7 + Math.random() * 0.3), size: o.size ?? 1, grav: o.grav ?? 12, spin: Math.random() * 6 });
      partMesh.setColorAt(partNext, col.set(color));
      partNext = (partNext + 1) % P_MAX;
    }
    if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  };

  const F_MAX = 96;
  const flameMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.6, 0.9), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 }), F_MAX);
  flameMesh.frustumCulled = false;
  flameMesh.count = 0;
  flameMesh.setColorAt(0, col.set(0xffffff));
  scene.add(flameMesh);
  let flames: { cell: number; life: number; delay: number }[] = [];

  const rings = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff7d6, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    m.userData = { t: 1, size: 1 };
    scene.add(m);
    return m;
  });
  let ringNext = 0;
  /** A flat ring that races outward: the blast shockwave, or a pickup pop. */
  const shockwave = (x: number, z: number, size: number, color = 0xfff7d6): void => {
    const m = rings[ringNext];
    ringNext = (ringNext + 1) % rings.length;
    m.position.set(x, 0.06, z);
    m.userData = { t: 0, size };
    (m.material as THREE.MeshBasicMaterial).color.set(color);
    m.visible = true;
  };

  // ---------------------------------------------------------------- arena (rebuilt per stage) and round objects
  const arenaGroup = new THREE.Group();
  const roundGroup = new THREE.Group();
  scene.add(arenaGroup, roundGroup);
  let stage: Stage = STAGES[0];
  let look: Look = LOOKS.meadow;
  let crateMat: THREE.MeshStandardMaterial | null = null;
  let crateMesh: THREE.InstancedMesh | null = null;
  let crateSlot = new Map<number, number>();
  let blockMesh: THREE.InstancedMesh | null = null;
  let falling: { k: number; cell: number; t: number; hit?: boolean }[] = [];
  let portals = new Map<number, THREE.Mesh>();
  let bombMeshes = new Map<number, THREE.Group>();
  let powerMeshes = new Map<number, THREE.Mesh>();
  let bombers: THREE.Group[] = [];
  const dying: { m: THREE.Object3D; t: number; vy: number }[] = [];
  const crystals = new Map<number, THREE.Mesh>();

  const clearGroup = (g: THREE.Group, materials: boolean): void => {
    for (const c of [...g.children]) {
      g.remove(c);
      if (!materials) continue;
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const x of Array.isArray(m) ? m : m ? [m] : []) {
          (x as THREE.MeshStandardMaterial).map?.dispose();
          x.dispose();
        }
      });
    }
  };

  /** Floor, walls and fixed pillars for the stage, painted in its theme. Hazard tiles are drawn onto the floor. */
  const buildArena = (g: Game): void => {
    clearGroup(arenaGroup, true);
    look = LOOKS[stage.theme];
    if (scene.background instanceof THREE.Texture) scene.background.dispose();
    scene.background = gradientTexture(look.sky[0], look.sky[1]);
    const C = 48;
    const floorTex = canvasTexture((c) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const f = g.floor[y * W + x];
        const px = x * C;
        const py = y * C;
        c.fillStyle = look.floor[(x + y) % 2];
        c.fillRect(px, py, C, C);
        const belt = beltDir(f);
        if (f === F_ICE) {
          c.fillStyle = (x + y) % 2 ? "#a5e4ff" : "#8fd8fb";
          c.fillRect(px, py, C, C);
          c.strokeStyle = "rgba(255,255,255,.8)";
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(px + 8, py + 30);
          c.lineTo(px + 22, py + 10);
          c.moveTo(px + 24, py + 38);
          c.lineTo(px + 40, py + 16);
          c.stroke();
        } else if (belt) {
          c.fillStyle = "#1f2937";
          c.fillRect(px + 2, py + 2, C - 4, C - 4);
          c.save();
          c.translate(px + C / 2, py + C / 2);
          c.rotate(Math.atan2(belt[1], belt[0]));
          c.strokeStyle = "#fbbf24";
          c.lineWidth = 5;
          c.lineJoin = "round";
          for (const o of [-12, 4]) {
            c.beginPath();
            c.moveTo(o - 4, -11);
            c.lineTo(o + 8, 0);
            c.lineTo(o - 4, 11);
            c.stroke();
          }
          c.restore();
        } else if (f === F_TELE) {
          const r = c.createRadialGradient(px + C / 2, py + C / 2, 2, px + C / 2, py + C / 2, C / 2);
          r.addColorStop(0, "#faf5ff");
          r.addColorStop(0.5, "#a855f7");
          r.addColorStop(1, "#3b0764");
          c.fillStyle = r;
          c.beginPath();
          c.arc(px + C / 2, py + C / 2, C / 2 - 3, 0, Math.PI * 2);
          c.fill();
        }
      }
    }, W * C, H * C);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + 2.4, 0.6, H + 2.4), mat(look.base));
    base.position.y = -0.31;
    base.receiveShadow = true;
    arenaGroup.add(floor, base);
    const instanced = (geo: THREE.BufferGeometry, color: number, spots: [number, number][]): void => {
      if (!spots.length) return;
      const inst = new THREE.InstancedMesh(geo, mat(color, { roughness: 0.7 }), spots.length);
      spots.forEach(([x, y], k) => inst.setMatrixAt(k, m4.makeTranslation(wx(x), 0.45, wz(y))));
      arenaGroup.add(shadowed(inst));
    };
    const walls: [number, number][] = [];
    for (let x = -1; x <= W; x++) walls.push([x, -1], [x, H]);
    for (let y = 0; y < H; y++) walls.push([-1, y], [W, y]);
    instanced(wallGeo, look.wall, walls);
    const pillars: [number, number][] = [];
    for (let i = 0; i < W * H; i++) if (g.cells[i] === PILLAR) pillars.push([cx(i), cy(i)]);
    instanced(pillarGeo, look.pillar, pillars);
    crateMat?.map?.dispose();
    crateMat?.dispose();
    crateMat = new THREE.MeshStandardMaterial({
      roughness: 0.8,
      map: canvasTexture((c, s) => {
        c.fillStyle = look.crate[0];
        c.fillRect(0, 0, s, s);
        c.strokeStyle = look.crate[1];
        c.lineWidth = s * 0.09;
        c.strokeRect(s * 0.05, s * 0.05, s * 0.9, s * 0.9);
        c.beginPath();
        c.moveTo(s * 0.1, s * 0.1);
        c.lineTo(s * 0.9, s * 0.9);
        c.moveTo(s * 0.9, s * 0.1);
        c.lineTo(s * 0.1, s * 0.9);
        c.stroke();
      }),
    });
  };

  const clearRound = (): void => {
    for (const b of bombers) {
      b.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m.name === "bubble") return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    }
    bombers = [];
    clearGroup(roundGroup, false);
    crateMesh?.dispose();
    blockMesh?.dispose();
    (blockMesh?.material as THREE.Material | undefined)?.dispose();
    crateMesh = blockMesh = null;
    crateSlot = new Map();
    portals = new Map();
    bombMeshes = new Map();
    powerMeshes = new Map();
    falling = [];
    flames = [];
    flameMesh.count = 0;
    dying.length = 0;
    crystals.clear();
  };

  // ---------------------------------------------------------------- camera
  const camBase = new THREE.Vector3();
  let shake = 0;
  let freeze = 0;
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    // Leave room at the sides for touch controls and at the top for the score chips.
    const needW = W + 2.6 + (shell.desktop ? 0 : 7);
    const needH = H + 2.6 + 4.4; // chips above, the kit chip below
    const vFov = (camera.fov * Math.PI) / 180;
    const d = Math.max(needH / 2 / Math.tan(vFov / 2), needW / 2 / (Math.tan(vFov / 2) * camera.aspect));
    const elev = (70 * Math.PI) / 180;
    camBase.set(0, Math.sin(elev) * d, Math.cos(elev) * d - 0.2);
    camera.position.copy(camBase);
    camera.lookAt(0, 0, -0.2);
    camera.updateProjectionMatrix();
  });

  // ---------------------------------------------------------------- state and controls
  let mode: Mode = { humans: 1, total: 2, ladder: true };
  let game: Game = createGame(2, 1, stage);
  const dailySeed = Math.floor(Date.now() / 86400000);
  const wins = [0, 0, 0, 0];
  let winsNeeded = 3;
  let phase: "pick" | "countdown" | "play" | "roundover" | "over" = "pick";
  let countdown = 0;
  let roundTime = 0;
  let tipTimer = 0;
  let matchId = 0;
  const rng = mulberry32(Date.now() & 0xffff);
  let confetti: Confetti | null = null;
  let sticks: Joystick[] = [];
  let bombBtns: PadButton[] = [];
  const edgeTop = "max(10px, env(safe-area-inset-top))";
  const board = hud(root, { left: "50%", top: edgeTop }, true);
  const info = hud(root, { right: "max(10px, env(safe-area-inset-right))", top: edgeTop });
  const foot = hud(root, { left: "50%", bottom: "max(10px, env(safe-area-inset-bottom))" }, true);
  const chip = (h: ReturnType<typeof hud>, id: string, html: string, color?: string): void => {
    h.set(id, html, color);
    for (const c of h.el.children) (c as HTMLElement).style.display = (c as HTMLElement).innerHTML ? "" : "none";
  };
  info.el.classList.add("bb-info");
  foot.el.classList.add("bb-foot");
  // Chips are made once, in a fixed order, so each keeps its place.
  for (const id of ["s", "t"]) chip(info, id, "");
  for (const id of ["kit", "tip", "keys"]) chip(foot, id, "");
  const timeChip = info.el.children[1] as HTMLElement;
  (foot.el.children[2] as HTMLElement).classList.add("bb-hint");

  const name = (p: number): string => (p < mode.humans ? PLAYER_NAMES[p] : `${PLAYER_NAMES[p]} 🤖`);
  const kit = (p: number): string => {
    const pl = game.players[p];
    if (!pl) return "";
    const fast = Math.round((pl.speed - 3.4) / 0.55);
    return `💣${pl.maxBombs} 🔥${pl.range}${fast > 0 ? ` 👟${fast}` : ""}${pl.kick ? " 🥾" : ""}${pl.pierce ? " ⚡" : ""}${pl.shield ? " 🛡️" : ""}`;
  };
  const renderBoard = (): void => {
    if (mode.rush) {
      for (let p = 0; p < 4; p++) board.set(`p${p}`, "");
      chip(board, "crystals", `◆ ${CRYSTAL_COUNT - crystals.size}/${CRYSTAL_COUNT} · ${Math.floor(roundTime)}s`, "#78e6e3");
    } else {
      board.set("crystals", "");
      for (let p = 0; p < 4; p++) {
        if (p >= mode.total) {
          chip(board, `p${p}`, "");
          continue;
        }
        const dead = phase !== "pick" && !game.players[p]?.alive;
        const score = `${"★".repeat(wins[p])}<span class="bb-dim">${"★".repeat(Math.max(0, winsNeeded - wins[p]))}</span>`;
        const who = mode.total > 2 ? (p < mode.humans ? PLAYER_NAMES[p] : "🤖") : name(p);
        chip(board, `p${p}`, `<span style="color:${PLAYER_COLORS[p]}">●</span> ${who} ${score}${dead ? " 💥" : ""}`, PLAYER_COLORS[p]);
      }
    }
    if (mode.humans === 1) chip(foot, "kit", kit(0), PLAYER_COLORS[0]);
    else chip(foot, "kit", Array.from({ length: mode.humans }, (_, p) => `<span style="color:${PLAYER_COLORS[p]}">●</span> ${kit(p)}`).join(" &nbsp; "));
  };
  const renderInfo = (): void => {
    if (mode.rush || !game.shrink) {
      chip(info, "t", "");
      return;
    }
    const left = game.shrink.at - game.time;
    chip(info, "t", left > 0 ? `⏳ ${clock(left + 0.99)}` : "🔥 Sudden death", left > 10 ? "rgba(255,255,255,.22)" : "#f87171");
    timeChip.classList.toggle("bb-danger", left <= 10);
  };

  const buildControls = (): void => {
    sticks.forEach((s) => s.dispose());
    bombBtns.forEach((b) => b.dispose());
    sticks = [];
    bombBtns = [];
    chip(
      foot,
      "keys",
      !shell.desktop
        ? ""
        : mode.humans === 1
          ? "W A S D move · Space bomb"
          : `Red WASD+Space · Blue arrows+Enter${mode.humans > 2 ? ` · Green IJKL+O · Yellow numpad 8456+0` : ""}`
    );
    if (shell.desktop) return;
    const edge = "max(14px, env(safe-area-inset-left))";
    const layouts: { stick: Record<string, string>; bomb: Record<string, string> }[] =
      mode.humans === 1
        ? [{ stick: { left: edge, bottom: "16px" }, bomb: { right: edge, bottom: "22px" } }]
        : [
            { stick: { left: edge, bottom: "14px" }, bomb: { left: edge, bottom: "calc(14px + 26vmin)" } },
            { stick: { right: edge, bottom: "14px" }, bomb: { right: edge, bottom: "calc(14px + 26vmin)" } },
            { stick: { left: edge, top: "64px" }, bomb: { left: "calc(14px + 22vmin)", top: "64px" } },
            { stick: { right: edge, top: "64px" }, bomb: { right: "calc(14px + 22vmin)", top: "64px" } },
          ];
    for (let p = 0; p < mode.humans; p++) {
      const l = layouts[p];
      sticks.push(addJoystick(root, l.stick, PLAYER_COLORS[p], mode.humans > 2 ? 1.05 : 1.25));
      bombBtns.push(addPadButton(root, l.bomb, "💣", PLAYER_COLORS[p], mode.humans > 2 ? 0.9 : 1.05));
    }
  };

  const newRound = (): void => {
    clearRound();
    const arena: Arena = mode.rush ? {} : stage;
    game = createGame(mode.total, mode.rush ? dailySeed : Math.floor(rng() * 1e9), arena);
    for (let p = mode.humans; p < mode.total; p++) game.players[p].speed = BOT_SPEED[stage.skill];
    buildArena(game);
    if (mode.rush) {
      for (const cell of markCrystalCrates(game)) {
        const crystal = new THREE.Mesh(crystalGeo, crystalMat);
        crystal.position.set(wx(cx(cell)), 1.1, wz(cy(cell)));
        roundGroup.add(crystal);
        crystals.set(cell, crystal);
      }
    }
    const crateCells: number[] = [];
    for (let i = 0; i < W * H; i++) if (game.cells[i] === CRATE) crateCells.push(i);
    if (crateCells.length) {
      crateMesh = new THREE.InstancedMesh(crateGeo, crateMat!, crateCells.length);
      crateCells.forEach((c, k) => {
        crateSlot.set(c, k);
        crateMesh!.setMatrixAt(k, m4.makeTranslation(wx(cx(c)), 0.4, wz(cy(c))));
      });
      roundGroup.add(shadowed(crateMesh));
    }
    if (game.shrink) {
      blockMesh = new THREE.InstancedMesh(wallGeo, mat(look.wall, { roughness: 0.7 }), game.shrink.order.length);
      blockMesh.count = 0;
      blockMesh.frustumCulled = false;
      roundGroup.add(shadowed(blockMesh));
    }
    for (const cell of game.teles.keys()) {
      const m = new THREE.Mesh(portalGeo, portalMat);
      m.rotation.x = Math.PI / 2;
      m.position.set(wx(cx(cell)), 0.12, wz(cy(cell)));
      roundGroup.add(m);
      portals.set(cell, m);
    }
    bombers = game.players.map((p) => {
      const m = makeBomber(PLAYER_HEX[p.id]);
      m.position.set(wx(p.x), 0, wz(p.y));
      roundGroup.add(m);
      return m;
    });
    roundTime = 0;
    phase = "countdown";
    countdown = 2.4;
    renderBoard();
    renderInfo();
    const id = matchId;
    const beep = (text: string, at: number): void => {
      window.setTimeout(() => {
        if (phase !== "countdown" || id !== matchId) return;
        toast(root, text, 500);
        gameAudio.playNote(440);
      }, at);
    };
    beep("3", 0);
    beep("2", 800);
    beep("1", 1600);
  };

  const startMatch = (): void => {
    matchId++;
    wins.fill(0);
    winsNeeded = mode.ladder ? 2 : 3;
    confetti?.dispose();
    confetti = null;
    buildControls();
    // With three or four score chips there is no room for the arena name as well.
    const title = mode.rush ? "💎 Crystal Rush" : `${mode.ladder ? `Stage ${STAGES.indexOf(stage) + 1} · ` : ""}${stage.name}`;
    chip(info, "s", mode.total > 2 ? "" : title);
    newRound();
  };

  /** A glass card with a few buttons. Resolves with the index of the button pressed. */
  const card = (html: string, buttons: { label: string; color: string }[]): Promise<number> =>
    new Promise((resolve) => {
      const scrim = el("div", "ar-scrim", "", root);
      const c = el("div", "ar-card bb-result", html, scrim);
      c.dataset.scroll = "1";
      const grid = el("div", "ar-grid", "", c);
      buttons.forEach((b, i) => {
        const btn = el("button", "ar-btn", b.label, grid);
        btn.style.background = b.color;
        btn.addEventListener("click", () => {
          scrim.remove();
          resolve(i);
        });
      });
    });

  const pickStage = async (): Promise<void> => {
    const next = STAGES.findIndex((s) => !getBest(`bombs-stage-${s.id}`));
    stage = await showPicker<Stage>(root, {
      title: mode.ladder ? "Stage Ladder 🪜" : "Pick an arena",
      subtitle: mode.ladder ? "Beat the computers: first to 2 rounds wins the stage.\nLose no rounds for 3 stars. When the clock runs out the walls close in!" : "First to 3 rounds wins. When the clock runs out the walls close in!",
      options: STAGES.map((s, i) => {
        const best = getBest(`bombs-stage-${s.id}`);
        return {
          label: `${i + 1} · ${s.name}${mode.ladder && i === next ? " ▶" : ""}`,
          sub: `<span class="bb-pips">${pips(s.difficulty)}</span>${mode.ladder ? ` &nbsp;<span class="bb-medal">${best ? stars(best) : "new"}</span>` : ""}<br>${s.blurb}`,
          color: LOOKS[s.theme].accent,
          value: s,
        };
      }),
    });
  };

  const choose = async (): Promise<void> => {
    phase = "pick";
    mode = await showPicker<Mode>(root, {
      title: "Bomb Blast 💣",
      subtitle: shell.desktop
        ? "Drop bombs to break crates and catch the others in the blast!\nRed: W A S D + Space · Blue: arrows + Enter · Green: I J K L + O · Yellow: numpad 8 4 5 6 + 0"
        : "Drop bombs to break crates and catch the others in the blast!\nLast one standing wins the round.",
      options: [
        { label: "🪜 Stage Ladder", sub: `1 player · ${STAGES.length} arenas · earn stars`, color: "#16a34a", value: { humans: 1, total: 2, ladder: true } },
        { label: "💎 Crystal Rush", sub: "Solo daily maze · collect 5 crystals", color: "#167878", value: { humans: 1, total: 1, rush: true } },
        { label: "👫 2 players", sub: "same iPad", color: "#0369a1", value: { humans: 2, total: 2 } },
        { label: "👫 2 players + 2 🤖", sub: "same iPad", color: "#ea580c", value: { humans: 2, total: 4 } },
        { label: "👨‍👩‍👧‍👦 4 players", sub: "same iPad", color: "#db2777", value: { humans: 4, total: 4 } },
      ],
    });
    gameAudio.unlock();
    gameAudio.startMusic();
    if (mode.rush) {
      stage = MINE;
      await showPicker(root, { title: "Crystal Rush", subtitle: "Break the five marked crates, step clear of the flash, then walk over each crystal. The maze changes every day.", options: [
        { label: "Enter the mine", sub: shell.desktop ? "WASD to move · Space to drop" : "Stick to move · tap the bomb", color: "#167878", value: true },
      ] });
    } else {
      await pickStage();
      if (mode.ladder) mode = { ...mode, total: 1 + stage.bots };
    }
    startMatch();
  };

  const again = (): void => {
    gameAudio.startMusic();
    startMatch();
  };

  const finishMatch = async (winner: number): Promise<void> => {
    phase = "over";
    gameAudio.stopMusic();
    const human = winner < mode.humans;
    if (human) {
      gameAudio.coin();
      confetti = new Confetti(scene, new THREE.Vector3(wx(game.players[winner].x), 0, wz(game.players[winner].y)), 7);
    }
    const scores = game.players.map((p) => `<span style="color:${PLAYER_COLORS[p.id]}">●</span> ${name(p.id)} ${wins[p.id]}`).join(" &nbsp;·&nbsp; ");
    if (!mode.ladder) {
      const c = await card(`<h2>${human ? `${PLAYER_NAMES[winner]} wins! 🎉` : `${PLAYER_NAMES[winner]} (computer) wins`}</h2><p>${stage.name}</p><p>${scores}</p>`, [
        { label: "↻ Play again", color: "#16a34a" },
        { label: "Change arena", color: "#0369a1" },
        { label: "Menu", color: "#6d5dfc" },
      ]);
      if (c === 2) return onExit();
      if (c === 1) await pickStage();
      return again();
    }
    const i = STAGES.indexOf(stage);
    const key = `bombs-stage-${stage.id}`;
    if (human) {
      const lost = wins.reduce((a, b) => a + b, 0) - wins[0];
      const got = lost === 0 ? 3 : lost === 1 ? 2 : 1;
      const record = saveBest(key, got);
      const last = i === STAGES.length - 1;
      const c = await card(
        `<h2>${last ? "Ladder complete! 🏆" : "Stage clear!"}</h2><div class="bb-stars">${stars(got)}</div><p>Stage ${i + 1} · ${stage.name}${record ? " · New best!" : ` · Best ${"★".repeat(getBest(key))}`}</p><p>${got === 3 ? "Flawless: no rounds lost." : "Lose no rounds for 3 stars."}</p>`,
        [{ label: last ? "↻ Play again" : "Next stage ▶", color: "#16a34a" }, ...(last ? [] : [{ label: "↻ Replay", color: "#0369a1" }]), { label: "Stages", color: "#6d5dfc" }]
      );
      if (c === 0 && !last) {
        stage = STAGES[i + 1];
        mode = { ...mode, total: 1 + stage.bots };
      } else if (c === (last ? 1 : 2)) {
        await pickStage();
        mode = { ...mode, total: 1 + stage.bots };
      }
      return again();
    }
    const best = getBest(key);
    const c = await card(`<h2>Knocked out!</h2><p>Stage ${i + 1} · ${stage.name}${best ? ` · Best ${"★".repeat(best)}` : ""}</p><p>${scores}</p><p>Tip: drop a bomb, then hide round a corner.</p>`, [
      { label: "↻ Try again", color: "#16a34a" },
      { label: "Stages", color: "#6d5dfc" },
    ]);
    if (c === 1) {
      await pickStage();
      mode = { ...mode, total: 1 + stage.bots };
    }
    again();
  };

  const endRound = (): void => {
    if (phase !== "roundover") return;
    const left = alive(game);
    const winner = left.length === 1 ? left[0] : -1;
    if (winner >= 0) wins[winner] += 1;
    renderBoard();
    if (winner >= 0) toast(root, `${name(winner)} wins the round!`, 1200, PLAYER_COLORS[winner]);
    else toast(root, "Draw!", 1000);
    const id = matchId;
    window.setTimeout(() => {
      if (phase !== "roundover" || id !== matchId) return;
      if (winner >= 0 && wins[winner] >= winsNeeded) void finishMatch(winner);
      else newRound();
    }, 1700);
  };

  // ---------------------------------------------------------------- frame loop
  shell.onFrame((dt, t) => {
    if (phase === "countdown") {
      countdown -= dt;
      if (countdown <= 0) {
        phase = "play";
        toast(root, "GO!", 500, "#facc15");
        gameAudio.playNote(880);
      }
    }
    freeze = Math.max(0, freeze - dt);
    if ((phase === "play" || phase === "roundover") && freeze <= 0) {
      roundTime += dt;
      // humans
      for (let p = 0; p < mode.humans; p++) {
        let v = keyVec(keys, p);
        const s = sticks[p]?.vec();
        if (s && (s.x || s.y)) v = { x: Math.abs(s.x) > 0.35 ? Math.sign(s.x) : 0, y: Math.abs(s.y) > 0.35 ? Math.sign(s.y) : 0 };
        const wantBomb = keys.pressed(KEYMAPS[p].act) || (bombBtns[p]?.pressed() ?? false);
        if (wantBomb && phase === "play" && placeBomb(game, p)) gameAudio.jump();
        handle(movePlayer(game, p, v.x, v.y, dt));
      }
      // computers
      for (let p = mode.humans; p < mode.total; p++) {
        const a = aiInput(game, p, rng, stage.skill);
        if (a.bomb && phase === "play" && placeBomb(game, p)) gameAudio.jump();
        handle(movePlayer(game, p, a.dx, a.dy, dt, true));
      }
      handle(tick(game, dt));
      renderInfo();
      if (mode.rush && phase === "play") {
        const player = game.players[0];
        const cell = playerCell(player);
        const gem = crystals.get(cell);
        if (player.alive && gem && game.cells[cell] !== CRATE) {
          roundGroup.remove(gem);
          crystals.delete(cell);
          gameAudio.coin();
          burst(wx(cx(cell)), 0.5, wz(cy(cell)), 0x82faff, 10, { speed: 2, up: 3, life: 0.5 });
        }
        renderBoard();
        if (!player.alive || !crystals.size) {
          phase = "over";
          gameAudio.stopMusic();
          const best = player.alive ? courseRecord(`crystal-rush-${dailySeed}`, roundTime) : null;
          const got = CRYSTAL_COUNT - crystals.size;
          void card(
            `<h2>${player.alive ? "Daily mine cleared! 💎" : "Rescue crew called"}</h2><div class="bb-stars">${"◆".repeat(got)}<span class="bb-dim">${"◆".repeat(crystals.size)}</span></div><p>${got} of ${CRYSTAL_COUNT} crystals · ${roundTime.toFixed(1)}s${best ? ` · Best ${best.toFixed(1)}s` : ""}</p>`,
            [{ label: "↻ Play again", color: "#16a34a" }, { label: "Menu", color: "#6d5dfc" }]
          ).then((c) => (c === 0 ? again() : onExit()));
        }
      } else if (!mode.rush && phase === "play" && (alive(game).length <= 1 || game.time > shrinkEnd(game) + 25)) {
        if (alive(game).length > 1) game.players.forEach((p) => (p.alive = false));
        phase = "roundover";
        // Let the last blast finish before announcing the round.
        window.setTimeout(endRound, 900);
      }
    }
    if (tipTimer > 0 && (tipTimer -= dt) <= 0) chip(foot, "tip", "");
    syncMeshes(dt, t);
    confetti?.update(dt);
    shake = Math.max(0, shake - dt * 1.8);
    camera.position.set(camBase.x + (Math.random() - 0.5) * shake, camBase.y + (Math.random() - 0.5) * shake * 0.5, camBase.z + (Math.random() - 0.5) * shake);
    renderer.render(scene, camera);
  });

  function handle(events: GameEvent[]): void {
    let booms = 0;
    for (const e of events) {
      if (e.type === "explode") {
        booms++;
        gameAudio.hit();
        const x = wx(cx(e.at));
        const z = wz(cy(e.at));
        shake = Math.min(0.7, shake + 0.1 + e.range * 0.035);
        shockwave(x, z, 1.4 + e.range * 0.7);
        burst(x, 0.4, z, 0xfde047, 10, { speed: 5, up: 4, life: 0.45, size: 0.7 });
        for (const c of e.cells) {
          // flames race outward from the bomb
          const far = Math.abs(cx(c) - cx(e.at)) + Math.abs(cy(c) - cy(e.at));
          flames.push({ cell: c, life: FLAME_TIME, delay: far * 0.025 });
        }
      } else if (e.type === "crate") {
        const k = crateSlot.get(e.cell);
        if (k !== undefined && crateMesh) {
          crateMesh.setMatrixAt(k, HIDE);
          crateMesh.instanceMatrix.needsUpdate = true;
          crateSlot.delete(e.cell);
        }
        burst(wx(cx(e.cell)), 0.4, wz(cy(e.cell)), new THREE.Color(look.crate[0]).getHex(), 7, { speed: 3, up: 4.5, size: 1.5, life: 0.7 });
        burst(wx(cx(e.cell)), 0.4, wz(cy(e.cell)), new THREE.Color(look.crate[1]).getHex(), 4, { speed: 2.4, up: 3.5, size: 1.1, life: 0.7 });
      } else if (e.type === "dead") {
        gameAudio.slash();
        freeze = 0.12; // hit-stop
        shake = Math.min(0.9, shake + 0.4);
        renderBoard();
        const m = bombers[e.player];
        if (m) {
          dying.push({ m, t: 0, vy: 7 });
          burst(m.position.x, 0.6, m.position.z, PLAYER_HEX[e.player], 14, { speed: 3.5, up: 5, size: 1.1, life: 0.8 });
        }
      } else if (e.type === "pickup") {
        gameAudio.coin();
        renderBoard();
        const m = bombers[e.player];
        if (m) {
          shockwave(m.position.x, m.position.z, 1.1, new THREE.Color(POWER_BG[e.power]).getHex());
          m.userData.pop = 1;
        }
        if (e.player < mode.humans) {
          chip(foot, "tip", POWER_TIP[e.power], POWER_BG[e.power]);
          tipTimer = 3;
        }
      } else if (e.type === "kick") {
        gameAudio.shoot();
        burst(wx(cx(e.cell)), 0.15, wz(cy(e.cell)), 0xe7e5e4, 5, { speed: 1.5, up: 1.2, life: 0.35, grav: 3 });
      } else if (e.type === "teleport") {
        gameAudio.playNote(660);
        for (const c of [e.from, e.to]) {
          burst(wx(cx(c)), 0.5, wz(cy(c)), 0xd8b4fe, 10, { speed: 2, up: 4, life: 0.5, grav: 4, size: 0.8 });
          shockwave(wx(cx(c)), wz(cy(c)), 1.2, 0xc084fc);
        }
        if (bombers[e.player]) bombers[e.player].userData.pop = 1;
      } else if (e.type === "shieldPop") {
        gameAudio.playNote(330);
        const m = bombers[e.player];
        if (m) {
          shockwave(m.position.x, m.position.z, 1.6, 0x67e8f9);
          burst(m.position.x, 0.6, m.position.z, 0x67e8f9, 12, { speed: 4, up: 3, life: 0.5, size: 0.8 });
        }
        renderBoard();
      } else if (e.type === "sudden") {
        toast(root, "Sudden death!", 1100, "#f87171");
        gameAudio.playNote(196);
      } else if (e.type === "close") {
        const k = crateSlot.get(e.cell);
        if (k !== undefined && crateMesh) {
          crateMesh.setMatrixAt(k, HIDE);
          crateMesh.instanceMatrix.needsUpdate = true;
          crateSlot.delete(e.cell);
        }
        if (blockMesh) falling.push({ k: blockMesh.count++, cell: e.cell, t: 0 });
        const portal = portals.get(e.cell);
        if (portal) portal.visible = false;
      }
    }
    if (booms >= 2) freeze = Math.max(freeze, 0.05);
  }

  function syncMeshes(dt: number, t: number): void {
    for (const [cell, gem] of crystals) {
      gem.rotation.y = t * 2.4;
      gem.position.y = (game.cells[cell] === CRATE ? 1.13 : 0.45) + Math.sin(t * 3 + cell) * 0.09;
    }
    for (const [cell, m] of portals) {
      m.visible = game.teles.has(cell);
      m.rotation.z = t * 3;
      m.position.y = 0.14 + Math.sin(t * 4 + cell) * 0.04;
    }
    // bombs: pop in with a squash, pulse faster as the fuse burns down, slide when kicked or on a belt
    const live = new Set(game.bombs.map((b) => b.id));
    for (const [id, m] of bombMeshes) {
      if (!live.has(id)) {
        roundGroup.remove(m);
        bombMeshes.delete(id);
      }
    }
    for (const b of game.bombs) {
      let m = bombMeshes.get(b.id);
      if (!m) {
        m = new THREE.Group();
        const body = new THREE.Mesh(bombGeo, b.pierce ? pierceMat : bombMat);
        body.position.y = 0.32;
        const fuse = new THREE.Mesh(fuseGeo, fuseMat);
        fuse.position.y = 0.68;
        const spark = new THREE.Mesh(sparkGeo, sparkMat);
        spark.position.y = 0.78;
        spark.name = "spark";
        m.add(shadowed(body), fuse, spark);
        m.userData.age = 0;
        roundGroup.add(m);
        bombMeshes.set(b.id, m);
      }
      m.userData.age += dt;
      const d = (b.t ?? 0) > 0 ? b.dir ?? beltDir(game.floor[b.cell]) : null;
      const f = b.t ?? 0;
      m.position.set(wx(cx(b.cell) + (d ? d[0] * f : 0)), 0, wz(cy(b.cell) + (d ? d[1] * f : 0)));
      const age = m.userData.age as number;
      const drop = age < 0.18 ? 1 + Math.sin((age / 0.18) * Math.PI) * 0.35 : 1;
      const burn = FUSE - b.timer;
      const pulse = 1 + Math.sin(t * (8 + burn * 8)) * 0.07 * (1 + burn);
      m.scale.set(pulse * drop, (pulse * (2 - drop)) * Math.min(1, age / 0.08 + 0.3), pulse * drop);
      const spark = m.getObjectByName("spark");
      if (spark) spark.scale.setScalar(0.7 + Math.random() * 0.8);
    }
    // power-ups
    for (const [cell, m] of powerMeshes) {
      if (!game.powers.has(cell)) {
        roundGroup.remove(m);
        powerMeshes.delete(cell);
      }
    }
    for (const [cell, pw] of game.powers) {
      let m = powerMeshes.get(cell);
      if (!m) {
        m = new THREE.Mesh(powerGeo, powerMat[pw]);
        m.position.set(wx(cx(cell)), 0.45, wz(cy(cell)));
        m.userData.age = 0;
        roundGroup.add(m);
        powerMeshes.set(cell, m);
      }
      m.userData.age += dt;
      const a = Math.min(1, (m.userData.age as number) / 0.25);
      m.scale.setScalar(a * (1 + (1 - a) * 0.8)); // pops out of the crate
      m.position.y = 0.45 + Math.sin(t * 3 + cell) * 0.08;
      m.lookAt(camera.position);
    }
    // flames: one instanced mesh, white-hot at first, cooling to red
    flames = flames.filter((f) => (f.delay > 0 ? ((f.delay -= dt), true) : (f.life -= dt) > 0));
    let n = 0;
    for (const f of flames) {
      if (f.delay > 0 || n >= F_MAX) continue;
      const k = f.life / FLAME_TIME;
      const s = 0.55 + 0.45 * Math.sin(k * Math.PI);
      m4.compose(v3.set(wx(cx(f.cell)), 0.3 + s * 0.2, wz(cy(f.cell))), q4.identity(), s3.set(s, 0.6 + s * 1.2, s));
      flameMesh.setMatrixAt(n, m4);
      flameMesh.setColorAt(n, col.setHSL(0.02 + 0.12 * k, 1, 0.45 + 0.4 * k * k));
      n++;
    }
    flameMesh.count = n;
    flameMesh.instanceMatrix.needsUpdate = true;
    if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true;
    // shockwave rings
    for (const r of rings) {
      if (!r.visible) continue;
      const u = (r.userData.t += dt / 0.4) as number;
      if (u >= 1) {
        r.visible = false;
        continue;
      }
      const ease = 1 - (1 - u) * (1 - u);
      r.scale.setScalar(0.2 + ease * (r.userData.size as number));
      (r.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - u);
    }
    // sudden-death blocks drop in and land with a thump
    if (blockMesh) {
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i];
        f.t += dt;
        const u = Math.min(1, f.t / 0.22);
        const squash = u >= 1 ? 1 - Math.max(0, 0.25 - (f.t - 0.22)) * 1.2 : 1;
        m4.compose(v3.set(wx(cx(f.cell)), 0.45 * squash + (1 - u * u) * 6, wz(cy(f.cell))), q4.identity(), s3.set(1, squash, 1));
        blockMesh.setMatrixAt(f.k, m4);
        if (u >= 1 && !f.hit) {
          f.hit = true;
          shake = Math.min(0.5, shake + 0.07);
          gameAudio.playNote(98);
          burst(wx(cx(f.cell)), 0.1, wz(cy(f.cell)), 0xd6d3d1, 5, { speed: 2.2, up: 1.5, life: 0.4, grav: 4 });
        }
        if (f.t > 0.5) falling.splice(i, 1);
      }
      blockMesh.instanceMatrix.needsUpdate = true;
    }
    // players: squash and stretch with each step, lean into the run
    for (const p of game.players) {
      const m = bombers[p.id];
      if (!m || !p.alive) continue;
      const x = p.x + (p.tx - p.x) * p.t;
      const y = p.y + (p.ty - p.y) * p.t;
      const hop = Math.abs(Math.sin(p.t * Math.PI));
      const onIce = game.floor[playerCell(p)] === F_ICE && p.sliding;
      m.position.set(wx(x), onIce ? 0 : hop * 0.14, wz(y));
      const target = Math.atan2(p.dir[0], p.dir[1]);
      m.rotation.y += (((target - m.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 14);
      const pop = (m.userData.pop = Math.max(0, ((m.userData.pop as number) || 0) - dt * 3.5));
      const stretch = (onIce ? 0 : hop * 0.12) + Math.sin(pop * Math.PI) * 0.3;
      m.scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5);
      const bubble = m.getObjectByName("bubble");
      if (bubble) bubble.visible = p.shield || (p.inv > 0 && Math.sin(t * 40) > 0);
      if (onIce && Math.random() < 0.3) burst(m.position.x, 0.05, m.position.z, 0xffffff, 1, { speed: 0.6, up: 0.8, life: 0.3, grav: 2, size: 0.6 });
    }
    // knocked-out players are blown into the air
    for (let i = dying.length - 1; i >= 0; i--) {
      const d = dying[i];
      d.t += dt;
      d.vy -= 16 * dt;
      d.m.position.y = Math.max(0, d.m.position.y + d.vy * dt);
      d.m.rotation.x += dt * 9;
      d.m.scale.setScalar(Math.max(0.01, 1 - Math.max(0, d.t - 0.7) * 2.5));
      if (d.t > 1.1) {
        roundGroup.remove(d.m);
        dying.splice(i, 1);
      }
    }
    // particles
    for (let i = 0; i < P_MAX; i++) {
      const p = parts[i];
      if (p.life >= p.max) continue;
      p.life += dt;
      if (p.life >= p.max) {
        partMesh.setMatrixAt(i, HIDE);
        continue;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.35; // debris bounces once or twice
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const k = p.size * (1 - (p.life / p.max) ** 2);
      m4.compose(v3.set(p.x, p.y, p.z), q4.setFromAxisAngle(SPIN_AXIS, p.spin * p.life), s3.set(k, k, k));
      partMesh.setMatrixAt(i, m4);
    }
    partMesh.instanceMatrix.needsUpdate = true;
  }

  addExitButton(root, onExit);
  buildArena(game);
  void choose();

  return () => {
    gameAudio.stopMusic();
    sticks.forEach((s) => s.dispose());
    bombBtns.forEach((b) => b.dispose());
    confetti?.dispose();
    clearRound();
    disposeScene(scene);
    for (const m of Object.values(powerMat)) {
      m.map?.dispose();
      m.dispose();
    }
    for (const g of [wallGeo, pillarGeo, crateGeo, bombGeo, fuseGeo, sparkGeo, powerGeo, crystalGeo, ringGeo, portalGeo, bubbleGeo]) g.dispose();
    for (const m of [bombMat, pierceMat, sparkMat, fuseMat, crystalMat, portalMat, bubbleMat]) m.dispose();
    crateMat?.map?.dispose();
    crateMat?.dispose();
    shell.dispose();
  };
}
