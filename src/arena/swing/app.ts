import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { saveBest } from "../../ui/arcadeKit";
import { addPadButton, Keys, type PadButton } from "../kit/controls";
import { clamp } from "../kit/math";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture } from "../kit/three";
import { addExitButton, el, hud, showPicker, toast } from "../kit/ui";
import { buildBackdrop, buildLevel, buildRobot, KIND_COLOR, Particles, Ribbon, THEMES, type LevelArt } from "./art";
import { LEVELS, WORLDS } from "./levels";
import { DT, GRAB, R, anchorPos, newState, respawn, stars, step, target, type Level, type State } from "./physics";
import "./style.css";

const STORE = "yusaf-swing-progress";
type Progress = { stars: number[]; best: number[] };

/** Saved stars and best times. When storage is blocked, progress lives for the session and every level is open. */
function loadProgress(): { p: Progress; saved: boolean } {
  const p: Progress = { stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) };
  try {
    localStorage.setItem(STORE + "-probe", "1");
    localStorage.removeItem(STORE + "-probe");
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "null") as Partial<Progress> | null;
    LEVELS.forEach((_, i) => {
      const s = Number(raw?.stars?.[i]);
      const b = Number(raw?.best?.[i]);
      if (Number.isFinite(s)) p.stars[i] = clamp(Math.round(s), 0, 3);
      if (Number.isFinite(b) && b > 0) p.best[i] = b;
    });
    return { p, saved: true };
  } catch {
    return { p, saved: false };
  }
}

const secs = (t: number): string => `${t.toFixed(1)}s`;
const starText = (n: number): string => "★".repeat(n) + "☆".repeat(3 - n);

export function start(onExit: () => void): () => void {
  const shell = startShell("#1b2440");
  const { root, renderer } = shell;
  root.classList.add("swing-circuit");
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  addLights(scene, { hemiSky: 0xeaf4ff, hemiGround: 0x5b4c6e, sun: 0xfff1dc });

  const { p: progress, saved } = loadProgress();
  const unlocked = (i: number): boolean => !saved || i === 0 || progress.stars[i - 1] > 0;
  const persist = (): void => {
    try {
      localStorage.setItem(STORE, JSON.stringify(progress));
    } catch {
      /* storage blocked: keep playing */
    }
    saveBest("swing", progress.stars.reduce((a, b) => a + b, 0));
  };

  // ---- Static pieces: robot, rope, trail, particles, aim ring.
  const robot = buildRobot();
  robot.group.scale.setScalar(1.15);
  scene.add(robot.group);
  const ROPE_N = 20;
  const ropeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const rope = new Ribbon(ROPE_N, ropeMat);
  scene.add(rope.mesh);
  const TRAIL_N = 18;
  const trailMat = new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const trail = new Ribbon(TRAIL_N, trailMat);
  scene.add(trail.mesh);
  const trailPts: { x: number; y: number }[] = [];
  const particles = new Particles();
  scene.add(particles.mesh);
  const aim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false }));
  scene.add(aim);
  const reach = new THREE.Mesh(new THREE.RingGeometry(GRAB - 0.04, GRAB, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false }));
  scene.add(reach);

  // ---- HTML: HUD chips, hint line, buttons.
  addExitButton(root, onExit);
  const levelsBtn = el("button", "ar-exit swing-levels", "☰ Levels", root);
  const chips = hud(root, { top: "max(10px,env(safe-area-inset-top))", right: "max(10px,env(safe-area-inset-right))" });
  chips.el.classList.add("swing-hud");
  const guide = el("div", "ar-chip swing-guide", "", root);
  const restartBtn = el("button", "swing-restart", "↻", root);
  restartBtn.setAttribute("aria-label", "Back to the last checkpoint");
  let reelPad: PadButton | null = null;

  const keys = new Keys();
  const fingers = new Set<number>();
  const canvas = renderer.domElement;
  const down = (e: PointerEvent): void => {
    gameAudio.unlock();
    fingers.add(e.pointerId);
    e.preventDefault();
  };
  const up = (e: PointerEvent): void => {
    fingers.delete(e.pointerId);
  };
  canvas.addEventListener("pointerdown", down);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  // ---- Per-level state.
  let idx = 0;
  let L: Level = LEVELS[0];
  let s: State = newState(L, true);
  let art: LevelArt | null = null;
  let backdrop: THREE.Group | null = null;
  let playing = false;
  let acc = 0;
  let deadTimer = 0;
  let winTimer = 0;
  let squash = 0;
  let ropeShow = 0;
  let released = false;
  let hintUntil = 0;
  let confetti: Confetti | null = null;
  let disposed = false;
  const cam = new THREE.Vector3();
  const look = new THREE.Vector3();

  function clearLevel(): void {
    for (const g of [art?.group, backdrop]) {
      if (!g) continue;
      scene.remove(g);
      disposeScene(g);
    }
    art = null;
    backdrop = null;
    reelPad?.dispose();
    reelPad = null;
  }

  function load(i: number): void {
    clearLevel();
    idx = i;
    L = LEVELS[i];
    const th = THEMES[L.world];
    if (scene.background instanceof THREE.Texture) scene.background.dispose();
    scene.background = gradientTexture(th.sky[0], th.sky[1]);
    scene.fog = new THREE.Fog(th.fog, 30, 120);
    backdrop = buildBackdrop(L, i, th);
    scene.add(backdrop);
    art = buildLevel(L, th);
    // A dark floor far below the pits.
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(400, 80), new THREE.MeshBasicMaterial({ color: th.pit }));
    pit.position.set(L.goal.x / 2, newState(L).lo - 42, -20);
    art.group.add(pit);
    scene.add(art.group);
    if (L.reel && !shell.desktop) {
      reelPad = addPadButton(root, { right: "max(16px,env(safe-area-inset-right))", bottom: "max(16px,env(safe-area-inset-bottom))" }, "REEL", "#e0782f", 1.05);
      reelPad.el.setAttribute("role", "button");
      reelPad.el.setAttribute("aria-label", "Reel the rope in");
      reelPad.el.classList.add("swing-reel");
    }
    root.classList.toggle("has-reel", Boolean(reelPad));
    restart(true);
  }

  function restart(fresh: boolean): void {
    if (fresh) s = newState(L, true);
    else if (!s.won) respawn(s);
    s.events = [];
    acc = 0;
    deadTimer = 0;
    winTimer = 0;
    trailPts.length = 0;
    if (fresh) {
      released = false;
      hintUntil = 7;
      cam.set(s.x + 3, s.y + 1.5, 20);
      look.set(s.x + 3, s.y + 1, 0);
    }
  }

  function begin(i: number): void {
    load(i);
    playing = true;
    gameAudio.unlock();
    toast(root, `${L.world + 1}-${(i % 4) + 1}`, 700, "#fef3c7");
  }

  // ---- Level select.
  let selectOpen = false;
  function showSelect(): void {
    playing = false;
    selectOpen = true;
    const total = progress.stars.reduce((a, b) => a + b, 0);
    const scrim = el("div", "ar-scrim swing-scrim", "", root);
    const card = el("div", "ar-card swing-select", `<h2>Swing Circuit</h2><p>Hold to grab a glowing hook, let go to fly. ★ ${total} / ${LEVELS.length * 3}${saved ? "" : "<br><small>Progress cannot be saved here, so every level is open.</small>"}</p>`, scrim);
    card.dataset.scroll = "1";
    WORLDS.forEach((name, w) => {
      const row = el("div", "swing-world", `<h3>${w + 1}. ${name}</h3>`, card);
      const grid = el("div", "swing-tiles", "", row);
      LEVELS.forEach((lv, i) => {
        if (lv.world !== w) return;
        const open = unlocked(i);
        const best = progress.best[i];
        const b = el("button", "swing-tile" + (open ? "" : " locked"), `<b>${open ? `${w + 1}-${(i % 4) + 1}` : "🔒"}</b><span>${lv.name}</span><i>${starText(progress.stars[i])}</i><small>${best ? secs(best) : open ? "New" : "Locked"}</small>`, grid);
        b.style.setProperty("--tile", "#" + new THREE.Color(THEMES[w].cap).getHexString());
        b.disabled = !open;
        b.setAttribute("aria-label", `${lv.name}${open ? "" : " (locked)"}`);
        b.addEventListener("click", () => {
          scrim.remove();
          selectOpen = false;
          begin(i);
        });
      });
    });
    // Scroll the first unfinished level into view.
    const firstNew = progress.stars.findIndex((n) => n === 0);
    window.setTimeout(() => card.querySelectorAll(".swing-tile")[Math.max(0, firstNew)]?.scrollIntoView({ block: "center" }), 30);
  }
  levelsBtn.addEventListener("click", () => {
    if (selectOpen || winTimer) return;
    if (document.querySelector(".swing-circuit .ar-scrim")) return;
    showSelect();
  });
  restartBtn.addEventListener("click", () => {
    if (playing) restart(false);
  });

  async function finish(): Promise<void> {
    const n = stars(L, s);
    const t = s.t;
    const prevBest = progress.best[idx];
    const record = !prevBest || t < prevBest;
    progress.stars[idx] = Math.max(progress.stars[idx], n);
    if (record) progress.best[idx] = t;
    persist();
    const last = idx === LEVELS.length - 1;
    const bolts = s.bolts.filter(Boolean).length;
    const choice = await showPicker<"next" | "retry" | "menu">(root, {
      title: `<span class="swing-stars">${starText(n)}</span>${last ? "Circuit complete!" : "Level clear!"}`,
      subtitle: `${L.name} · ${secs(t)}${record ? " · New best!" : ` · Best ${secs(prevBest)}`}\n${bolts === L.bolts.length ? "✓" : "✗"} All bolts (${bolts}/${L.bolts.length})   ${t <= L.par ? "✓" : "✗"} Under par ${L.par}s${s.deaths ? `\nRespawns: ${s.deaths}` : ""}`,
      options: [
        ...(last ? [] : [{ label: "Next level ›", value: "next" as const, color: "#16a34a" }]),
        { label: "↻ Retry", value: "retry" as const, color: "#e0782f" },
        { label: "☰ Levels", value: "menu" as const, color: "#4f5d8a" },
      ],
    });
    if (disposed) return;
    if (choice === "next") begin(idx + 1);
    else if (choice === "retry") begin(idx);
    else showSelect();
  }

  // ---- Events from the physics step: sound and particles.
  function handle(e: string): void {
    switch (e) {
      case "grab": {
        gameAudio.jump();
        ropeShow = 0;
        const p = anchorPos(L.anchors[s.rope!.a], s.t);
        particles.burst(p.x, p.y, 10, KIND_COLOR[L.anchors[s.rope!.a].kind ?? "fixed"], 4);
        break;
      }
      case "release":
        gameAudio.shoot();
        released = true;
        break;
      case "land":
        squash = Math.min(0.45, s.impact / 30);
        particles.burst(s.x, s.y - R * s.gs, 8, 0xe8dcc8, 3, 2 * s.gs);
        break;
      case "bounce":
        squash = 0.45;
        gameAudio.playNote(660);
        particles.burst(s.x, s.y - R, 12, 0xff5fa8, 5, 3);
        break;
      case "hop":
        gameAudio.playNote(440);
        break;
      case "bolt":
        gameAudio.coin();
        particles.burst(s.x, s.y, 14, 0xffd54a, 5);
        break;
      case "key":
        gameAudio.coin();
        toast(root, "🔑 Door open!", 700, "#ffe08a");
        particles.burst(s.x, s.y, 18, 0xffcc33, 6);
        break;
      case "checkpoint":
        gameAudio.playNote(784);
        toast(root, "Checkpoint", 600, "#86efac");
        particles.burst(s.x, s.y + 1, 14, 0x3ee07a, 4, 2);
        break;
      case "snap":
        gameAudio.slash();
        particles.burst(s.x, s.y + 1, 12, 0xff8a3d, 4);
        break;
      case "die":
        gameAudio.hit();
        particles.burst(s.x, s.y, 26, 0xff6b4a, 7);
        deadTimer = 0.7;
        break;
      case "win":
        playing = false;
        winTimer = 1.1;
        [523, 659, 784, 1047].forEach((f, k) => window.setTimeout(() => gameAudio.playNote(f), k * 110));
        confetti?.dispose();
        confetti = new Confetti(scene, new THREE.Vector3(s.x, s.y, 0), 6, 80);
        break;
    }
  }

  const ropePts = Array.from({ length: ROPE_N + 1 }, () => ({ x: 0, y: 0 }));

  shell.onFrame((dt, time) => {
    // ---- Input.
    const hold = fingers.size > 0 || keys.down("Space");
    const reel = (reelPad?.held() || keys.down("ArrowUp") || keys.down("KeyW") ? 1 : 0) - (keys.down("ArrowDown") || keys.down("KeyS") ? 1 : 0);
    if (playing && keys.pressed("KeyR")) restart(false);
    if (keys.pressed("Escape") && playing) showSelect();

    // ---- Physics at a fixed 120 Hz.
    if (playing && deadTimer <= 0) {
      acc += dt;
      while (acc >= DT && playing) {
        acc -= DT;
        step(s, L, { hold, reel });
        for (const e of s.events!) handle(e);
        s.events!.length = 0;
        if (s.dead) break;
      }
    }
    if (deadTimer > 0 && (deadTimer -= dt) <= 0) {
      respawn(s);
      particles.burst(s.x, s.y, 16, 0x9be7ff, 4);
    }
    if (winTimer > 0 && (winTimer -= dt) <= 0) {
      winTimer = 0;
      void finish();
    }

    // ---- World art.
    art?.update(s.t, s);
    particles.update(dt);
    confetti?.update(dt);

    // ---- Robot: squash and stretch along the velocity, lean, upside down in flipped gravity.
    const speed = Math.hypot(s.vx, s.vy);
    robot.group.visible = !s.dead;
    robot.group.position.set(s.x, s.y, 0.2);
    squash = Math.max(0, squash - dt * 2.5);
    const stretch = s.ground ? 1 : 1 + Math.min(speed / 45, 0.3);
    const flipTarget = s.gs < 0 ? Math.PI : 0;
    robot.group.rotation.z += (flipTarget - robot.group.rotation.z) * Math.min(1, dt * 10);
    const ang = Math.atan2(s.vy, s.vx);
    robot.body.rotation.z = s.ground ? -0.1 * Math.sign(s.vx) : 0;
    robot.body.scale.set((1 + squash * 0.7) * (s.ground ? 1 : 1 / Math.sqrt(stretch)), (1 - squash) * (s.ground ? 1 : 1), 1 + squash * 0.4);
    if (!s.ground && speed > 3) {
      // Stretch along the motion: rotate a squashed sphere so its long axis follows the velocity.
      robot.body.rotation.z = ang * 0.25;
      robot.body.scale.x *= stretch;
    }
    robot.wheel.rotation.z -= (s.vx * dt) / 0.2;
    robot.tip.color.setHex(s.rope ? 0x7dff8a : Math.sin(time * 6) > 0 ? 0xff5f6d : 0xff9aa2);

    // ---- Rope: fires out, sags when slack, straight and taut when loaded; timed ropes redden.
    if (s.rope) {
      const a = L.anchors[s.rope.a];
      const p = anchorPos(a, s.t);
      ropeShow = Math.min(1, ropeShow + dt * 12);
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.hypot(dx, dy);
      const sag = Math.sqrt(Math.max(0, s.rope.len * s.rope.len - d * d)) * 0.45 * s.gs;
      for (let i = 0; i <= ROPE_N; i++) {
        const u = (i / ROPE_N) * ropeShow;
        ropePts[i].x = s.x + dx * u;
        ropePts[i].y = s.y + dy * u - sag * 4 * u * (1 - u);
      }
      rope.set(ropePts, 0.09, 0.07, 0.1);
      rope.mesh.visible = true;
      let color = new THREE.Color(KIND_COLOR[a.kind ?? "fixed"]).lerp(new THREE.Color(0xffffff), 0.45);
      if (a.kind === "timed") {
        const left = 1 - s.rope.age / (a.life ?? 1.5);
        color = new THREE.Color(0xff3b3b).lerp(new THREE.Color(0xffc08a), clamp(left, 0, 1));
        if (left < 0.3 && Math.sin(time * 40) > 0) color.setHex(0xffffff);
      }
      ropeMat.color.copy(color);
    } else rope.mesh.visible = false;

    // ---- Aim: show which hook a hold would grab.
    const ti = playing && !s.rope && !s.dead ? target(s, L) : -1;
    aim.visible = ti >= 0;
    if (ti >= 0) {
      const p = anchorPos(L.anchors[ti], s.t);
      aim.position.set(p.x, p.y, 0.2);
      aim.scale.setScalar(1 + 0.15 * Math.sin(time * 8));
      aim.rotation.z = time * 2;
      (aim.material as THREE.MeshBasicMaterial).color.setHex(KIND_COLOR[L.anchors[ti].kind ?? "fixed"]);
    }
    reach.visible = playing && !s.rope && !s.dead;
    reach.position.set(s.x, s.y, -0.3);

    // ---- Speed trail.
    trailPts.unshift({ x: s.x, y: s.y });
    if (trailPts.length > TRAIL_N + 1) trailPts.length = TRAIL_N + 1;
    trail.mesh.visible = speed > 7 && trailPts.length > TRAIL_N && !s.dead;
    if (trail.mesh.visible) {
      trail.set(trailPts, R * 1.4, 0.02, -0.1);
      trailMat.opacity = Math.min(0.45, (speed - 7) / 25);
    }

    // ---- Camera: look ahead along the motion, pull back with speed.
    const aspect = camera.aspect;
    const dist = clamp(15 + speed * 0.35, 15, 25) * (aspect < 1.5 ? 1.12 : 1);
    const tx = s.x + clamp(s.vx * 0.45, -4, 7) + 2.5;
    const ty = s.y + clamp(s.vy * 0.15, -3, 3) + 1;
    const k = 1 - Math.exp(-dt * 3.5);
    look.x += (tx - look.x) * k;
    look.y += (ty - look.y) * k;
    cam.x += (look.x - 1.5 - cam.x) * k;
    cam.y += (look.y + 3 - cam.y) * k;
    cam.z += (dist - cam.z) * (1 - Math.exp(-dt * 1.5));
    camera.position.copy(cam);
    camera.lookAt(look.x, look.y, 0);

    // ---- HUD.
    if (playing || winTimer) {
      chips.set("lvl", `${L.world + 1}-${(idx % 4) + 1} ${L.name}`);
      chips.set("time", `⏱ ${secs(s.t)}`, s.t <= L.par ? "#86efac" : "#fca5a5");
      chips.set("bolts", `🔩 ${s.bolts.filter(Boolean).length}/${L.bolts.length}`);
      chips.set("par", `Par ${L.par}s`);
      if (L.keys?.length) chips.set("keys", `🔑 ${s.keys.filter(Boolean).length}/${L.keys.length}`);
    }
    chips.el.style.visibility = playing || winTimer ? "visible" : "hidden";
    restartBtn.style.visibility = playing ? "visible" : "hidden";
    let msg = "";
    if (playing) {
      if (s.t < hintUntil || !released) msg = L.hint;
      if (idx === 0 && s.rope && s.vx > 2 && s.x > L.anchors[0].x) msg = "Now let go!";
      if (shell.desktop && s.t < hintUntil) msg += `<br><small>Hold Space or the mouse to grab${L.reel ? " · ↑/W reel in · ↓/S reel out" : ""} · R restart</small>`;
      if (s.dead) msg = "Oops! Back to the flag…";
    }
    guide.innerHTML = msg;
    guide.style.display = msg ? "" : "none";

    renderer.render(scene, camera);
  });

  // Direct level testing: ?level=N opens level N.
  const q = Number(new URLSearchParams(location.search).get("level"));
  if (q >= 1 && q <= LEVELS.length) {
    begin(q - 1);
    (window as unknown as { __swing?: () => State }).__swing = () => s;
  } else {
    load(0);
    showSelect();
  }

  return () => {
    disposed = true;
    keys.dispose();
    canvas.removeEventListener("pointerdown", down);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    confetti?.dispose();
    clearLevel();
    disposeScene(scene);
    shell.dispose();
  };
}
