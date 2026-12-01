import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addPadButton, Keys, padSize } from "../kit/controls";
import { startShell } from "../kit/shell";
import { addLights, disposeScene, gradientTexture } from "../kit/three";
import { addExitButton, el, showPicker, toast } from "../kit/ui";
import { CEILING, CONTRACTS, SAFE_DRIFT, SAFE_TILT, clearance, fly, landingPoints, landingStars, padSpeed, padX, safeFall, settleGear, spawn, windAt, type FlightEvent } from "./physics";
import { buildLander, buildMarker, buildSite, buildSky, buildSpecks } from "./scenery";
import "./style.css";

const TIER_COLORS = ["#2f7d6b", "#3976a8", "#6a63b8", "#a2578f", "#b3502f"];
const stars = (n: number): string => `<span class="moon-stars">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;
const dots = (n: number): string => `<span class="moon-dots">${"●".repeat(n)}<i>${"●".repeat(5 - n)}</i></span>`;
/** A repeatable stand-in for Math.random, so particles never change the flight. */
const scatter = (n: number): number => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

export function start(onExit: () => void): () => void {
  const shell = startShell("#0d142d");
  const { root, renderer } = shell;
  renderer.shadowMap.enabled = false;
  root.classList.add("moon-express");
  const scene = new THREE.Scene();
  scene.background = gradientTexture("#101733", "#57475e");
  const lighting = addLights(scene, { sun: 0xffdeb0, hemiSky: 0xcadafc, hemiGround: 0x726281 });
  lighting.position.set(-11, 14, 8);
  const camera = new THREE.OrthographicCamera(-15, 15, 8, -8, 0.1, 100);
  const CAM = new THREE.Vector3(0, 9.05, 25);
  camera.position.copy(CAM);
  camera.lookAt(0, 5.65, 0);
  shell.onResize(() => {
    const { w, h } = shell.size();
    const span = Math.max(15.5, 29.5 * h / w);
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.right = span * w / h / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
  });
  buildSky(scene);
  const { ship, flame, jets } = buildLander();
  scene.add(ship);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x211d36, transparent: true, opacity: 0.38, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const specks = buildSpecks();
  scene.add(specks.mesh);
  const marker = buildMarker();
  scene.add(marker);
  const storm = el("div", "moon-storm", "", root);
  const keys = new Keys();

  // Two thumbs: steer on the left, the main engine on the right.
  const edge = "max(14px,env(safe-area-inset-left))", foot = "max(14px,env(safe-area-inset-bottom))";
  const left = addPadButton(root, { left: edge, bottom: foot }, "◀", "#384661", 0.9);
  const right = addPadButton(root, { left: `calc(${edge} + ${padSize(0.9)} + 12px)`, bottom: foot }, "▶", "#384661", 0.9);
  const lift = addPadButton(root, { right: "max(14px,env(safe-area-inset-right))", bottom: foot }, "LIFT", "#a24e26", 1.15);
  lift.el.classList.add("moon-lift");
  for (const [pad, label] of [[left, "Thrust left"], [right, "Thrust right"], [lift, "Lift: main engine"]] as const) {
    pad.el.setAttribute("role", "button");
    pad.el.setAttribute("aria-label", label);
  }
  const readout = el("div", "moon-readout", "", root);
  const place = el("div", "moon-contract", "", readout);
  const telemetry = el("div", "moon-instruments", "", readout);
  function instrument(label: string): HTMLElement {
    const meter = el("div", "", "", telemetry);
    el("small", "", label, meter);
    return el("b", "", "", meter);
  }
  const fuel = instrument("Fuel"), altitude = instrument("Height"), descent = instrument("Down"), drift = instrument("Drift"), wind = instrument("Wind");
  fuel.innerHTML = `<span></span><i class="moon-bar"><i></i></i>`;
  const fuelNum = fuel.firstElementChild as HTMLElement, fuelBar = fuel.querySelector(".moon-bar i") as HTMLElement;
  const status = el("div", "moon-status", "", root);
  status.style.setProperty("--pads", `calc(${padSize(0.9)} * 2 + 40px)`);
  const exit = addExitButton(root, onExit);
  const chrome = [left.el, right.el, lift.el, readout, status, exit];

  let index = 0, contract = CONTRACTS[0], flight = spawn(contract);
  let site: ReturnType<typeof buildSite> | null = null;
  let phase: "pick" | "fly" | "feedback" | "result" = "pick";
  let feedback = 0, pulse = 0, leftPulse = 0, rightPulse = 0, disposed = false;
  let hudClock = 0, hint = "", hintUntil = 0, warned = false, rumble = 0, emitted = 0, gust = 0;
  let shake = 0, crashLean = 0;
  const focus = new THREE.Vector3(0, 0, 1);

  function instruments(): void {
    const limit = safeFall(contract);
    fuelNum.textContent = `${Math.ceil(flight.fuel)}`;
    fuelBar.style.width = `${Math.min(100, (flight.fuel / contract.fuel) * 100).toFixed(0)}%`;
    fuel.classList.toggle("warn", flight.fuel < contract.fuel * 0.25);
    altitude.textContent = clearance(contract, flight).toFixed(1);
    altitude.classList.toggle("warn", flight.y > CEILING - 2.5);
    const pad = contract.pads[Math.min(flight.stop, contract.pads.length - 1)];
    const down = Math.max(0, -flight.vy), slide = Math.abs(flight.vx - padSpeed(pad, flight.t));
    descent.textContent = down.toFixed(1);
    drift.textContent = slide.toFixed(1);
    descent.className = down > limit ? "warn" : "ok";
    drift.className = slide > SAFE_DRIFT ? "warn" : "ok";
    const w = windAt(contract, flight.t);
    wind.parentElement!.style.display = contract.wind ? "" : "none";
    wind.textContent = `${w < -0.15 ? "◀ " : ""}${Math.abs(w * 10).toFixed(0)}${w > 0.15 ? " ▶" : ""}`;
    wind.classList.toggle("warn", Math.abs(w) > 0.9);
    place.textContent = `${index + 1}. ${contract.name}${contract.pads.length > 1 ? ` · stop ${Math.min(flight.stop + 1, contract.pads.length)}/${contract.pads.length}` : ""}`;
    status.textContent = flight.t < hintUntil ? hint
      : flight.y > CEILING - 2.5 ? "Too high! Let the engine rest"
      : flight.fuel <= 0 ? "Tank empty!"
      : flight.grounded ? "Parcel delivered · lift off for the next pad"
      : clearance(contract, flight) < 2.5 && Math.abs(flight.tilt) > SAFE_TILT * 0.8 ? "Level out before you touch down"
      : contract.pads.length > 1 ? "Land on the pad under the arrow" : "Land on the glowing pad";
  }
  function say(text: string, seconds = 2.2): void {
    hint = text;
    hintUntil = flight.t + seconds;
    hudClock = 0;
  }
  function stage(i: number): void {
    index = i;
    contract = CONTRACTS[i];
    flight = spawn(contract);
    if (site) {
      scene.remove(site.group);
      disposeScene(site.group);
    }
    site = buildSite(contract);
    scene.add(site.group);
    ship.visible = true;
    pulse = leftPulse = rightPulse = shake = crashLean = 0;
    warned = false;
    storm.style.opacity = contract.wind ? "1" : "0";
    for (const node of chrome) node.style.display = "";
    phase = "fly";
    gameAudio.unlock();
    toast(root, contract.name, 900, "#ffce93");
    const limit = safeFall(contract).toFixed(1);
    say(`Land slower than ${limit} · ${shell.desktop ? "← → steer · Space lifts" : "◀ ▶ steer · hold LIFT"}`, 5);
    instruments();
  }
  async function choose(): Promise<void> {
    phase = "pick";
    for (const node of chrome) node.style.display = "none";
    const pick = await showPicker(root, {
      title: "Moonbound Express",
      subtitle: "Fly the cargo down and land softly, level and on the pad. A full tank is heavy, so the lander gets livelier as it burns.",
      options: [
        ...CONTRACTS.map((c, i) => {
          const best = getBest("moon2-" + c.id);
          return {
            label: `${i + 1}. ${c.name}`,
            sub: `${dots(c.difficulty)} ${c.body}<br>${c.hazard}<br>${best ? `${stars(getBest("moon2-stars-" + c.id))} best ${best}` : `Cargo: ${c.cargo}`}`,
            color: TIER_COLORS[c.difficulty - 1],
            value: i,
          };
        }),
        { label: "‹ Menu", color: "#45536f", value: -1 },
      ],
    });
    if (disposed) return;
    if (pick < 0) onExit();
    else stage(pick);
  }
  async function report(): Promise<void> {
    phase = "result";
    for (const node of chrome) node.style.display = "none";
    const landed = flight.result === "landed", last = index === CONTRACTS.length - 1;
    const limit = safeFall(contract);
    const earned = landingStars(flight, contract), points = landed ? landingPoints(flight, contract) : 0;
    const record = landed && saveBest("moon2-" + contract.id, points);
    if (landed) saveBest("moon2-stars-" + contract.id, earned);
    const why = flight.result === "rough" ? (contract.canyon ? "You clipped the rock. Climb above the cliffs, line up, then sink straight down the slot." : "Both landing feet must be on the pad.")
      : flight.result === "lost" ? (flight.why === "dry" ? "The tank ran dry before the last stop. Use short bursts, not a long burn." : "You left the flight zone. Short bursts keep you close.")
      : flight.why === "tilt" ? "The lander tipped over. Let go of ◀ ▶ just before touchdown so it stands level."
      : flight.why === "drift" ? `Sliding sideways at ${Math.abs(flight.vx).toFixed(1)}. Cancel your drift to under ${SAFE_DRIFT}${contract.pads.some((p) => p.sway) ? ", matching the moving pad" : ""}.`
      : contract.fragile ? `The glass cracked at ${Math.abs(flight.vy).toFixed(1)} down. Fragile cargo needs under ${limit}.`
      : `Too fast: ${Math.abs(flight.vy).toFixed(1)} down. Brake earlier and touch down under ${limit}.`;
    const tips = earned === 3 ? "A perfect delivery."
      : `${flight.bounces || flight.impact > limit * 0.75 ? "A softer touchdown, with no bounce, earns a star. " : ""}${flight.fuel < contract.par ? `Finish with ${contract.par} fuel for a star.` : ""}`;
    const body = landed
      ? `${stars(earned)}<span class="moon-stats"><span><b>${flight.impact.toFixed(1)}</b>touchdown</span><span><b>${Math.floor(flight.fuel)}</b>fuel left</span><span><b>${flight.bounces}</b>bounces</span><span><b>${points}</b>points</span></span>` +
        `<span class="moon-note">${record ? "New best! · " : `Best ${getBest("moon2-" + contract.id)} · `}${tips}</span>`
      : `<span class="moon-note">${why}</span>`;
    const next = await showPicker(root, {
      title: landed ? (last ? "Every parcel delivered!" : "Cargo delivered!") : flight.result === "lost" ? "Flight lost" : flight.result === "rough" ? "Missed the pad" : "Crash landing",
      subtitle: body,
      options: [
        ...(landed && !last ? [{ label: "Next delivery ›", sub: CONTRACTS[index + 1].name, color: TIER_COLORS[CONTRACTS[index + 1].difficulty - 1], value: 1 }] : []),
        { label: landed ? "↻ Fly again" : "↻ Retry", color: landed && !last ? "#3c5f7c" : "#a9542b", value: 0 },
        { label: "Deliveries", color: "#4a5a86", value: 2 },
        { label: "‹ Menu", color: "#45536f", value: 3 },
      ],
    });
    if (disposed) return;
    if (next === 3) onExit();
    else if (next === 2) void choose();
    else stage(index + next);
  }
  function burst(count: number, color: number, power: number): void {
    for (let i = 0; i < count; i++) {
      const a = scatter(emitted++) * Math.PI;
      specks.emit(flight.x + Math.cos(a) * 0.5, flight.y + 0.15, Math.cos(a) * power * (0.6 + scatter(emitted++)), Math.sin(a) * power * 0.7, color, 1.3 + scatter(emitted++), 0.9, 4);
    }
  }
  function react(e: FlightEvent): void {
    const dustColor = new THREE.Color(contract.ground).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    if (e === "bounce") {
      gameAudio.jump();
      shake = 0.3;
      burst(8, dustColor, 2.2);
      say("Boing! A bit fast · ease it down");
    } else if (e === "stop") {
      gameAudio.coin();
      burst(8, dustColor, 1.6);
      toast(root, `Stop ${flight.stop} done!`, 700, "#84ffe3");
      say(contract.refuel ? `+${contract.refuel} fuel · lift off for the next pad` : "Lift off for the next pad", 3);
    } else if (e === "wrong") {
      gameAudio.slash();
      say("Wrong pad · follow the arrow", 3);
    } else if (e === "liftoff") {
      gameAudio.jump();
    } else if (e === "landed") {
      gameAudio.coin();
      [523, 659, 784].slice(0, landingStars(flight, contract)).forEach((f, i) => window.setTimeout(() => gameAudio.playNote(f), 200 + i * 150));
      burst(10, dustColor, 1.6);
      toast(root, "Touchdown!", 800, "#84ffe3");
    } else {
      gameAudio.hit();
      if (e !== "lost") {
        shake = 0.8;
        crashLean = flight.vx >= 0 ? -1 : 1;
        burst(18, 0xfab777, 4.5);
        burst(8, dustColor, 2.5);
      }
    }
    if (flight.result !== "flying") {
      phase = "feedback";
      feedback = 0;
      status.textContent = flight.result === "landed" ? "Touchdown · cargo secure" : flight.result === "lost" ? "Flight path lost" : "Landing failed";
    }
  }

  shell.onFrame((dt, time) => {
    let side = 0, boosting = false;
    if (phase === "fly") {
      if (left.pressed()) leftPulse = 0.12;
      if (right.pressed()) rightPulse = 0.12;
      if (lift.pressed()) pulse = 0.16;
      const leftOn = left.held() || leftPulse > 0 || keys.down("ArrowLeft") || keys.down("KeyA");
      const rightOn = right.held() || rightPulse > 0 || keys.down("ArrowRight") || keys.down("KeyD");
      side = Number(rightOn) - Number(leftOn);
      boosting = lift.held() || pulse > 0 || keys.down("Space") || keys.down("ArrowUp") || keys.down("KeyW");
      const available = flight.fuel > 0;
      pulse -= dt; leftPulse -= dt; rightPulse -= dt;
      const e = fly(flight, contract, side, boosting, dt);
      if (!available) { side = 0; boosting = false; }
      if (flight.grounded) boosting = false;
      if (e) react(e);
      if (!warned && flight.fuel < contract.fuel * 0.25) {
        warned = true;
        gameAudio.playNote(330);
        say("Fuel is low!", 2);
      }
      hudClock -= dt;
      if (hudClock <= 0 || e) {
        instruments();
        hudClock = 0.09;
      }
    }
    settleGear(flight, dt);
    if (phase === "feedback") {
      feedback += dt;
      if (feedback > 1.25) void report();
    }
    const flying = phase === "fly";
    const height = clearance(contract, flight);
    const ground = flight.y - height;

    // Exhaust, the dust it kicks up near the surface, and the wind's streaks.
    if (flying && boosting) {
      rumble -= dt;
      if (rumble <= 0) {
        gameAudio.slash();
        rumble = 0.24;
      }
      const sx = Math.sin(flight.tilt), cx = Math.cos(flight.tilt);
      for (let i = 0; i < 2; i++) {
        const j = scatter(emitted++) - 0.5;
        specks.emit(flight.x - sx * 0.1, flight.y + 0.05, flight.vx - sx * 5 + j * 1.6, flight.vy - cx * 5, i ? 0xffd28a : 0xff9a52, 1.1, 0.28);
      }
      if (height < 2.8 && scatter(emitted++) < 1.2 - height / 2.8) {
        const dir = scatter(emitted++) < 0.5 ? -1 : 1;
        specks.emit(flight.x + dir * 0.3, ground + 0.08, dir * (1.5 + 3 * scatter(emitted++)) * (1.3 - height / 2.8), 0.5 + scatter(emitted++), new THREE.Color(contract.ground).multiplyScalar(1.25).getHex(), 1.5, 0.8, 1.5);
      }
    }
    if (contract.wind && phase !== "pick") {
      const w = windAt(contract, flight.t);
      gust -= dt * (0.6 + Math.abs(w) * 3);
      if (gust <= 0 && Math.abs(w) > 0.1) {
        gust = 0.16;
        specks.emit(-Math.sign(w) * 16, 0.6 + scatter(emitted++) * 11, w * 14, 0, 0xe9b98e, 0.7, 2.6, 0, 7);
      }
    }
    specks.update(dt);

    // The hull leans with its tilt, squashes on its landing gear and stretches a touch under power.
    crashLean = THREE.MathUtils.damp(crashLean, flight.result === "rough" || flight.result === "hard" ? Math.sign(crashLean || 1) * 0.75 : 0, 7, dt);
    shake = Math.max(0, shake - dt * 1.8);
    ship.position.set(flight.x, flight.y - flight.gear * 0.35, 0);
    ship.rotation.z = -flight.tilt + crashLean;
    const stretch = flying && boosting ? 0.04 : 0;
    ship.scale.set(1 + flight.gear * 0.9 - stretch * 0.5, 1 - flight.gear * 1.3 + stretch, 1 + flight.gear * 0.9);
    flame.visible = boosting && flying;
    flame.scale.y = 0.88 + 0.22 * Math.sin(time * 49);
    jets[0].visible = flying && side > 0.2;
    jets[1].visible = flying && side < -0.2;
    shadow.visible = ground < 0.05 && height < 9;
    shadow.position.set(flight.x, 0.065, 0);
    shadow.scale.set(1 - Math.min(0.47, height * 0.034), 0.53, 1);

    site?.pads.forEach((pad, i) => {
      pad.group.position.x = padX(contract.pads[i], flight.t);
      (pad.strip.material as THREE.MeshBasicMaterial).color.setHex(i < flight.stop ? 0x5d6b80 : i === flight.stop ? 0x84ffe3 : 0xffb350);
    });
    const target = contract.pads[Math.min(flight.stop, contract.pads.length - 1)];
    marker.visible = flying && flight.stop < contract.pads.length;
    marker.position.set(padX(target, flight.t), 1.5 + 0.18 * Math.sin(time * 5), 0);

    // Camera: follows a little, leans into the lander's speed, closes in for the landing and shudders on impact.
    const close = phase === "pick" ? 0 : THREE.MathUtils.clamp(1 - height / 5, 0, 1) * (Math.abs(flight.x - padX(target, flight.t)) < 5 ? 1 : 0.3);
    focus.x = THREE.MathUtils.damp(focus.x, flight.x * (0.12 + 0.5 * close) + flight.vx * 0.2, 2.5, dt);
    focus.y = THREE.MathUtils.damp(focus.y, (flight.y - 5.6) * (0.1 + 0.55 * close) + flight.vy * 0.08, 2.5, dt);
    focus.z = THREE.MathUtils.damp(focus.z, 1 + 0.38 * close, 2.2, dt);
    camera.zoom = focus.z;
    camera.position.set(CAM.x + focus.x + Math.sin(time * 53) * shake * 0.25, CAM.y + focus.y + Math.cos(time * 67) * shake * 0.25, CAM.z);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  });
  site = buildSite(contract);
  scene.add(site.group);
  void choose();
  return () => {
    disposed = true;
    left.dispose();
    right.dispose();
    lift.dispose();
    keys.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
