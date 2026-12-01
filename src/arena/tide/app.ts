import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addJoystick, Keys, keyVec, padSize } from "../kit/controls";
import { startShell } from "../kit/shell";
import { disposeScene } from "../kit/three";
import { addExitButton, el, showPicker, toast } from "../kit/ui";
import { boat, chart, raft, sea, spray, veil } from "./art";
import { BOUNDS, CONTRACTS, fuseLeft, launchRescue, rescueMedal, rescueScore, rescueStars, steerTug, swell, tidalFlow, type WaterPoint } from "./rules";
import "./style.css";

const TIER_COLORS = ["#1c8a72", "#2a7fa3", "#5a6fbd", "#8b59ad", "#b24c43"];
const stars = (n: number): string => `<span class="td-stars">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;
const dots = (n: number): string => `<span class="td-dots">${"●".repeat(n)}<i>${"●".repeat(5 - n)}</i></span>`;

export function start(onExit: () => void): () => void {
  const shell = startShell("#297e89");
  const { root, renderer } = shell;
  renderer.shadowMap.enabled = false;
  root.classList.add("tidal-drift");
  const keys = new Keys();
  const { scene, water } = sea();
  const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 120);
  const CAM = new THREE.Vector3(0, 31, 20);
  camera.position.copy(CAM);
  camera.lookAt(0, 0, 0);
  const { group: ship, rope, pointer } = boat();
  scene.add(ship, rope, pointer);
  const foam = spray();
  scene.add(foam.mesh);
  const mist = veil();
  scene.add(mist.mesh);
  let contract = 0,
    s = launchRescue(CONTRACTS[0]);
  let site = chart(s.contract);
  scene.add(site.group);
  let rafts: ReturnType<typeof raft>[] = [];
  let labelHeight = 0.95;
  let phase: "pick" | "rescue" | "finish" = "pick";
  let disposed = false;
  let waypoint: WaterPoint | null = null;
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.37, 24), new THREE.MeshBasicMaterial({ color: 0xffe3a2 }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);

  // Instrument panel, objective strip and (on touch screens) a thumb stick.
  const panel = el("div", "td-panel", "", root);
  const cell = (label: string): HTMLElement => {
    const box = el("div", "td-cell", "", panel);
    el("small", "", label, box);
    return el("b", "", "", box);
  };
  const safeEl = cell("Safe"),
    clockEl = cell("Time"),
    tideEl = cell("Tide"),
    speedEl = cell("Knots"),
    bumpEl = cell("Bumps");
  tideEl.innerHTML = `<i class="td-arrow">➤</i><span></span>`;
  speedEl.innerHTML = `<span></span><i class="td-bar"><i></i></i>`;
  const tideArrow = tideEl.firstElementChild as HTMLElement,
    tideWord = tideEl.lastElementChild as HTMLElement;
  const speedNum = speedEl.firstElementChild as HTMLElement,
    speedBar = speedEl.querySelector(".td-bar i") as HTMLElement;
  const strip = el("div", "td-strip", "", root);
  const stick = shell.desktop ? null : addJoystick(root, { left: "max(18px,env(safe-area-inset-left))", bottom: "max(18px,env(safe-area-inset-bottom))" }, "#f16936", 1.15);
  if (stick) strip.style.setProperty("--stick", padSize(1.15));
  const exit = addExitButton(root, onExit);
  let flash = "",
    flashUntil = 0,
    hudClock = 0,
    lastBeep = 0;
  // Game feel: camera shake, a squash pulse on the hull, and the wake.
  let shake = 0,
    punch = 0,
    wakeGap = 0,
    lean = 0,
    lastSpeed = 0,
    pitch = 0;
  const camAt = new THREE.Vector2();
  const sinking = new Map<number, number>();

  function controls(show: boolean) {
    for (const node of [panel, strip, exit, stick?.el]) if (node) node.style.display = show ? "" : "none";
  }

  function replaceRafts() {
    for (const r of rafts) {
      scene.remove(r.group);
      disposeScene(r.group);
    }
    rafts = s.contract.rafts.map((p) => {
      const r = raft(p);
      r.label.scale.set(labelHeight * 2.55, labelHeight, 1);
      scene.add(r.group);
      return r;
    });
  }

  function begin(index: number) {
    contract = index;
    s = launchRescue(CONTRACTS[index]);
    const c = s.contract;
    scene.remove(site.group);
    disposeScene(site.group);
    site = chart(c);
    site.portLabel.scale.set(labelHeight * 3.9, labelHeight, 1);
    scene.add(site.group);
    replaceRafts();
    sinking.clear();
    mist.mesh.visible = !!(c.night || c.sight);
    const u = mist.uniforms;
    u.tint.value.setHex(c.night ? 0x040a1c : 0xd3dfdf);
    u.dark.value = c.night ? 0.88 : 0.96;
    u.sight.value = c.night ? 2.6 : (c.sight ?? 5);
    u.beam.value = c.night ? 9.5 : 0;
    u.port.value.set(c.port.x, c.port.z);
    phase = "rescue";
    flashUntil = lastBeep = 0;
    waypoint = null;
    controls(true);
    gameAudio.unlock();
    gameAudio.startMusic();
    toast(root, "Cast off!", 700, "#fff1c9");
    if (shell.desktop) {
      flash = "WASD or arrows steer · click the water to set a course";
      flashUntil = 5;
    } else {
      flash = "Stick steers · or tap the water to set a course";
      flashUntil = 5;
    }
  }
  async function choose() {
    phase = "pick";
    controls(false);
    const index = await showPicker(root, {
      title: "Tidal Drift",
      subtitle: "Reach an SOS raft, then tow it home to the harbour ring. Your tug has momentum: ease off early, and mind the tide.",
      options: [
        ...CONTRACTS.map((c, i) => {
          const best = getBest("tide2-" + c.id);
          return {
            label: `${i + 1}. ${c.name}`,
            sub: `${dots(c.difficulty)} ${c.hazard}<br>${best ? `${stars(getBest("tide2-stars-" + c.id))} best ${best}` : `${c.rafts.length} rescues · ${c.seconds} s`}`,
            color: TIER_COLORS[c.difficulty - 1],
            value: i,
          };
        }),
        { label: "‹ Menu", color: "#395367", value: -1 },
      ],
    });
    if (!disposed) {
      if (index === -1) onExit();
      else begin(index);
    }
  }
  async function finish() {
    phase = "finish";
    controls(false);
    gameAudio.stopMusic();
    const c = s.contract;
    const score = rescueScore(s),
      medal = rescueMedal(s),
      earned = rescueStars(s);
    const record = saveBest("tide2-" + c.id, score);
    saveBest("tide2-stars-" + c.id, earned);
    if (earned) [523, 659, 784].slice(0, earned).forEach((f, i) => window.setTimeout(() => gameAudio.playNote(f), i * 150));
    else gameAudio.hit();
    const hint =
      earned === 3
        ? "A perfect rescue."
        : earned === 2
          ? `Gold needs ${Math.ceil(c.seconds * 0.25)} s left on the clock and fewer than 3 bumps.`
          : s.lost.length
            ? "Go for the raft with the red ring first: it sinks soonest."
            : "Tow every raft home before the clock runs out.";
    const next = earned >= 2 && contract < CONTRACTS.length - 1;
    const action = await showPicker(root, {
      title: medal === "Time up" ? (s.lost.length ? "Rafts lost" : "Time up") : medal + " rescue medal",
      subtitle:
        `${stars(earned)}<span class="td-stats"><span><b>${s.saved.length}/${c.rafts.length}</b>rescued</span><span><b>${Math.ceil(s.left)} s</b>to spare</span>` +
        `<span><b>${s.strikes}</b>bumps</span><span><b>${score}</b>points</span></span>` +
        `<span class="td-note">${record && score ? "New best! · " : `Best ${getBest("tide2-" + c.id)} · `}${hint}</span>`,
      options: [
        ...(next ? [{ label: "Next contract ›", sub: CONTRACTS[contract + 1].name, color: TIER_COLORS[CONTRACTS[contract + 1].difficulty - 1], value: 3 }] : []),
        { label: "↻ Sail again", color: next ? "#286985" : TIER_COLORS[c.difficulty - 1], value: 0 },
        { label: "Contracts", color: "#3c5f7c", value: 1 },
        { label: "‹ Menu", color: "#48516a", value: 2 },
      ],
    });
    if (disposed) return;
    if (action === 0) begin(contract);
    else if (action === 3) begin(contract + 1);
    else if (action === 1) void choose();
    else onExit();
  }

  const ray = new THREE.Raycaster(),
    ndc = new THREE.Vector2(),
    hit = new THREE.Vector3();
  const seaLevel = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const chartCourse = (e: PointerEvent) => {
    if (phase !== "rescue") return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(seaLevel, hit)) return;
    waypoint = { x: THREE.MathUtils.clamp(hit.x, -BOUNDS.x, BOUNDS.x), z: THREE.MathUtils.clamp(hit.z, -BOUNDS.z, BOUNDS.z) };
    // Labels sit above the water. Tapping one should set a course to its raft or dock.
    const focus = (p: WaterPoint, y: number) => {
      hit.set(p.x, y, p.z).project(camera);
      return Math.hypot(((hit.x - ndc.x) * r.width) / 2, ((hit.y - ndc.y) * r.height) / 2);
    };
    const options = s.cargo < 0 ? s.contract.rafts.filter((_, i) => !s.saved.includes(i) && !s.lost.includes(i)) : [s.contract.port];
    let nearest = 24;
    for (const p of options) {
      const dist = focus(p, 1.2);
      if (dist < nearest) {
        nearest = dist;
        waypoint = { x: p.x, z: p.z };
      }
    }
  };
  renderer.domElement.addEventListener("pointerdown", chartCourse);
  shell.onResize(() => {
    const { w, h } = shell.size();
    const halfW = Math.max(15.5, (8.55 * w) / h),
      halfH = (halfW * h) / w;
    labelHeight = (23 * 2 * halfH) / h;
    site.portLabel.scale.set(labelHeight * 3.9, labelHeight, 1);
    for (const r of rafts) r.label.scale.set(labelHeight * 2.55, labelHeight, 1);
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });

  /** The place the crew should head for next: the raft that sinks soonest, else the nearest, else home. */
  function objective(): WaterPoint | null {
    const c = s.contract;
    if (s.cargo >= 0) return c.port;
    let best = -1,
      rank = Infinity;
    c.rafts.forEach((p, i) => {
      if (s.saved.includes(i) || s.lost.includes(i)) return;
      const score = p.fuse ? fuseLeft(s, i) - 1000 : Math.hypot(p.x - s.x, p.z - s.z);
      if (score < rank) {
        rank = score;
        best = i;
      }
    });
    return best < 0 ? null : c.rafts[best];
  }

  function splash(x: number, z: number, power: number) {
    for (let i = 0; i < 12; i++) {
      const a = i * 0.52 + power;
      foam.emit(x, z, Math.cos(a) * (1.4 + (i % 3)) * power, Math.sin(a) * (1.4 + (i % 3)) * power, 0.2 + (i % 4) * 0.05, 0.7);
    }
  }

  function updateHud() {
    const c = s.contract;
    safeEl.textContent = `${s.saved.length}/${c.rafts.length}`;
    const secs = Math.ceil(s.left);
    clockEl.textContent = `${secs}`;
    clockEl.classList.toggle("warn", secs <= 10);
    const flow = tidalFlow(s),
      pace = Math.hypot(flow.x, flow.z);
    tideArrow.style.transform = `rotate(${Math.atan2(flow.z, flow.x).toFixed(2)}rad)`;
    tideWord.textContent = pace < 0.45 ? "calm" : pace < 0.85 ? "steady" : pace < 1.3 ? "strong" : "racing";
    tideEl.classList.toggle("warn", pace >= 1.3);
    const knots = Math.hypot(s.vx, s.vz) * 2;
    speedNum.textContent = knots.toFixed(0);
    speedBar.style.width = `${Math.min(100, knots * 7.5).toFixed(0)}%`;
    bumpEl.textContent = `${s.strikes}`;
    bumpEl.classList.toggle("warn", s.strikes >= 3);
    // The strip names the job in hand, and warns about the raft that is about to go under.
    let soon = Infinity;
    c.rafts.forEach((_, i) => {
      if (i !== s.cargo && !s.saved.includes(i) && !s.lost.includes(i)) soon = Math.min(soon, fuseLeft(s, i));
    });
    const urgent = soon < 12 && s.elapsed >= flashUntil;
    strip.classList.toggle("warn", urgent);
    strip.textContent = s.elapsed < flashUntil ? flash : urgent ? `A raft sinks in ${Math.ceil(soon)} s!` : s.cargo < 0 ? "Reach an SOS raft" : "Tow the raft to the harbour ring";
    if (urgent && Math.ceil(soon) !== lastBeep && soon < 6) {
      lastBeep = Math.ceil(soon);
      gameAudio.playNote(330);
    } else if (secs <= 10 && secs !== lastBeep && !urgent) {
      lastBeep = secs;
      gameAudio.playNote(660);
    }
  }

  shell.onFrame((dt, t) => {
    const c = s.contract;
    water.uniforms.clock.value = t;
    site.light.rotation.y = t * 0.68;
    site.pools.forEach((p, i) => (p.rotation.z = -t * (1.5 + i * 0.3)));
    if (phase === "rescue") {
      const a = keyVec(keys, 0),
        b = keyVec(keys, 1),
        j = stick?.vec() ?? { x: 0, y: 0 };
      let x = THREE.MathUtils.clamp(a.x + b.x + j.x, -1, 1),
        z = THREE.MathUtils.clamp(a.y + b.y + j.y, -1, 1);
      if (x || z) waypoint = null;
      if (waypoint) {
        const dx = waypoint.x - s.x,
          dz = waypoint.z - s.z,
          dist = Math.hypot(dx, dz);
        if (dist < 0.5) waypoint = null;
        else {
          // Ease off on the way in, so the tug does not sail straight past its mark.
          const ease = Math.min(1, 0.25 + dist / 3);
          x = (dx / dist) * ease;
          z = (dz / dist) * ease;
        }
      }
      const e = steerTug(s, x, z, dt);
      if (e) {
        waypoint = null;
        if (e === "bump" || e === "snag") {
          gameAudio.hit();
          flash = e === "bump" ? "Crunch! Steer round the rocks" : "The raft hit the rocks! Swing wider";
          shake = 0.55;
          punch = 1;
          const at = e === "bump" ? s : s.tow;
          splash(at.x, at.z, 1);
        } else if (e === "whirl") {
          gameAudio.slash();
          gameAudio.hit();
          flash = "Spun out by the whirlpool!";
          shake = 0.8;
          punch = 1;
          splash(s.x, s.z, 1.4);
        } else if (e === "pickup") {
          gameAudio.coin();
          flash = "Raft in tow · head for the harbour";
          punch = 0.6;
          splash(s.tow.x, s.tow.z, 0.5);
        } else if (e === "delivered") {
          gameAudio.coin();
          window.setTimeout(() => gameAudio.playNote(784), 120);
          flash = "Safe ashore!";
          punch = 0.8;
          toast(root, "Safe!", 600, "#d5ffbb");
        } else if (e === "lost") {
          gameAudio.slash();
          flash = "A raft went under…";
          shake = 0.3;
        }
        if (e !== "timeout") flashUntil = s.elapsed + 1.8;
      }
      for (const i of s.lost) if (!sinking.has(i)) sinking.set(i, 0);
      hudClock -= dt;
      if (hudClock <= 0 || e) {
        updateHud();
        hudClock = 0.1;
      }
      if (s.ended) void finish();
    }
    const now = s.elapsed;
    const fx = Math.sin(s.heading),
      fz = Math.cos(s.heading);
    const motion = Math.hypot(s.vx, s.vz);

    // Wake: foam peels off both quarters, faster and wider with speed.
    wakeGap += motion * dt;
    if (phase === "rescue" && wakeGap > 0.3 && motion > 1) {
      wakeGap = 0;
      for (const side of [-1, 1])
        foam.emit(s.x - fx * 0.75 + fz * side * 0.3, s.z - fz * 0.75 - fx * side * 0.3, fz * side * 0.9 - fx * 0.4, -fx * side * 0.9 - fz * 0.4, 0.1 + motion * 0.03, 0.9);
      if (s.cargo >= 0) foam.emit(s.tow.x, s.tow.z, 0, 0, 0.3, 0.7);
    }
    foam.update(dt);

    marker.visible = !!waypoint && phase === "rescue";
    if (waypoint) marker.position.set(waypoint.x, 0.04, waypoint.z);
    // The hull rides the swell, leans into its turns, lifts its bow under power and squashes on a knock.
    const accel = dt > 0 ? (motion - lastSpeed) / dt : 0;
    lastSpeed = motion;
    lean = THREE.MathUtils.damp(lean, -s.spin * 0.085, 7, dt);
    pitch = THREE.MathUtils.damp(pitch, THREE.MathUtils.clamp(-accel * 0.03, -0.16, 0.16), 6, dt);
    punch = Math.max(0, punch - dt * 2.6);
    shake = Math.max(0, shake - dt * 1.9);
    const rise = swell(c, s.x, s.z, now) * 1.6 + Math.sin(t * 3.4) * 0.02;
    const slope = (swell(c, s.x + fx * 0.6, s.z + fz * 0.6, now) - swell(c, s.x - fx * 0.6, s.z - fz * 0.6, now)) * 1.3;
    ship.position.set(s.x, rise, s.z);
    ship.rotation.set(pitch - slope + Math.sin(t * 2.7) * 0.02, s.heading, lean + Math.sin(t * 2.2) * 0.035, "YXZ");
    const squash = Math.sin(punch * Math.PI) * 0.22;
    ship.scale.set(1 + squash, 1 - squash * 0.8, 1 + squash);
    ship.visible = !(s.safeFor > 0 && Math.sin(s.safeFor * 22) > 0.55);

    const towing = s.cargo >= 0;
    rope.visible = towing;
    if (towing) {
      const sx = s.x - fx * 0.75,
        sz = s.z - fz * 0.75;
      rope.position.set((sx + s.tow.x) / 2, 0.2, (sz + s.tow.z) / 2);
      rope.scale.z = Math.max(0.05, Math.hypot(sx - s.tow.x, sz - s.tow.z));
      rope.rotation.y = Math.atan2(sx - s.tow.x, sz - s.tow.z);
    }
    const goal = phase === "rescue" ? objective() : null;
    pointer.visible = !!goal;
    if (goal) {
      const a = Math.atan2(goal.x - s.x, goal.z - s.z);
      pointer.position.set(s.x + Math.sin(a) * 1.55, 0.3, s.z + Math.cos(a) * 1.55);
      pointer.rotation.y = a;
      pointer.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
    }
    rafts.forEach(({ group, label, fuse }, i) => {
      const p = c.rafts[i];
      const down = sinking.get(i);
      if (down !== undefined) sinking.set(i, down + dt);
      group.visible = !s.saved.includes(i) && (down === undefined || down < 1.2);
      label.visible = i !== s.cargo && down === undefined;
      const x = i === s.cargo ? s.tow.x : p.x,
        z = i === s.cargo ? s.tow.z : p.z;
      group.position.set(x, swell(c, x, z, now) * 1.6 + Math.sin(t * 3 + i) * 0.025 - (down ?? 0) * 0.9, z);
      group.rotation.z = Math.sin(t * 2.5 + i) * 0.07 + (down ?? 0) * 0.5;
      if (i === s.cargo) group.rotation.y = Math.atan2(s.x - x, s.z - z);
      if (fuse) {
        const left = fuseLeft(s, i);
        fuse.visible = i !== s.cargo && left > 0;
        fuse.scale.setScalar(0.7 + THREE.MathUtils.clamp(left / (p.fuse ?? 1), 0, 1) * 0.75 + (left < 8 ? Math.sin(t * 12) * 0.08 : 0));
      }
      mist.uniforms.flares.value[i]?.set(x, z, group.visible && i !== s.cargo && down === undefined ? (c.night ? 1 : 0.85) : 0);
    });
    for (let i = rafts.length; i < 5; i++) mist.uniforms.flares.value[i].z = 0;
    site.dockRing.scale.setScalar(towing ? 1.04 + 0.12 * Math.sin(t * 4) : 1);

    const flow = tidalFlow(s),
      pace = Math.hypot(flow.x, flow.z) || 1;
    water.uniforms.tide.value.set(flow.x / pace, flow.z / pace);
    mist.uniforms.clock.value = t;
    mist.uniforms.boat.value.set(s.x, s.z);
    mist.uniforms.heading.value = s.heading;

    // Camera: leans ahead of the tug, pulls back a touch at speed and shudders on a knock.
    const playing = phase === "rescue";
    camAt.x = THREE.MathUtils.damp(camAt.x, playing ? s.x * 0.08 + s.vx * 0.1 : 0, 2.2, dt);
    camAt.y = THREE.MathUtils.damp(camAt.y, playing ? s.z * 0.08 + s.vz * 0.1 : 0, 2.2, dt);
    camera.zoom = THREE.MathUtils.damp(camera.zoom, playing ? 1.07 - Math.min(1, motion / 6) * 0.07 : 1, 2, dt);
    camera.position.set(CAM.x + camAt.x + Math.sin(t * 47) * shake * 0.3, CAM.y, CAM.z + camAt.y + Math.cos(t * 61) * shake * 0.3);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  });
  replaceRafts();
  void choose();
  return () => {
    disposed = true;
    gameAudio.stopMusic();
    renderer.domElement.removeEventListener("pointerdown", chartCourse);
    stick?.dispose();
    keys.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
