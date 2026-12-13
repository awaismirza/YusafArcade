import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture } from "../kit/three";
import { addExitButton, el, hud, toast } from "../kit/ui";
import { LEVELS, WORLDS } from "./levels";
import { addPart, BOARD_H, BOARD_W, buildWorld, canPlace, grade, Kind, Level, Outcome, PARTS, pick, Placed, snap } from "./parts";
import { DT, newWorld, step, World } from "./sim";
import { Kit, makeView, PartState, starView, View } from "./views";
import "./style.css";

const STORE = "yusaf-gizmo-stars";

/** Reads saved stars. When storage is blocked every level is open for this visit. */
function loadProgress(): { stars: number[]; saved: boolean } {
  try {
    localStorage.setItem(STORE + "-probe", "1");
    localStorage.removeItem(STORE + "-probe");
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    const arr = Array.isArray(raw) ? raw : [];
    return { stars: LEVELS.map((_, i) => Math.max(0, Math.min(3, Math.floor(Number(arr[i]) || 0)))), saved: true };
  } catch {
    return { stars: LEVELS.map(() => 0), saved: false };
  }
}

const ICONS: Partial<Record<Kind, string>> = {
  ramp: `<rect x="6" y="17" width="28" height="7" rx="3" fill="#e9a65b" stroke="#7a4b22" stroke-width="2" transform="rotate(-22 20 20)"/>`,
  beam: `<rect x="2" y="17" width="36" height="6" rx="3" fill="#e9a65b" stroke="#7a4b22" stroke-width="2" transform="rotate(-22 20 20)"/>`,
  tramp: `<rect x="6" y="15" width="28" height="6" rx="3" fill="#ff5d8f" stroke="#7a1f3d" stroke-width="2"/><path d="M10 21v9M30 21v9" stroke="#39404f" stroke-width="3"/><path d="M14 11q6-7 12 0" stroke="#7a1f3d" stroke-width="2" fill="none"/>`,
  spring: `<rect x="9" y="30" width="22" height="6" rx="2" fill="#3a5ba0"/><path d="M12 28l16-4-16-4 16-4-16-4" stroke="#8d98a8" stroke-width="3" fill="none"/><rect x="10" y="6" width="20" height="5" rx="2" fill="#ef4444"/>`,
  fan: `<rect x="5" y="9" width="18" height="22" rx="5" fill="#2bb3a3"/><path d="M26 14h10M26 20h12M26 26h10" stroke="#5fb8ff" stroke-width="2.5" stroke-linecap="round"/><circle cx="14" cy="20" r="6" fill="#e8f3f2"/>`,
  belt: `<rect x="3" y="14" width="34" height="12" rx="6" fill="#2f3644"/><path d="M11 17l4 3-4 3M19 17l4 3-4 3M27 17l4 3-4 3" stroke="#ffc93c" stroke-width="2" fill="none"/>`,
  seesaw: `<path d="M20 22l-6 12h12z" fill="#39404f"/><rect x="3" y="17" width="34" height="5" rx="2" fill="#8fd16a" stroke="#3f6f2f" stroke-width="1.5" transform="rotate(-14 20 20)"/>`,
  domino: `<rect x="14" y="4" width="12" height="32" rx="3" fill="#fff6e2" stroke="#6b5b3e" stroke-width="2"/><circle cx="20" cy="13" r="2" fill="#222"/><circle cx="20" cy="27" r="2" fill="#222"/><path d="M14 20h12" stroke="#222" stroke-width="1.5"/>`,
  magnet: `<path d="M9 34V16a11 11 0 0 1 22 0v18h-7V16a4 4 0 0 0-8 0v18z" fill="#e23c3c"/><rect x="9" y="29" width="7" height="5" fill="#d5dde6"/><rect x="24" y="29" width="7" height="5" fill="#d5dde6"/>`,
  pin: `<path d="M20 4l5 22H15z" fill="#dfe6ee" stroke="#6b7280" stroke-width="1.5"/><rect x="13" y="26" width="14" height="9" rx="3" fill="#d6336c"/>`,
  portal: `<circle cx="20" cy="20" r="13" fill="#ffd8a3" stroke="#ff9f1c" stroke-width="5"/><path d="M20 12a8 8 0 1 1-8 8" stroke="#fff" stroke-width="2" fill="none"/>`,
};
const icon = (k: Kind): string => `<svg viewBox="0 0 40 40" aria-hidden="true">${ICONS[k] ?? ""}</svg>`;
const starRow = (n: number, of = 3): string => `<span class="gz-stars">${"★".repeat(n)}<i>${"★".repeat(of - n)}</i></span>`;

export function start(onExit: () => void): () => void {
  const shell = startShell("#3b2617");
  const { root, renderer } = shell;
  root.classList.add("gizmo-lab");
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = gradientTexture("#5b3a24", "#2a1a10");
  const sun = addLights(scene, { sun: 0xfff0d8, hemiSky: 0xfff4e0, hemiGround: 0x7a5a42, shadowSize: 13, at: new THREE.Vector3(BOARD_W / 2, BOARD_H / 2, 0) });
  sun.intensity = 1.9;
  sun.position.set(BOARD_W / 2 + 7, BOARD_H / 2 + 12, 14);
  sun.shadow.camera.far = 50;
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
  const kit = new Kit();
  const params = new URLSearchParams(window.location.search);

  // ---------- the workshop ----------
  const peg = kit.tex(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#d8b07f";
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(120,80,40,${0.03 + (i % 5) * 0.012})`;
      g.fillRect(0, (i * 37) % 128, 128, 1 + (i % 3));
    }
    g.fillStyle = "#7d5a38";
    for (const [x, y] of [[32, 32], [96, 32], [32, 96], [96, 96]]) {
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(30, 20);
    t.anisotropy = 4;
    return t;
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshStandardMaterial({ map: peg, roughness: 0.9 }));
  board.position.set(BOARD_W / 2, BOARD_H / 2, -0.62);
  board.receiveShadow = true;
  scene.add(board);
  const bench = new THREE.Mesh(kit.box(BOARD_W + 4, 1.4, 2.4, 0.12), kit.m(0xa86d3c, { roughness: 0.75 }));
  bench.position.set(BOARD_W / 2, -0.7, 0.2);
  bench.receiveShadow = true;
  scene.add(bench);
  const lip = new THREE.Mesh(kit.box(BOARD_W + 4.2, 0.3, 0.3, 0.1), kit.m(0x7b4a24));
  lip.position.set(BOARD_W / 2, -1.25, 1.45);
  scene.add(lip);
  for (const x of [-0.3, BOARD_W + 0.3]) {
    const post = new THREE.Mesh(kit.box(0.6, BOARD_H + 1.4, 1, 0.12), kit.m(0x8a5a32, { roughness: 0.7 }));
    post.position.set(x, BOARD_H / 2 + 0.7, 0);
    post.castShadow = post.receiveShadow = true;
    scene.add(post);
  }
  const content = new THREE.Group();
  scene.add(content);
  const ghostOk = new THREE.MeshStandardMaterial({ color: 0x7cf2a0, emissive: 0x1f6b3a, transparent: true, opacity: 0.6, depthWrite: false });
  const ghostBad = new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0x6b1f1f, transparent: true, opacity: 0.6, depthWrite: false });
  const ghostHint = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0x806000, transparent: true, opacity: 0.55, depthWrite: false });

  // ---------- particles ----------
  const PN = 140;
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), PN);
  puffs.frustumCulled = false;
  scene.add(puffs);
  const pd = Array.from({ length: PN }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 1 }));
  const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color();
  let pNext = 0;
  function burst(x: number, y: number, color: number, n: number, speed = 3, size = 1): void {
    for (let i = 0; i < n; i++) {
      const p = pd[pNext];
      pNext = (pNext + 1) % PN;
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
      Object.assign(p, { x, y, z: 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v + speed * 0.3, vz: (Math.random() - 0.3) * v * 0.5, life: 0.5 + Math.random() * 0.4, s: size * (0.6 + Math.random() * 0.8) });
      p.max = p.life;
      puffs.setColorAt(pd.indexOf(p), tmpC.setHex(color));
    }
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
  }
  burst(0, -50, 0xffffff, PN, 0);
  function updatePuffs(dt: number): void {
    pd.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 9 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
      const s = p.life > 0 ? p.s * (p.life / p.max) : 0;
      tmpM.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      puffs.setMatrixAt(i, tmpM);
    });
    puffs.instanceMatrix.needsUpdate = true;
  }

  // ---------- HTML ----------
  addExitButton(root, onExit);
  const chips = hud(root, { top: "max(10px,env(safe-area-inset-top))", left: "50%" }, true);
  chips.el.classList.add("gz-hud");
  const tray = el("div", "gz-tray", "", root);
  tray.dataset.scroll = "1";
  const ctrl = el("div", "gz-ctrl", "", root);
  const tipEl = el("div", "gz-tip", "", root);
  const banner = el("div", "gz-banner", "", root);
  const btn = (cls: string, html: string, label: string, fn: () => void): HTMLButtonElement => {
    const b = el("button", `gz-btn ${cls}`, html, ctrl);
    b.setAttribute("aria-label", label);
    b.addEventListener("click", () => {
      gameAudio.unlock();
      fn();
      b.blur();
    });
    return b;
  };
  const runBtn = btn("gz-run", "▶<small>Run</small>", "Run the machine", () => toggleRun());
  const fastBtn = btn("gz-fast", "⏩<small>Fast</small>", "Fast forward", () => {
    fast = !fast;
    fastBtn.classList.toggle("on", fast);
  });
  const undoBtn = btn("gz-undo", "↶<small>Undo</small>", "Undo", () => undo());
  const clearBtn = btn("gz-clear", "✕<small>Clear</small>", "Clear all parts", () => clearAll());
  const hintBtn = btn("gz-hint", "💡<small>Hint</small>", "Show a hint", () => showHint());
  btn("gz-lvls", `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" fill="currentColor"/></svg><small>Levels</small>`, "Choose a level", () => openSelect());

  // ---------- state ----------
  const progress = loadProgress();
  const debugAll = params.has("level");
  let li = 0;
  let level: Level = LEVELS[0];
  let placed: Placed[] = [];
  let history: Placed[][] = [];
  let world: World = newWorld("basket", BOARD_W, BOARD_H);
  let states: PartState[] = [];
  let starStates: { t: "star"; got: boolean }[] = [];
  let fixedViews: View[] = [];
  let placedViews: View[] = [];
  let stars: THREE.Mesh[] = [];
  let mode: "select" | "edit" | "run" | "won" | "failed" = "select";
  let fast = false;
  let acc = 0, slow = 0, cardOpen = false, disposed = false, selected = -1;
  let outcome: Outcome | null = null;
  let hintView: View | null = null;
  let confetti: Confetti | null = null;
  let lastHit = 0;
  const lastRot: Partial<Record<Kind, number>> = {};

  const unlocked = (i: number): boolean => !progress.saved || debugAll || i === 0 || progress.stars[i - 1] > 0;
  const worldOf = (i: number): number => WORLDS.filter((w) => w.from <= i).length - 1;
  const remaining = (k: Kind): number => (level.tray[k] ?? 0) - placed.filter((p) => p.k === k).length;

  function dropView(v: View | null): void {
    if (!v) return;
    v.g.removeFromParent();
    v.g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !kit.owns(m) && m !== ghostOk && m !== ghostBad && m !== ghostHint) m.dispose();
    });
  }

  /** Rebuilds the physics world from the parts (edit mode shows it frozen at t = 0). */
  function rebuildWorld(): void {
    world = buildWorld(level, placed);
    const n = level.fixed.length + placed.length;
    states = Array.from({ length: n }, () => ({ bodies: [], sensors: [] }));
    for (const b of world.bodies) if (b.part >= 0) states[b.part].bodies.push(b);
    for (const s of world.sensors) if (s.part >= 0) states[s.part].sensors.push(s);
    starStates = world.sensors.filter((s) => s.t === "star") as { t: "star"; got: boolean }[];
  }

  function rebuildPlaced(): void {
    placedViews.forEach(dropView);
    placedViews = placed.map((p) => {
      const v = makeView(kit, p, true);
      content.add(v.g);
      return v;
    });
    rebuildWorld();
    refreshUi();
  }

  function refreshUi(): void {
    const w = worldOf(li);
    chips.set("lvl", `<b style="color:${WORLDS[w].color}">${w + 1}-${li - WORLDS[w].from + 1}</b> ${level.name}`);
    chips.set("parts", `🔧 ${placed.length} <small>par ${level.par}</small>`, placed.length <= level.par ? "#7ee2a0" : "#ffb86b");
    const got = mode === "edit" ? 0 : starStates.filter((s) => s.got).length;
    chips.set("stars", `⭐ ${got}/${level.stars.length}`);
    tray.replaceChildren();
    for (const k of Object.keys(level.tray) as Kind[]) {
      const n = remaining(k);
      const b = el("button", `gz-part${n <= 0 ? " empty" : ""}`, `${icon(k)}<span>${PARTS[k].name}</span><b>${n}</b>`, tray);
      b.setAttribute("aria-label", `${PARTS[k].name}: ${n} left. Drag onto the board.`);
      b.addEventListener("pointerdown", (e) => beginTrayDrag(e, k));
    }
    const editing = mode === "edit";
    runBtn.innerHTML = mode === "edit" ? "▶<small>Run</small>" : "■<small>Stop</small>";
    runBtn.classList.toggle("stop", mode !== "edit");
    undoBtn.disabled = !editing || history.length === 0;
    clearBtn.disabled = !editing || placed.length === 0;
    hintBtn.disabled = !editing;
    tray.classList.toggle("off", !editing);
    tipEl.textContent = level.tip + (editing && li < 2 ? (shell.desktop ? "  Drag parts in. Click one to tilt it (or R). Space runs." : "  Drag parts in. Tap one to tilt it.") : "");
    tipEl.style.display = mode === "run" ? "none" : "";
  }

  function startLevel(i: number): void {
    li = i;
    level = LEVELS[i];
    placed = [];
    history = [];
    selected = -1;
    fixedViews.forEach(dropView);
    stars.forEach((s) => s.removeFromParent());
    dropView(hintView);
    hintView = null;
    fixedViews = level.fixed.map((p) => {
      const v = makeView(kit, p, false);
      content.add(v.g);
      return v;
    });
    stars = level.stars.map(([x, y]) => {
      const s = starView(kit);
      s.position.set(x, y, 0.1);
      content.add(s);
      return s;
    });
    mode = "edit";
    banner.style.display = "none";
    rebuildPlaced();
  }

  function commit(next: Placed[]): void {
    history.push(placed.map((p) => ({ ...p })));
    if (history.length > 60) history.shift();
    placed = next;
    dropView(hintView);
    hintView = null;
    rebuildPlaced();
  }

  function undo(): void {
    if (mode !== "edit" || !history.length) return;
    placed = history.pop()!;
    selected = -1;
    rebuildPlaced();
    gameAudio.playNote(330);
  }

  function clearAll(): void {
    if (mode !== "edit" || !placed.length) return;
    commit([]);
    selected = -1;
    gameAudio.playNote(220);
  }

  function rotate(i: number): void {
    const p = placed[i];
    const rots = PARTS[p.k].rots;
    if (rots < 2) {
      toast(root, "This part doesn't turn", 700, "#ffe6b0");
      return;
    }
    for (let s = 1; s < rots; s++) {
      const q = { ...p, r: ((p.r ?? 0) + s) % rots };
      if (canPlace(level, placed, q, i)) {
        lastRot[p.k] = q.r;
        commit(placed.map((o, j) => (j === i ? q : o)));
        gameAudio.playNote(520 + (q.r ?? 0) * 30);
        return;
      }
    }
    toast(root, "No room to turn it", 700, "#ffb0b0");
    gameAudio.hit();
  }

  function showHint(): void {
    if (mode !== "edit") return;
    dropView(hintView);
    hintView = makeView(kit, level.hint, true, ghostHint);
    hintView.g.position.z = 0.05;
    const tmp = newWorld(level.goal, BOARD_W, BOARD_H);
    addPart(tmp, level.hint, 0);
    hintView.sync({ bodies: tmp.bodies, sensors: tmp.sensors }, 0);
    content.add(hintView.g);
    toast(root, `Try a ${PARTS[level.hint.k].name.toLowerCase()} here`, 1300, "#ffe066");
    gameAudio.playNote(880);
  }

  // ---------- running ----------
  function toggleRun(): void {
    if (cardOpen) return;
    if (mode === "edit") run();
    else if (mode === "run" || mode === "failed" || mode === "won") stop();
  }

  function run(): void {
    dropView(hintView);
    hintView = null;
    rebuildWorld();
    mode = "run";
    acc = 0;
    outcome = null;
    gameAudio.playNote(440);
    window.setTimeout(() => gameAudio.playNote(660), 90);
    refreshUi();
  }

  function stop(): void {
    mode = "edit";
    banner.style.display = "none";
    confetti?.dispose();
    confetti = null;
    rebuildWorld();
    refreshUi();
  }

  function events(): void {
    for (const e of world.events) {
      const view = e.part >= 0 ? (e.part < fixedViews.length ? fixedViews[e.part] : placedViews[e.part - fixedViews.length]) : undefined;
      const otherView = e.other !== undefined && e.other >= 0 ? (e.other < fixedViews.length ? fixedViews[e.other] : placedViews[e.other - fixedViews.length]) : undefined;
      switch (e.type) {
        case "hit":
          if (e.speed > 3.2) {
            view?.kick("hit");
            if (world.t - lastHit > 0.07) {
              lastHit = world.t;
              gameAudio.playNote(160 + Math.min(e.speed, 16) * 22);
              if (e.speed > 6) burst(e.x, e.y, 0xf5e6c8, 5, 2, 0.8);
            }
          }
          break;
        case "bounce":
          view?.kick("bounce");
          otherView?.kick("bounce");
          gameAudio.jump();
          burst(e.x, e.y, 0xff9ec0, 6, 2.5);
          break;
        case "spring":
          view?.kick("spring");
          gameAudio.shoot();
          burst(e.x, e.y, 0xffffff, 8, 3);
          break;
        case "portal":
          view?.kick("portal");
          gameAudio.playNote(990);
          burst(e.x, e.y, 0xffb347, 12, 3);
          break;
        case "switch":
          gameAudio.coin();
          burst(e.x, e.y, 0xffe066, 10, 2.5);
          break;
        case "release":
          gameAudio.hit();
          break;
        case "pop":
          gameAudio.slash();
          burst(e.x, e.y, 0xff4f79, 22, 5, 1.3);
          break;
        case "star":
          gameAudio.coin();
          burst(e.x, e.y, 0xffd23f, 14, 3.5);
          refreshUi();
          break;
        case "goal":
          burst(e.x, e.y, 0x7cf2a0, 24, 4.5, 1.2);
          break;
      }
    }
    world.events.length = 0;
  }

  function won(): void {
    mode = "won";
    slow = 1.7;
    outcome = grade(level, world, placed.length);
    const n = outcome.stars.filter(Boolean).length;
    if (n > progress.stars[li]) progress.stars[li] = n;
    try {
      localStorage.setItem(STORE, JSON.stringify(progress.stars));
    } catch {
      /* storage blocked: progress lasts for this visit */
    }
    saveBest("gizmo", progress.stars.reduce((a, b) => a + b, 0));
    confetti = new Confetti(scene, new THREE.Vector3(BOARD_W / 2, BOARD_H / 2 + 2, -2), 14, 80);
    toast(root, "It works!", 1000, "#ffe066");
    gameAudio.coin();
    window.setTimeout(() => gameAudio.playNote(1320), 160);
    refreshUi();
  }

  function failed(): void {
    mode = "failed";
    banner.replaceChildren();
    el("span", "", "The machine stopped. Change it and try again!", banner);
    const b = el("button", "ar-btn", "✎ Back to editing", banner);
    b.style.background = "#c2612f";
    b.addEventListener("click", () => stop());
    banner.style.display = "flex";
    gameAudio.hit();
    refreshUi();
  }

  function showWinCard(): void {
    if (!outcome) return;
    cardOpen = true;
    const [goal, par, bonus] = outcome.stars;
    const scrim = el("div", "ar-scrim gz-scrim", "", root);
    const card = el("div", "ar-card gz-card", "", scrim);
    card.dataset.scroll = "1";
    el("h2", "", li === LEVELS.length - 1 ? "Master builder!" : "Machine complete!", card);
    el("div", "gz-big", starRow(outcome.stars.filter(Boolean).length), card);
    el("ul", "gz-checks", `<li class="${goal ? "y" : ""}">Goal reached</li><li class="${par ? "y" : ""}">${placed.length} part${placed.length === 1 ? "" : "s"} (par ${level.par})</li><li class="${bonus ? "y" : ""}">Bonus stars ${outcome.bonus}/${level.stars.length}</li>`, card);
    const grid = el("div", "ar-grid", "", card);
    const close = (): void => {
      scrim.remove();
      cardOpen = false;
    };
    const go = (label: string, color: string, fn: () => void): void => {
      const b = el("button", "ar-btn", label, grid);
      b.style.background = color;
      b.addEventListener("click", () => {
        close();
        fn();
      });
    };
    if (li < LEVELS.length - 1) go("Next machine ▶", "#1f9d55", () => startLevel(li + 1));
    go(outcome.stars.every(Boolean) ? "Tinker more" : "Try for ★★★", "#c2612f", () => stop());
    go("Levels", "#6b4f3a", () => openSelect());
  }

  // ---------- level select ----------
  function openSelect(): void {
    if (cardOpen) return;
    cardOpen = true;
    const prev = mode;
    if (mode !== "select") stop();
    const scrim = el("div", "ar-scrim gz-scrim", "", root);
    const card = el("div", "ar-card gz-card gz-select", "", scrim);
    card.dataset.scroll = "1";
    const total = progress.stars.reduce((a, b) => a + b, 0);
    el("h2", "", "Gizmo Lab", card);
    el("p", "", `Build chain-reaction machines from parts, then press Run. ⭐ ${total}/${LEVELS.length * 3} · best ${Math.max(total, getBest("gizmo"))}${progress.saved ? "" : "\nProgress can't be saved here, so every level is open."}`, card);
    // Jump chips keep all fourteen workshops reachable on short screens (new worlds sat below the fold).
    const jumps = el("div", "gz-jumps", "", card);
    jumps.dataset.scroll = "1";
    const sections: HTMLElement[] = [];
    WORLDS.forEach((w, wi) => {
      const end = WORLDS[wi + 1]?.from ?? LEVELS.length;
      const openHere = Array.from({ length: end - w.from }, (_, k) => unlocked(w.from + k)).some(Boolean);
      const jump = el("button", `gz-jump${openHere ? "" : " locked"}`, `${wi + 1}`, jumps);
      jump.style.setProperty("--wc", w.color);
      jump.title = w.name;
      jump.setAttribute("aria-label", `${wi + 1}. ${w.name}${openHere ? "" : " (locked)"}`);
      jump.addEventListener("click", () => {
        gameAudio.unlock();
        sections[wi]?.scrollIntoView({ block: "start" });
      });
      const section = el("section", "gz-world", "", card);
      section.dataset.world = String(wi);
      el("h3", "", `<span style="background:${w.color}"></span>${wi + 1}. ${w.name}`, section);
      const row = el("div", "gz-levels", "", section);
      for (let i = w.from; i < end; i++) {
        const open = unlocked(i);
        const b = el("button", `gz-tile${open ? "" : " locked"}${i === li && prev !== "select" ? " now" : ""}`, `<b>${open ? i - w.from + 1 : "🔒"}</b><span>${LEVELS[i].name}</span>${starRow(progress.stars[i])}`, row);
        b.style.setProperty("--wc", w.color);
        b.dataset.level = String(i);
        b.setAttribute("aria-label", `${LEVELS[i].name}${open ? "" : " (locked)"}`);
        b.addEventListener("click", () => {
          gameAudio.unlock();
          if (!open) {
            toast(root, "Finish the level before it first", 900, "#ffd0a0");
            return;
          }
          scrim.remove();
          cardOpen = false;
          startLevel(i);
        });
      }
      sections.push(section);
    });
    if (prev !== "select") {
      const b = el("button", "ar-btn gz-back", "Back to the machine", card);
      b.style.background = "#6b4f3a";
      b.addEventListener("click", () => {
        scrim.remove();
        cardOpen = false;
      });
    }
    // Bring the next machine (or current one) into view so workshops 5–14 are not stuck below the fold.
    const focus = Math.max(0, progress.stars.findIndex((s, i) => s === 0 && unlocked(i)));
    const focusI = prev === "select" ? focus : li;
    window.setTimeout(() => {
      const tile = card.querySelector(`[data-level="${focusI}"]`) as HTMLElement | null;
      (tile ?? sections[worldOf(focusI)])?.scrollIntoView({ block: "center" });
    }, 30);
  }

  // ---------- dragging parts ----------
  type Drag = { from: number; p: Placed; ok: boolean; sx: number; sy: number; moved: boolean; ox: number; oy: number; id: number; ghost: View | null };
  let drag: Drag | null = null;
  const ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  function toBoard(cx: number, cy: number): { x: number; y: number } {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    const t = -o.z / d.z;
    return { x: o.x + d.x * t, y: o.y + d.y * t };
  }
  const overTray = (cx: number): boolean => cx < tray.getBoundingClientRect().right + 6;

  function setGhost(p: Placed, ok: boolean): void {
    if (!drag) return;
    const same = drag.ghost && drag.ghost.p.k === p.k && drag.ghost.p.r === p.r && drag.ok === ok;
    drag.p = p;
    drag.ok = ok;
    if (!same) {
      dropView(drag.ghost);
      drag.ghost = makeView(kit, p, true, ok ? ghostOk : ghostBad);
      content.add(drag.ghost.g);
    }
    const tmp = newWorld(level.goal, BOARD_W, BOARD_H);
    addPart(tmp, p, 0);
    drag.ghost!.g.position.set(p.x, p.y, 0.15);
    drag.ghost!.sync({ bodies: tmp.bodies, sensors: tmp.sensors }, 0);
    drag.ghost!.g.position.z = 0.15;
  }

  function beginTrayDrag(e: PointerEvent, k: Kind): void {
    if (mode !== "edit" || cardOpen || drag) return;
    e.preventDefault();
    gameAudio.unlock();
    if (remaining(k) <= 0) {
      toast(root, `No ${PARTS[k].name.toLowerCase()}s left`, 800, "#ffd0a0");
      return;
    }
    const lift = e.pointerType === "touch" ? 1.1 : 0;
    drag = { from: -1, p: { k, x: 0, y: 0, r: lastRot[k] ?? (k === "ramp" || k === "beam" ? 7 : 0) }, ok: false, sx: e.clientX, sy: e.clientY, moved: true, ox: 0, oy: lift, id: e.pointerId, ghost: null };
    moveDrag(e);
    gameAudio.playNote(600);
  }

  renderer.domElement.addEventListener("pointerdown", (e) => {
    gameAudio.unlock();
    if (mode !== "edit" || cardOpen || drag) return;
    const b = toBoard(e.clientX, e.clientY);
    const i = pick(placed, b.x, b.y);
    if (i < 0) {
      selected = -1;
      return;
    }
    selected = i;
    const p = placed[i];
    drag = { from: i, p: { ...p }, ok: true, sx: e.clientX, sy: e.clientY, moved: false, ox: p.x - b.x, oy: p.y - b.y, id: e.pointerId, ghost: null };
  });

  function moveDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) {
      drag.moved = true;
      placedViews[drag.from].g.visible = false;
    }
    if (!drag.moved) return;
    const b = toBoard(e.clientX, e.clientY);
    const p = { ...drag.p, x: snap(b.x + drag.ox), y: snap(b.y + drag.oy) };
    if (drag.ghost && p.x === drag.p.x && p.y === drag.p.y) return;
    setGhost(p, !overTray(e.clientX) && canPlace(level, placed, p, drag.from));
  }

  function endDrag(e: PointerEvent, cancel = false): void {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    dropView(d.ghost);
    if (d.from >= 0) placedViews[d.from].g.visible = true;
    if (cancel) return;
    if (d.from >= 0 && !d.moved) {
      rotate(d.from);
      return;
    }
    if (overTray(e.clientX)) {
      if (d.from >= 0) {
        commit(placed.filter((_, j) => j !== d.from));
        selected = -1;
        gameAudio.playNote(300);
      }
      return;
    }
    if (!d.ok) {
      toast(root, "It doesn't fit there", 800, "#ffb0b0");
      gameAudio.hit();
      return;
    }
    if (d.from >= 0) commit(placed.map((o, j) => (j === d.from ? d.p : o)));
    else {
      commit([...placed, d.p]);
      selected = placed.length - 1;
    }
    gameAudio.playNote(760);
    burst(d.p.x, d.p.y, 0xfff0c8, 8, 2);
  }
  const onMove = (e: PointerEvent): void => moveDrag(e);
  const onUp = (e: PointerEvent): void => endDrag(e);
  const onCancel = (e: PointerEvent): void => endDrag(e, true);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);

  const onKey = (e: KeyboardEvent): void => {
    if (cardOpen || e.repeat) return;
    if (e.code === "Space") {
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      toggleRun();
    } else if (e.code === "KeyR" && mode === "edit") {
      if (drag && drag.moved) {
        const rots = PARTS[drag.p.k].rots;
        const p = { ...drag.p, r: ((drag.p.r ?? 0) + 1) % rots };
        lastRot[p.k] = p.r;
        drag.ghost && dropView(drag.ghost);
        drag.ghost = null;
        setGhost(p, canPlace(level, placed, p, drag.from));
      } else if (selected >= 0 && selected < placed.length) rotate(selected);
    } else if (e.code === "KeyZ") undo();
    else if (e.code === "KeyF") fastBtn.click();
    else if (e.code === "KeyH") showHint();
  };
  window.addEventListener("keydown", onKey);

  // ---------- camera ----------
  function fit(): void {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    const tr = tray.getBoundingClientRect(), cr = ctrl.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const left = tr.right - rr.left + 10, right = cr.left - rr.left - 10;
    const top = Math.min(h * 0.2, chips.el.getBoundingClientRect().bottom - rr.top + 6), bottom = h - 6;
    const aw = Math.max(100, right - left), ah = Math.max(100, bottom - top);
    const spanW = BOARD_W + 1.4, spanH = BOARD_H + 1.6;
    const upp = Math.max(spanW / aw, spanH / ah);
    const dist = (upp * h) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const cx = BOARD_W / 2, cy = BOARD_H / 2 - 0.2;
    camera.position.set(cx - ((left + right) / 2 - w / 2) * upp, cy + ((top + bottom) / 2 - h / 2) * upp, dist);
    camera.lookAt(camera.position.x, camera.position.y, 0);
    camera.updateProjectionMatrix();
  }
  shell.onResize(fit);

  // ---------- frame loop ----------
  const allViews = (): View[] => [...fixedViews, ...placedViews];
  let hudClock = 0;
  shell.onFrame((dt, t) => {
    if (mode === "run" || mode === "won") {
      let scale = fast ? 3 : 1;
      if (mode === "won") {
        scale = slow > 0 ? 0.25 : 1;
        if (slow > 0) {
          slow -= dt;
          if (slow <= 0) showWinCard();
        }
      }
      if (!cardOpen) {
        acc += dt * scale;
        let n = 0;
        while (acc >= DT && n < 40) {
          step(world);
          events();
          acc -= DT;
          n++;
          if (mode === "run" && world.won) {
            won();
            break;
          }
        }
        if (mode === "run" && !world.won && (world.t > (level.time ?? 22) || (world.quietFor > 1.5 && world.t > 1))) failed();
      }
    }
    const simT = mode === "edit" || mode === "select" ? t : world.t;
    allViews().forEach((v, i) => v.sync(states[i] ?? { bodies: [], sensors: [] }, simT));
    stars.forEach((s, i) => {
      s.rotation.y = t * 2 + i;
      s.visible = !starStates[i]?.got;
    });
    if (hintView) hintView.g.visible = Math.sin(t * 6) > -0.3;
    if (drag?.ghost) drag.ghost.g.position.z = 0.15 + Math.sin(t * 8) * 0.03;
    updatePuffs(dt);
    confetti?.update(dt);
    if ((hudClock += dt) > 0.25 && mode === "run") {
      hudClock = 0;
      refreshUi();
    }
    renderer.render(scene, camera);
  });

  // Test hook for direct level links (?level=N): board → screen coordinates and the current mode.
  if (debugAll) {
    (window as unknown as { __gizmo?: unknown }).__gizmo = {
      screen(x: number, y: number): { x: number; y: number } {
        const v = new THREE.Vector3(x, y, 0).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      mode: () => mode,
      simT: () => world.t,
      placed: () => placed.map((p) => ({ ...p })),
      dbg: { renderer, scene, camera },
    };
    shell.addCleanup(() => delete (window as unknown as { __gizmo?: unknown }).__gizmo);
  }

  // ---------- start ----------
  const want = Number(params.get("level"));
  if (want >= 1 && want <= LEVELS.length) startLevel(want - 1);
  else {
    const firstOpen = progress.stars.findIndex((s) => s === 0);
    startLevel(Math.max(0, firstOpen < 0 ? 0 : firstOpen));
    mode = "select";
    openSelect();
  }
  fit();

  return () => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    confetti?.dispose();
    [...fixedViews, ...placedViews].forEach(dropView);
    dropView(hintView);
    ghostOk.dispose();
    ghostBad.dispose();
    ghostHint.dispose();
    kit.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
