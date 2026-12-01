import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { Particles, resultCard, Shake, stars } from "../karts/juice";
import { Keys, keyVec } from "../kit/controls";
import { clamp } from "../kit/math";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { addExitButton, el, hud, PLAYER_COLORS, PLAYER_HEX, PLAYER_NAMES, showPicker, toast } from "../kit/ui";
import {
  AI_LEVELS, aiMove, ARENAS, ArenaDef, clampPaddle, collidePucks, GATE_T, gateX, goalPoints, goalWidth, LADDER, matchStars, MAX_SPEED, newRink, Paddle, PADDLE_R, pickThreat, Puck, PUCK_R,
  Rink, servePucks, stepPuck, TABLE,
} from "./physics";
import "./style.css";

const WIN = 7;
type Mode = { ai: number | null }; // ai level 0..3, or null for 2 players
const TRAIL = 10;

/**
 * World layout: table y (its length) runs along world X so it fills a landscape screen, table x runs along world Z.
 * Player 0 (Red) defends the right end, player 1 (Blue, or the computer) the left end.
 */
const toWorld = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(y, 0, x);

export function start(onExit: () => void): () => void {
  const shell = startShell("#0a0f2c");
  const { root, renderer } = shell;
  root.classList.add("hockey-root");
  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());

  const scene = new THREE.Scene();
  scene.background = gradientTexture("#1b1446", "#05060f");
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const camBase = new THREE.Vector3();
  addLights(scene, { shadowSize: 8 });
  const fx = new Particles(scene, 160);
  const shake = new Shake();

  // ---------------------------------------------------------------- table
  const L = TABLE.h;
  const W = TABLE.w;
  const table = new THREE.Group();
  const surface = new THREE.Mesh(new THREE.BoxGeometry(L, 0.3, W), mat(0x10163a, { roughness: 0.25, metalness: 0.2 }));
  surface.position.y = -0.15;
  table.add(surface);
  const legBase = new THREE.Mesh(new THREE.BoxGeometry(L + 1.2, 0.5, W + 1.2), mat(0x1e1b4b, { roughness: 0.6 }));
  legBase.position.y = -0.55;
  table.add(legBase);

  const glow = (color: number): THREE.MeshStandardMaterial => mat(color, { emissive: color, emissiveIntensity: 1.4, roughness: 0.3 });
  // rails: long sides, and short ends in two halves that slide to set the width of the goal
  const railH = 0.32;
  const railT = 0.25;
  const sideMat = glow(0x7c3aed);
  const endMats = [glow(0xef4444), glow(0x3b82f6)];
  /** endRails[player] = the two rail pieces and the dark mouth at that player's goal. */
  const endRails: { pieces: THREE.Mesh[]; mouth: THREE.Mesh }[] = [];
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(L + railT * 2, railH, railT), sideMat);
    r.position.set(0, railH / 2, s * (W / 2 + railT / 2));
    table.add(r);
    const pieces = [-1, 1].map(() => {
      const e = new THREE.Mesh(new THREE.BoxGeometry(railT, railH, 1), endMats[s > 0 ? 0 : 1]);
      e.position.set(s * (L / 2 + railT / 2), railH / 2, 0);
      table.add(e);
      return e;
    });
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 1), new THREE.MeshBasicMaterial({ color: 0x020205 }));
    mouth.position.set(s * (L / 2 + 0.3), 0.01, 0);
    table.add(mouth);
    endRails[s > 0 ? 0 : 1] = { pieces, mouth };
  }
  const setGoalWidth = (gw: number): void => {
    const seg = (W - gw) / 2;
    for (const e of endRails) {
      e.pieces.forEach((m, i) => {
        m.scale.z = seg;
        m.position.z = (i ? 1 : -1) * (gw / 2 + seg / 2);
      });
      e.mouth.scale.z = gw;
    }
  };
  // markings
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x8ba4ff, transparent: true, opacity: 0.55 });
  const centre = new THREE.Mesh(new THREE.PlaneGeometry(0.06, W), lineMat);
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.005;
  table.add(centre);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.12, 48), lineMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.005;
  table.add(ring);
  for (const s of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.46, 40, 1, s > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xef4444 : 0x3b82f6, transparent: true, opacity: 0.6 }));
    arc.rotation.x = -Math.PI / 2;
    arc.position.set(s * (L / 2), 0.006, 0);
    table.add(arc);
  }
  scene.add(shadowed(table, false, true));

  // ---------------------------------------------------------------- arena props: bumpers and gates
  const props = new THREE.Group();
  scene.add(props);
  let bumperMeshes: THREE.Mesh[] = [];
  let gateMeshes: THREE.Mesh[] = [];
  const buildProps = (arena: ArenaDef): void => {
    for (const c of [...props.children]) {
      props.remove(c);
      disposeScene(c);
    }
    bumperMeshes = arena.bumpers.map((b) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.1, 0.34, 28), glow(0xf472b6));
      m.position.copy(toWorld(b.x, b.y)).setY(0.17);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.6, b.r * 0.6, 0.36, 20), mat(0xffffff, { roughness: 0.2 }));
      m.add(cap);
      props.add(shadowed(m));
      return m;
    });
    gateMeshes = arena.gates.map((g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(GATE_T, 0.3, g.w), glow(0x22d3ee));
      props.add(shadowed(m));
      return m;
    });
  };

  // ---------------------------------------------------------------- pucks and paddles
  type PuckView = { group: THREE.Group; top: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>; trail: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[]; past: THREE.Vector3[] };
  const puckViews: PuckView[] = [0xfacc15, 0x4ade80].map((color) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(PUCK_R, PUCK_R, 0.12, 32), mat(0x111827, { roughness: 0.3 }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(PUCK_R * 0.75, PUCK_R * 0.75, 0.125, 6), glow(color));
    group.add(body, top);
    group.position.y = 0.06;
    group.userData.color = color;
    scene.add(shadowed(group));
    const trail = Array.from({ length: TRAIL }, (_, i) => {
      const t = new THREE.Mesh(new THREE.CircleGeometry(PUCK_R * (1 - i * 0.07), 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
      t.rotation.x = -Math.PI / 2;
      t.position.y = 0.01;
      scene.add(t);
      return t;
    });
    return { group, top, trail, past: [] };
  });

  const makePaddle = (color: number): THREE.Group => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(PADDLE_R, PADDLE_R * 1.02, 0.14, 40), mat(color, { roughness: 0.35, emissive: color, emissiveIntensity: 0.25 }));
    base.position.y = 0.07;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(PADDLE_R * 0.78, 0.05, 10, 40), mat(0xffffff, { roughness: 0.2 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.15;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(PADDLE_R * 0.32, PADDLE_R * 0.42, 0.42, 24), mat(color, { roughness: 0.3 }));
    knob.position.y = 0.34;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(PADDLE_R * 0.34, 20, 12), mat(color, { roughness: 0.25 }));
    cap.position.y = 0.55;
    g.add(base, rim, knob, cap);
    // A soft halo on the table shows where to put a finger.
    const halo = new THREE.Mesh(new THREE.RingGeometry(PADDLE_R * 1.15, PADDLE_R * 1.45, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.012;
    halo.name = "halo";
    shadowed(g);
    g.add(halo);
    return g;
  };
  const paddleMeshes = [makePaddle(PLAYER_HEX[0]), makePaddle(PLAYER_HEX[1])];
  paddleMeshes.forEach((m) => scene.add(m));
  const paddleSquash = [0, 0];

  // ---------------------------------------------------------------- camera fit
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    // Fit the table (with margins) from straight above.
    const needW = L + 1.6;
    const needH = W + 1.6;
    const vFov = (camera.fov * Math.PI) / 180;
    const distH = needH / 2 / Math.tan(vFov / 2);
    const distW = needW / 2 / (Math.tan(vFov / 2) * camera.aspect);
    const d = Math.max(distH, distW);
    camBase.set(0, d, d * 0.12);
    camera.position.copy(camBase);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0.15);
    camera.updateProjectionMatrix();
  });

  // ---------------------------------------------------------------- state
  let mode: Mode = { ai: 1 };
  let arena: ArenaDef = ARENAS[0];
  let rink: Rink = newRink(arena);
  /** The tournament rung being played, or null for a single match. */
  let rung: number | null = null;
  let target = WIN;
  let pucks: Puck[] = servePucks(1, 0);
  const homeY = TABLE.h / 2 - 1.1;
  const paddles: Paddle[] = [
    { x: 0, y: homeY, px: 0, py: homeY },
    { x: 0, y: -homeY, px: 0, py: -homeY },
  ];
  const targets = [{ x: 0, y: homeY }, { x: 0, y: -homeY }];
  const score = [0, 0];
  let playing = false;
  let serveIn = 0;
  /** Hit-stop: the table holds still for a few frames after a big hit or a goal. */
  let freeze = 0;
  const railGlow = [0, 0];
  let confetti: Confetti | null = null;
  let closeCard: (() => void) | null = null;
  /** ?hockeydemo in the address lets the computer play Red too (?hockeydemo=4 at 4x speed): used to check arenas end to end. */
  const demoParam = new URLSearchParams(location.search).get("hockeydemo");
  const demo = demoParam !== null;
  const simSteps = clamp(Math.round(Number(demoParam)) || 1, 1, 8);
  const timers: number[] = [];
  const later = (ms: number, fn: () => void): void => void timers.push(window.setTimeout(fn, ms));
  shell.addCleanup(() => timers.forEach((t) => window.clearTimeout(t)));

  // Scoreboards at each end, turned to face the player sitting there.
  const boards = [0, 1].map((p) => {
    const b = el("div", "ar-chip hk-board", "", root);
    Object.assign(b.style, {
      [p === 0 ? "right" : "left"]: "max(6px, env(safe-area-inset-right))",
      transform: `translateY(-50%) rotate(${p === 0 ? -90 : 90}deg)`,
      transformOrigin: "center",
      borderColor: PLAYER_COLORS[p],
      color: PLAYER_COLORS[p],
    });
    return b;
  });
  const top = hud(root, { left: "50%", top: "max(10px, env(safe-area-inset-top))" }, true);
  const flash = el("div", "hk-flash", "", root);
  const keysHint = shell.desktop ? el("div", "ar-chip hk-keys", "", root) : null;
  const playerName = (p: number): string => (p === 1 && mode.ai !== null ? "Computer" : PLAYER_NAMES[p]);
  const renderScore = (popped?: number): void => {
    boards.forEach((b, p) => {
      b.innerHTML = `<span style="color:#fff">${playerName(p)}</span><b>${score[p]}</b><span class="hk-pips">${Array.from({ length: target }, (_, i) => `<i class="${i < score[p] ? "on" : ""}"></i>`).join("")}</span>`;
      if (p === popped) {
        b.classList.remove("pop");
        void b.offsetWidth;
        b.classList.add("pop");
      }
    });
    top.set("goal", `${rung !== null ? `🏆 Match ${rung + 1}/${LADDER.length} · ` : ""}${arena.icon} ${arena.name} · first to ${target}`);
    if (keysHint) keysHint.innerHTML = mode.ai !== null ? "Red: move the <kbd>mouse</kbd> or <kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd>" : "Red: <kbd>mouse</kbd> or <kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> · Blue: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>";
  };

  const serve = (towards: 0 | 1): void => {
    pucks = servePucks(arena.pucks, towards);
    puckViews.forEach((v) => (v.past.length = 0));
    for (const [i, p] of paddles.entries()) {
      const y = i === 0 ? homeY : -homeY;
      p.x = p.px = 0;
      p.y = p.py = y;
      targets[i] = { x: 0, y };
    }
  };

  // ---------------------------------------------------------------- input: one finger per paddle
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const toTable = (cx: number, cy: number): { x: number; y: number } | null => {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.z, y: hit.x };
  };
  const owner = new Map<number, 0 | 1>();
  const canvas = renderer.domElement;
  const sideOf = (cx: number): 0 | 1 => {
    const r = canvas.getBoundingClientRect();
    return cx > r.left + r.width / 2 ? 0 : 1;
  };
  const steer = (id: number, cx: number, cy: number): void => {
    const p = owner.get(id);
    if (p === undefined) return;
    const t = toTable(cx, cy);
    if (t) targets[p] = clampPaddle(p, t.x, t.y);
  };
  const onDown = (e: PointerEvent): void => {
    gameAudio.unlock();
    const side = sideOf(e.clientX);
    if (side === 1 && mode.ai !== null) return;
    for (const [id, p] of owner) if (p === side) owner.delete(id);
    owner.set(e.pointerId, side);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    steer(e.pointerId, e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === "mouse" && !owner.has(e.pointerId)) {
      // Desktop: the mouse moves the Red paddle without holding a button.
      const t = toTable(e.clientX, e.clientY);
      if (t) targets[0] = clampPaddle(0, t.x, t.y);
      return;
    }
    steer(e.pointerId, e.clientX, e.clientY);
  };
  const onUp = (e: PointerEvent): void => {
    owner.delete(e.pointerId);
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  shell.addCleanup(() => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
  });

  // ---------------------------------------------------------------- game flow
  const startMatch = (): void => {
    if (rung !== null) {
      arena = ARENAS[LADDER[rung].arena];
      mode = { ai: LADDER[rung].level };
      target = LADDER[rung].target;
    } else target = WIN;
    rink = newRink(arena);
    buildProps(arena);
    setGoalWidth(rink.goalW);
    score[0] = score[1] = 0;
    serve(0);
    renderScore();
    confetti?.dispose();
    confetti = null;
    serveIn = 1.2;
    freeze = 0;
    playing = true;
    const run = rink;
    toast(root, rung !== null ? `${arena.icon} ${AI_LEVELS[LADDER[rung].level]}` : "Ready…", 700);
    later(900, () => {
      if (!playing || rink !== run) return;
      toast(root, "GO!", 500, "#facc15");
      gameAudio.playNote(880);
    });
  };

  const ladderStrip = (done: number, now: number): string =>
    `<div class="hk-ladder">${LADDER.map((r, i) => `<span class="${i < done ? "done" : ""}${i === now ? " now" : ""}">${i < done ? "✓" : i + 1} ${ARENAS[r.arena].icon} ${AI_LEVELS[r.level]}</span>`).join("")}</div>`;

  const matchOver = (winner: 0 | 1): void => {
    const vsAi = mode.ai !== null;
    const won = winner === 0 || !vsAi;
    const starCount = vsAi ? matchStars(score[0], score[1]) : 0;
    if (vsAi && won) saveBest(`hockey-arena-${arena.name}`, starCount);
    const menuBtn = { label: "Menu", color: "#475569", onClick: onExit };
    const pickBtn = { label: "Change arena", color: "#6d5dfc", onClick: () => void choose() };
    const head = `<div class="hk-big"><span style="color:${PLAYER_COLORS[0]}">${score[0]}</span> – <span style="color:${PLAYER_COLORS[1]}">${score[1]}</span></div>${vsAi ? `<div class="hk-stars">${stars(starCount)}</div>` : ""}`;
    const title = won ? `${PLAYER_NAMES[winner]} wins! 🎉` : "The computer wins";
    if (rung !== null) {
      const r = rung;
      const last = r === LADDER.length - 1;
      if (won) saveBest("hockey-ladder", r + 1);
      const next = LADDER[r + 1];
      closeCard = resultCard(root, {
        title: won && last ? "🏆 Tournament champion!" : won ? `Match ${r + 1} won! 🎉` : `Knocked out in match ${r + 1}`,
        html: `${head}${ladderStrip(won ? r + 1 : r, won ? r + 1 : r)}<div class="hk-note">${won && last ? "You beat every arena, all the way up to the Champion." : won ? `Next: ${ARENAS[next.arena].icon} ${ARENAS[next.arena].name} against the ${AI_LEVELS[next.level]} computer. ${ARENAS[next.arena].blurb}.` : `${arena.icon} ${arena.name}: ${arena.blurb}. Have another go!`}</div>`,
        buttons: [
          won && !last
            ? { label: "Next match ▶", color: "#16a34a", onClick: () => (rung = r + 1, startMatch()) }
            : { label: won ? "↻ New tournament" : "↻ Try again", color: "#16a34a", onClick: () => (rung = won ? 0 : r, startMatch()) },
          pickBtn,
          menuBtn,
        ],
      });
      return;
    }
    closeCard = resultCard(root, {
      title,
      html: `${head}<div class="hk-note">${arena.icon} ${arena.name}${vsAi ? ` · ${AI_LEVELS[mode.ai!]} computer${won ? "" : " · so close, try again!"}` : " · 2 players"}</div>`,
      buttons: [{ label: "↻ Play again", color: "#16a34a", onClick: startMatch }, pickBtn, menuBtn],
    });
  };

  const choose = async (): Promise<void> => {
    playing = false;
    const back = { label: "‹ Back", color: "#475569", value: null };
    for (;;) {
      const reached = getBest("hockey-ladder");
      const m = await showPicker<Mode | "ladder">(root, {
        title: "Air Hockey 3D 🏒",
        subtitle: shell.desktop
          ? "Move the mouse (or arrow keys) for Red. 2 players: Blue uses W A S D.\nHit the puck off-centre to make it spin and curve!"
          : "Drag your paddle with one finger. Red plays on the right, Blue on the left.\nHit the puck off-centre to make it spin and curve!",
        options: [
          { label: "🏆 Tournament", sub: `5 matches, harder each time${reached ? `<br>Best: ${reached}/${LADDER.length} won` : ""}`, color: "#ca8a04", value: "ladder" },
          { label: "🌱 Easy", sub: "vs computer", color: "#16a34a", value: { ai: 0 } },
          { label: "🚀 Medium", sub: "vs computer", color: "#0284c7", value: { ai: 1 } },
          { label: "🔥 Hard", sub: "vs computer · aims its shots", color: "#ea580c", value: { ai: 2 } },
          { label: "👑 Champion", sub: "vs computer · reads rebounds", color: "#b91c1c", value: { ai: 3 } },
          { label: "👫 2 Players (same iPad)", sub: "one finger each", color: "#7c3aed", value: { ai: null } },
        ],
      });
      gameAudio.unlock();
      if (m === "ladder") {
        rung = 0;
        startMatch();
        return;
      }
      const pick = await showPicker<ArenaDef | null>(root, {
        title: "Pick an arena",
        options: [
          ...ARENAS.map((a, i) => {
            const best = getBest(`hockey-arena-${a.name}`);
            return {
              label: `${a.icon} ${a.name}`,
              sub: `${"★".repeat(a.difficulty)}${"☆".repeat(5 - a.difficulty)}<br>${a.blurb}${best ? `<br>Best win ${"⭐".repeat(best)}` : ""}`,
              color: ["#1d4ed8", "#7a436d", "#be185d", "#0e7490", "#15803d", "#6d28d9", "#b91c1c"][i] ?? "#475569",
              value: a,
            };
          }),
          back,
        ],
      });
      if (!pick) continue;
      mode = m;
      arena = pick;
      rung = null;
      startMatch();
      return;
    }
  };

  const goal = (scorer: 0 | 1, p: Puck): void => {
    const points = goalPoints(p, scorer, !!arena.banks);
    score[scorer] += points;
    renderScore(scorer);
    gameAudio.coin();
    // The goal that was scored in belongs to the other player.
    const end = toWorld(p.x, scorer === 0 ? -L / 2 : L / 2);
    fx.emit(end.x, 0.3, end.z, PLAYER_HEX[scorer], 50, { speed: 7, up: 6, life: 0.9, size: 0.14, vx: scorer === 0 ? 4 : -4 });
    shake.add(0.8);
    freeze = 0.12;
    railGlow[scorer === 0 ? 1 : 0] = 1;
    flash.style.transition = "none";
    flash.style.background = PLAYER_COLORS[scorer];
    flash.style.opacity = "0.28";
    void flash.offsetWidth;
    flash.style.transition = "";
    flash.style.opacity = "0";
    toast(root, points === 2 ? `Bank shot! ${playerName(scorer)} +2` : `Goal! ${playerName(scorer)}`, 700, PLAYER_COLORS[scorer]);
    if (score[scorer] >= target) {
      playing = false;
      pucks = [];
      confetti?.dispose();
      confetti = new Confetti(scene, toWorld(0, scorer === 0 ? 2.5 : -2.5), 6);
      later(900, () => matchOver(scorer));
      return;
    }
    const gw = goalWidth(arena, score[0] + score[1]);
    if (gw !== rink.goalW) {
      rink.goalW = gw;
      setGoalWidth(gw);
      if (score[0] + score[1] === 1) later(750, () => playing && toast(root, "The goals shrink! 🥅", 800, "#22d3ee"));
    }
    serve(scorer === 0 ? 1 : 0);
    serveIn = 0.9;
  };

  shell.onFrame((dt, t) => {
    // keyboard steering
    const kv = [keyVec(keys, 1), keyVec(keys, 0)]; // Red uses arrows, Blue uses WASD
    for (const p of [0, 1] as const) {
      if (p === 1 && mode.ai !== null) continue;
      const v = kv[p];
      if (v.x || v.y) targets[p] = clampPaddle(p, targets[p].x + v.y * 7 * dt, targets[p].y + v.x * 7 * dt);
    }
    freeze = Math.max(0, freeze - dt);
    for (let step = 0; step < simSteps && freeze <= 0; step++) {
      rink.time += dt;
      for (const [i, k] of paddles.entries()) {
        k.px = k.x;
        k.py = k.y;
        if (i === 1 && mode.ai !== null) {
          if (playing && serveIn <= 0 && pucks.length) {
            const m = aiMove(pickThreat(pucks), k, mode.ai, dt, paddles[0]);
            k.x = m.x;
            k.y = m.y;
          }
          continue;
        }
        if (demo && playing && serveIn <= 0 && pucks.length) {
          // The same computer, mirrored to play the bottom end.
          const m = aiMove(pickThreat(pucks.map((p) => ({ ...p, y: -p.y, vy: -p.vy }))), { x: k.x, y: -k.y, px: k.px, py: -k.py }, 1, dt, { ...paddles[1], y: -paddles[1].y });
          k.x = m.x;
          k.y = -m.y;
          continue;
        }
        // Follow the finger quickly but not instantly, so a jump across the table does not teleport through the puck.
        const tg = targets[i];
        const dx = tg.x - k.x;
        const dy = tg.y - k.y;
        const d = Math.hypot(dx, dy);
        const max = 22 * dt;
        if (d > max) {
          k.x += (dx / d) * max;
          k.y += (dy / d) * max;
        } else {
          k.x = tg.x;
          k.y = tg.y;
        }
      }
      if (!playing) continue;
      if (serveIn > 0) serveIn -= dt;
      else {
        for (const p of [...pucks]) {
          const r = stepPuck(p, paddles, dt, rink);
          const w = toWorld(p.x, p.y);
          const hard = clamp(r.impact / MAX_SPEED, 0, 1);
          if (r.hit) {
            const who = p.striker ?? 0;
            hard > 0.45 ? gameAudio.hit() : gameAudio.shoot();
            fx.emit(w.x, 0.15, w.z, PLAYER_HEX[who], 4 + Math.round(hard * 14), { speed: 2 + hard * 6, up: 2, life: 0.4, size: 0.07, vx: p.vy * 0.2, vz: p.vx * 0.2 });
            paddleSquash[who] = 0.5 + hard * 0.5;
            shake.add(hard * 0.5);
            if (hard > 0.6) freeze = 0.045;
          } else if (r.bumper !== null) {
            gameAudio.playNote(660 + r.bumper * 110);
            bumperMeshes[r.bumper].userData.pop = 1;
            fx.emit(w.x, 0.2, w.z, 0xf472b6, 12, { speed: 5, up: 2.5, life: 0.4, size: 0.08 });
            shake.add(0.2);
          } else if (r.wall && r.impact > 3) {
            gameAudio.jump();
            fx.emit(w.x, 0.15, w.z, 0xa78bfa, 3 + Math.round(hard * 8), { speed: 2 + hard * 4, up: 1.5, life: 0.3, size: 0.06 });
            if (hard > 0.5) shake.add(0.15);
          }
          if (r.goal !== null) {
            goal(r.goal, p);
            break;
          }
        }
        if (pucks.length > 1 && collidePucks(pucks)) gameAudio.shoot();
      }
    }

    // draw
    shake.update(dt);
    camera.position.set(camBase.x + shake.offset(0.12), camBase.y, camBase.z + shake.offset(0.12));
    puckViews.forEach((v, i) => {
      const p = pucks[i];
      v.group.visible = !!p;
      if (!p) {
        v.trail.forEach((tr) => (tr.material.opacity = 0));
        return;
      }
      const speed = Math.hypot(p.vx, p.vy);
      const charged = !!arena.banks && !!p.banked && p.striker !== undefined;
      const color = charged ? 0x21ecff : (v.group.userData.color as number);
      v.top.material.emissive.setHex(color);
      v.group.position.copy(toWorld(p.x, p.y)).setY(0.06);
      // Stretch along the direction of travel; pulse while waiting for the serve.
      const s = clamp(speed / MAX_SPEED, 0, 1);
      const wait = playing && serveIn > 0 ? 1 + Math.sin(t * 10) * 0.08 : 1;
      if (speed > 0.5) v.group.rotation.y = -Math.atan2(p.vx, p.vy);
      v.group.scale.set((1 + s * 0.3) * wait, 1, (1 - s * 0.18) * wait);
      v.top.rotation.y += ((p.spin ?? 0) * 1.5 + speed * 0.3) * dt;
      v.past.unshift(v.group.position.clone());
      if (v.past.length > TRAIL) v.past.pop();
      v.trail.forEach((tr, j) => {
        const q = v.past[j];
        tr.material.opacity = q ? Math.min(0.55, speed / 22) * (1 - j / TRAIL) : 0;
        if (!q) return;
        tr.material.color.setHex(color);
        tr.position.set(q.x, 0.01, q.z);
      });
    });
    paddles.forEach((k, i) => {
      const m = paddleMeshes[i];
      m.position.copy(toWorld(k.x, k.y));
      paddleSquash[i] = Math.max(0, paddleSquash[i] - dt * 5);
      const q = paddleSquash[i];
      m.scale.set(1 + q * 0.18, 1 - q * 0.3, 1 + q * 0.18);
      const halo = m.getObjectByName("halo");
      if (halo) halo.visible = !(i === 1 && mode.ai !== null) && !owner.size;
    });
    bumperMeshes.forEach((m) => {
      const pop = (m.userData.pop = Math.max(0, ((m.userData.pop as number) ?? 0) - dt * 5));
      m.scale.setScalar(1 + pop * 0.3);
      (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + pop * 3;
    });
    arena.gates.forEach((g, i) => gateMeshes[i]?.position.copy(toWorld(gateX(g, rink.time), g.y)).setY(0.15));
    railGlow.forEach((g, i) => {
      railGlow[i] = Math.max(0, g - dt * 1.6);
      endMats[i].emissiveIntensity = 1.4 + railGlow[i] * 4 * (0.6 + 0.4 * Math.sin(t * 40));
    });
    fx.update(dt);
    confetti?.update(dt);
    renderer.render(scene, camera);
  });

  addExitButton(root, onExit);
  setGoalWidth(rink.goalW);
  renderScore();
  void choose();

  return () => {
    closeCard?.();
    confetti?.dispose();
    fx.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
