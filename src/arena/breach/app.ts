import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { saveBest } from "../../ui/arcadeKit";
import { addJoystick, addPadButton, Keys, padSize, type Joystick, type PadButton } from "../kit/controls";
// Touch layout: left stick = walk/strafe; right half = drag-to-look (pads sit above the look zone).
import { clamp } from "../kit/math";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene } from "../kit/three";
import { addExitButton, el, showPicker, toast } from "../kit/ui";
import { aliveCount, createWorld, step, WEAPONS, type GameEvent, type Input, type World } from "./rules";
import { STAGES, STAGE_COUNT, type WeaponId } from "./stages";
import { buildLevel, flashHit, syncCamera, type BreachView } from "./world3d";
import "./style.css";

const SAVE_KEY = "yusaf-aurora-breach";
const LOOK_MOUSE = 0.0022;

const loadProgress = (): number => {
  try {
    return Math.max(0, Math.min(STAGE_COUNT - 1, Number(localStorage.getItem(SAVE_KEY) ?? 0) || 0));
  } catch {
    return 0;
  }
};
const saveProgress = (i: number): void => {
  try {
    if (i > loadProgress()) localStorage.setItem(SAVE_KEY, String(i));
  } catch {
    /* private mode */
  }
};

type Phase = "menu" | "intro" | "play" | "end";

export function start(onExit: () => void): () => void {
  const shell = startShell("#07101f");
  const { root, renderer } = shell;
  root.classList.add("breach-root");
  if (shell.desktop) root.classList.add("desktop");

  // Soft shadows are deprecated in this Three build; PCF stays cheap on iPad GPUs.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, shell.desktop ? 2 : 1.5));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 80);
  let sun = addLights(scene, { sun: 0xe2e8f0, hemiSky: 0x93c5fd, hemiGround: 0x1e293b, shadowSize: 18 });
  sun.intensity = 1.6;
  sun.position.set(8, 16, 6);
  sun.shadow.mapSize.set(shell.desktop ? 1024 : 512, shell.desktop ? 1024 : 512);

  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());

  let unlocked = loadProgress();
  let stageIndex = 0;
  let world: World = createWorld(0);
  let view: BreachView | null = null;
  let phase: Phase = "menu";
  let confetti: Confetti | null = null;
  let bob = 0;
  let kick = 0;
  let storyTimer = 0;
  let endTimer = 0;
  let lookDx = 0;
  let lookDy = 0;
  let firing = false;
  /** Latches a single shot so a quick tap still fires even if mouseup beats the next frame. */
  let pendingFire = false;
  let pointerLocked = false;
  const sparks: { pts: THREE.Points; life: number }[] = [];

  // ---- HUD ----
  const hudBar = el("div", "br-hud", "", root);
  const chipHp = el("div", "br-chip", "HP 100", hudBar);
  const chipAmmo = el("div", "br-chip", "Ammo 60", hudBar);
  const chipWeapon = el("div", "br-chip", "Pulse", hudBar);
  const chipStage = el("div", "br-chip", "Sector 1", hudBar);
  const chipScore = el("div", "br-chip", "0", hudBar);
  const chipThreat = el("div", "br-chip", "Threat 0", hudBar);
  const cross = el("div", "br-cross", "", root);
  const story = el("div", "br-story", "", root);
  const dmg = el("div", "br-dmg", "", root);
  const hint = el(
    "div",
    "br-hint",
    "WASD move · Mouse look · Click fire<br>1–4 weapons · Q/E cycle · Esc release mouse<br>Aim with the crosshair · Walk toward your aim",
    root
  );
  const touchHint = el(
    "div",
    "br-touch-hint",
    "Left stick walk · Drag right to look · FIRE / GUN",
    root
  );
  addExitButton(root, () => {
    cleanupLevel();
    onExit();
  });

  // ---- Touch controls: left stick walk/strafe; right half drag-to-look ----
  const edgeL = "max(12px, env(safe-area-inset-left))";
  const edgeR = "max(12px, env(safe-area-inset-right))";
  const foot = "max(12px, env(safe-area-inset-bottom))";
  let moveStick: Joystick | null = null;
  let fireBtn: PadButton | null = null;
  let cycleBtn: PadButton | null = null;
  let lookZone: HTMLElement | null = null;
  let lookZoneOff: (() => void) | null = null;
  let touchLookId: number | null = null;
  let touchLookX = 0;
  let touchLookY = 0;

  const mountPads = (): void => {
    disposePads();
    if (shell.desktop) return;
    // Transparent right-half zone: press-and-drag rotates the camera (natural mobile FPS look).
    lookZone = el("div", "br-look-zone", "", root);
    lookZone.setAttribute("aria-label", "Drag to look");
    const onLookDown = (e: PointerEvent): void => {
      if (touchLookId !== null) return;
      if (e.pointerType === "mouse") return;
      touchLookId = e.pointerId;
      touchLookX = e.clientX;
      touchLookY = e.clientY;
      try {
        lookZone!.setPointerCapture(e.pointerId);
      } catch {
        /* older Safari */
      }
      e.preventDefault();
      gameAudio.unlock();
    };
    const onLookMove = (e: PointerEvent): void => {
      if (e.pointerId !== touchLookId) return;
      const dx = e.clientX - touchLookX;
      const dy = e.clientY - touchLookY;
      touchLookX = e.clientX;
      touchLookY = e.clientY;
      // Finger sideways = yaw; vertical drag = pitch (same feel as desktop mouse look).
      lookDx += dx * LOOK_MOUSE * 1.35;
      lookDy -= dy * LOOK_MOUSE * 1.35;
      e.preventDefault();
    };
    const onLookUp = (e: PointerEvent): void => {
      if (e.pointerId !== touchLookId) return;
      touchLookId = null;
    };
    lookZone.addEventListener("pointerdown", onLookDown);
    lookZone.addEventListener("pointermove", onLookMove);
    lookZone.addEventListener("pointerup", onLookUp);
    lookZone.addEventListener("pointercancel", onLookUp);
    lookZone.addEventListener("lostpointercapture", onLookUp);
    lookZoneOff = () => {
      lookZone?.removeEventListener("pointerdown", onLookDown);
      lookZone?.removeEventListener("pointermove", onLookMove);
      lookZone?.removeEventListener("pointerup", onLookUp);
      lookZone?.removeEventListener("pointercancel", onLookUp);
      lookZone?.removeEventListener("lostpointercapture", onLookUp);
    };

    moveStick = addJoystick(root, { left: edgeL, bottom: foot }, "#38bdf8", 1.15);
    fireBtn = addPadButton(root, { right: edgeR, bottom: foot }, "FIRE", "#ef4444", 0.95);
    cycleBtn = addPadButton(
      root,
      { right: `calc(${edgeR} + ${padSize(0.95)} + 10px)`, bottom: foot },
      "GUN",
      "#0ea5e9",
      0.75
    );
    // Pads must sit above the look zone so FIRE/GUN capture their own finger.
    for (const pad of [moveStick.el, fireBtn.el, cycleBtn.el]) {
      pad.style.zIndex = "24";
    }
    for (const [pad, label] of [
      [moveStick.el, "Move"],
      [fireBtn.el, "Fire"],
      [cycleBtn.el, "Change weapon"],
    ] as const) {
      pad.setAttribute("role", "button");
      pad.setAttribute("aria-label", label);
    }
  };
  const disposePads = (): void => {
    lookZoneOff?.();
    lookZoneOff = null;
    lookZone?.remove();
    lookZone = null;
    touchLookId = null;
    moveStick?.dispose();
    fireBtn?.dispose();
    cycleBtn?.dispose();
    moveStick = null;
    fireBtn = cycleBtn = null;
  };
  shell.addCleanup(disposePads);

  // ---- Desktop mouse look ----
  const onMouseMove = (e: MouseEvent): void => {
    if (!pointerLocked || phase !== "play") return;
    lookDx += e.movementX * LOOK_MOUSE;
    lookDy -= e.movementY * LOOK_MOUSE;
  };
  const onMouseDown = (e: MouseEvent): void => {
    if (phase !== "play" && phase !== "intro") return;
    gameAudio.unlock();
    // Request pointer lock when available; still fire/move if the browser refuses (headless, permissions).
    if (shell.desktop && !pointerLocked) {
      try {
        renderer.domElement.requestPointerLock?.();
      } catch {
        /* ignore */
      }
    }
    if (e.button === 0 && phase === "play") {
      firing = true;
      pendingFire = true;
    }
  };
  // Drag-look when pointer lock is unavailable (Firefox/Safari without gesture, headless).
  let dragging = false;
  let lastMx = 0;
  let lastMy = 0;
  const onDragDown = (e: PointerEvent): void => {
    if (pointerLocked || !shell.desktop) return;
    if (e.button !== 0) return;
    dragging = true;
    lastMx = e.clientX;
    lastMy = e.clientY;
  };
  const onDragMove = (e: PointerEvent): void => {
    if (!dragging || pointerLocked) return;
    lookDx += (e.clientX - lastMx) * LOOK_MOUSE;
    lookDy -= (e.clientY - lastMy) * LOOK_MOUSE;
    lastMx = e.clientX;
    lastMy = e.clientY;
  };
  const onDragUp = (): void => {
    dragging = false;
  };
  const onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) firing = false;
  };
  const onLockChange = (): void => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
  };
  renderer.domElement.addEventListener("mousemove", onMouseMove);
  renderer.domElement.addEventListener("mousedown", onMouseDown);
  renderer.domElement.addEventListener("pointerdown", onDragDown);
  window.addEventListener("pointermove", onDragMove);
  window.addEventListener("pointerup", onDragUp);
  window.addEventListener("mouseup", onMouseUp);
  document.addEventListener("pointerlockchange", onLockChange);
  shell.addCleanup(() => {
    renderer.domElement.removeEventListener("mousemove", onMouseMove);
    renderer.domElement.removeEventListener("mousedown", onMouseDown);
    renderer.domElement.removeEventListener("pointerdown", onDragDown);
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragUp);
    window.removeEventListener("mouseup", onMouseUp);
    document.removeEventListener("pointerlockchange", onLockChange);
    if (document.pointerLockElement) document.exitPointerLock?.();
  });

  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });

  const setHudVisible = (v: boolean): void => {
    hudBar.style.display = v ? "flex" : "none";
    cross.style.display = v ? "block" : "none";
    cross.classList.toggle("on", v);
    hint.style.display = v && shell.desktop ? "block" : "none";
    touchHint.style.display = v && !shell.desktop ? "block" : "none";
  };

  const cleanupLevel = (): void => {
    if (view) {
      camera.remove(view.gun);
      view.dispose();
      view = null;
    }
    confetti = null;
    for (const s of sparks) {
      scene.remove(s.pts);
      s.pts.geometry.dispose();
      (s.pts.material as THREE.Material).dispose();
    }
    sparks.length = 0;
    // Drop previous lights/meshes, keep the camera for the next stage.
    for (const child of [...scene.children]) {
      if (child === camera) continue;
      scene.remove(child);
      disposeScene(child);
    }
  };

  const beginStage = (index: number): void => {
    cleanupLevel();
    stageIndex = index;
    world = createWorld(index, (Date.now() & 0xffff) + index * 13);
    const span = Math.max(world.level.cols, world.level.rows) * 2;
    sun = addLights(scene, {
      sun: 0xe2e8f0,
      hemiSky: world.level.stage.palette[2],
      hemiGround: world.level.stage.palette[3],
      shadowSize: span,
    });
    sun.intensity = 2.35;
    sun.position.set(world.level.cols * 0.6, 22, world.level.rows * 0.4);
    sun.shadow.mapSize.set(shell.desktop ? 1024 : 512, shell.desktop ? 1024 : 512);
    // Fill light so SwiftShader / iPad still read the corridors.
    const fill = new THREE.DirectionalLight(0xbfdbfe, 1.1);
    fill.position.set(-10, 14, -8);
    scene.add(fill);
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.55);
    scene.add(ambient);
    // touch flag only trims forest instance counts — controls stay in this file for the controls worker.
    view = buildLevel(scene, world.level, { touch: !shell.desktop });
    camera.add(view.gun);
    if (!camera.parent) scene.add(camera);
    mountPads();
    phase = "intro";
    storyTimer = 3.2;
    story.textContent = world.level.stage.story;
    story.classList.remove("hide");
    setHudVisible(true);
    refreshHud();
    toast(root, world.level.stage.name, 900, "#38bdf8");
    gameAudio.unlock();
    gameAudio.setTheme("lava");
    gameAudio.startMusic();
  };

  const refreshHud = (): void => {
    const p = world.player;
    chipHp.textContent = `HP ${Math.ceil(p.hp)}`;
    chipHp.classList.toggle("warn", p.hp <= 30);
    chipAmmo.textContent = `Ammo ${p.ammo}`;
    chipAmmo.classList.toggle("warn", p.ammo < 8);
    chipWeapon.textContent = WEAPONS[p.weapon].name;
    chipStage.textContent = `S${world.level.stage.id}/${STAGE_COUNT}`;
    chipScore.textContent = `${p.score}`;
    const left = aliveCount(world) + (world.wavesLeft > 0 ? world.wavesLeft * 4 : 0);
    chipThreat.textContent = world.coreSealed ? "Core sealed" : `Threat ${left}`;
  };

  const handleEvents = (events: GameEvent[]): void => {
    for (const ev of events) {
      if (ev.type === "shoot" && ev.fromPlayer) {
        gameAudio.shoot();
        kick = 1;
        if (view) view.muzzle.intensity = 2.2;
      } else if (ev.type === "shoot") {
        gameAudio.slash();
      } else if (ev.type === "hit") {
        const pts = flashHit(scene, ev.x, ev.y, ev.z, ev.fromPlayer ? 0xfde68a : 0xf87171);
        sparks.push({ pts, life: 0.35 });
        if (ev.fromPlayer) gameAudio.hit();
      } else if (ev.type === "kill") {
        gameAudio.coin();
        toast(root, `+${ev.score}`, 700, "#fbbf24");
      } else if (ev.type === "hurt") {
        gameAudio.hit();
        dmg.classList.add("on");
        window.setTimeout(() => dmg.classList.remove("on"), 180);
      } else if (ev.type === "pickup") {
        gameAudio.coin();
        toast(
          root,
          ev.kind === "health" ? "+Heal potion" : ev.kind === "ammo" ? "+Ammo" : `Got ${WEAPONS[ev.kind as WeaponId].name}`,
          800,
          "#4ade80"
        );
      } else if (ev.type === "wave") {
        toast(root, `Wave ${ev.n}`, 900, "#f97316");
      } else if (ev.type === "core") {
        gameAudio.coin();
        toast(root, "Rift core sealed!", 1000, "#22d3ee");
      } else if (ev.type === "win") {
        phase = "end";
        endTimer = 0;
        const next = stageIndex + 1;
        if (next < STAGE_COUNT) saveProgress(next);
        else saveProgress(STAGE_COUNT - 1);
        unlocked = Math.max(unlocked, Math.min(next, STAGE_COUNT - 1));
        saveBest(`aurora-breach-s${world.level.stage.id}`, world.player.score);
        confetti = new Confetti(scene, new THREE.Vector3(world.player.x, 1.5, world.player.z), 6, 70);
        gameAudio.stopMusic();
        window.setTimeout(() => showEnd(true), 700);
      } else if (ev.type === "lose") {
        phase = "end";
        endTimer = 0;
        gameAudio.stopMusic();
        window.setTimeout(() => showEnd(false), 500);
      }
    }
  };

  const showEnd = async (won: boolean): Promise<void> => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    disposePads();
    setHudVisible(false);
    story.classList.add("hide");
    const last = stageIndex >= STAGE_COUNT - 1;
    const title = won ? (last ? "Station Secured!" : "Sector Clear!") : "Cadet Down";
    const detail = won
      ? `${world.level.stage.name}\nScore ${world.player.score}${last ? "\nThe Chronophage Heart is sealed. Aurora is safe." : ""}`
      : `The Chronophage holds ${world.level.stage.name}.\nScore ${world.player.score}`;
    const options = won
      ? last
        ? [
            { label: "Play again", sub: "From Docking Bay", color: "#16a34a", value: "again" as const },
            { label: "Arcade menu", color: "#6d5dfc", value: "menu" as const },
          ]
        : [
            { label: "Next sector", sub: STAGES[stageIndex + 1].name, color: "#0ea5e9", value: "next" as const },
            { label: "Replay", color: "#16a34a", value: "again" as const },
            { label: "Arcade menu", color: "#6d5dfc", value: "menu" as const },
          ]
      : [
          { label: "Retry", color: "#16a34a", value: "again" as const },
          { label: "Sector select", color: "#0ea5e9", value: "select" as const },
          { label: "Arcade menu", color: "#6d5dfc", value: "menu" as const },
        ];
    const choice = await showPicker<"next" | "again" | "menu" | "select">(root, { title, subtitle: detail, options });
    if (choice === "menu") {
      cleanupLevel();
      onExit();
      return;
    }
    if (choice === "next") beginStage(stageIndex + 1);
    else if (choice === "again") beginStage(stageIndex);
    else await openMenu();
  };

  const openMenu = async (): Promise<void> => {
    phase = "menu";
    setHudVisible(false);
    story.classList.add("hide");
    disposePads();
    if (document.pointerLockElement) document.exitPointerLock?.();
    gameAudio.stopMusic();
    const options = [
      { label: "Continue", sub: STAGES[unlocked].name, color: "#0ea5e9", value: unlocked },
      { label: "New campaign", sub: "From Docking Bay Alpha", color: "#16a34a", value: 0 },
      ...STAGES.filter((_, i) => i <= unlocked).map((s, i) => ({
        label: `${s.id}. ${s.name}`,
        sub: s.blurb,
        color: "#334155",
        value: i,
      })),
    ];
    // Deduplicate continue/new when unlocked is 0
    const unique = options.filter((o, i, arr) => arr.findIndex((x) => x.value === o.value && x.label === o.label) === i);
    const pick = await showPicker<number>(root, {
      title: "Aurora Breach",
      subtitle: "Cadet Mira · Pulse Guard\nSeal ten rift cores before Station Aurora falls out of time.",
      options: [
        ...unique.slice(0, 2),
        ...unique.slice(2).map((o) => ({ ...o, color: o.value === unlocked ? "#475569" : "#1e293b" })),
        { label: "Arcade menu", color: "#6d5dfc", value: -1 },
      ],
    });
    if (pick < 0) {
      cleanupLevel();
      onExit();
      return;
    }
    beginStage(pick);
  };

  const readInput = (): Input => {
    let forward = 0;
    let strafe = 0;
    let cycle = 0;
    let select = -1;
    let fire = firing || pendingFire;
    pendingFire = false;

    if (shell.desktop) {
      if (keys.down("KeyW") || keys.down("ArrowUp")) forward += 1;
      if (keys.down("KeyS") || keys.down("ArrowDown")) forward -= 1;
      if (keys.down("KeyD") || keys.down("ArrowRight")) strafe += 1;
      if (keys.down("KeyA") || keys.down("ArrowLeft")) strafe -= 1;
      if (keys.down("Space")) fire = true;
      if (keys.pressed("Space")) fire = true;
      if (keys.pressed("KeyE") || keys.pressed("KeyQ")) cycle = keys.pressed("KeyE") ? 1 : -1;
      if (keys.pressed("Digit1")) select = 0;
      if (keys.pressed("Digit2")) select = 1;
      if (keys.pressed("Digit3")) select = 2;
      if (keys.pressed("Digit4")) select = 3;
    }

    if (moveStick) {
      const v = moveStick.vec();
      // Stick y is screen-down; invert for forward. Movement is relative to look/crosshair yaw.
      forward += -v.y;
      strafe += v.x;
    }
    if (fireBtn?.held() || fireBtn?.pressed()) fire = true;
    if (cycleBtn?.pressed()) cycle = 1;

    const lx = lookDx;
    const ly = lookDy;
    lookDx = 0;
    lookDy = 0;
    return {
      forward: clamp(forward, -1, 1),
      strafe: clamp(strafe, -1, 1),
      lookX: lx,
      lookY: ly,
      fire,
      cycle,
      select,
    };
  };

  shell.onFrame((dt) => {
    if (phase === "menu") {
      renderer.render(scene, camera);
      return;
    }

    if (phase === "intro") {
      storyTimer -= dt;
      if (storyTimer <= 0) {
        phase = "play";
        story.classList.add("hide");
        if (shell.desktop) toast(root, "Click to capture mouse", 1200, "#94a3b8");
      }
    }

    if (phase === "play" || phase === "intro") {
      // Movement and look work during the story beat; firing waits until play.
      const input = readInput();
      if (phase === "intro") input.fire = false;
      const moving = Math.hypot(input.forward, input.strafe) > 0.1;
      bob = moving ? Math.sin(world.time * 10) : bob * 0.9;
      kick = Math.max(0, kick - dt * 6);
      if (view) view.muzzle.intensity = Math.max(0, view.muzzle.intensity - dt * 8);

      const events = step(world, input, dt);
      handleEvents(events);
      refreshHud();
      view?.sync(world, bob, kick);
      syncCamera(camera, world.player, bob);
    }

    if (confetti) {
      confetti.update(dt);
      if (confetti.done) confetti = null;
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      sparks[i].life -= dt;
      const mat = sparks[i].pts.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, sparks[i].life * 2);
      if (sparks[i].life <= 0) {
        scene.remove(sparks[i].pts);
        sparks[i].pts.geometry.dispose();
        mat.dispose();
        sparks.splice(i, 1);
      }
    }

    endTimer += dt;
    renderer.render(scene, camera);
  });

  void openMenu();

  return () => {
    gameAudio.stopMusic();
    disposePads();
    cleanupLevel();
    shell.dispose();
  };
}
