import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addPadButton, Keys } from "../kit/controls";
import { startShell } from "../kit/shell";
import { addLights, disposeScene, gradientTexture } from "../kit/three";
import { addExitButton, el, showPicker } from "../kit/ui";
import { CONTRACTS, SAFE_DRIFT, SAFE_FALL, fly, landingPoints, spawn } from "./physics";
import { buildLander, buildSite, buildSky } from "./scenery";
import "./style.css";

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
  camera.position.set(0, 9.05, 25);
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
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshBasicMaterial({ color: 0xfab777 }), 25);
  dust.visible = false;
  scene.add(dust);
  const particle = new THREE.Object3D();
  const keys = new Keys();
  const dock = el("div", "moon-dock", "", root);
  const left = addPadButton(dock, { left: "0", bottom: "0" }, "◀", "#384661", 0.82);
  const right = addPadButton(dock, { right: "0", bottom: "0" }, "▶", "#384661", 0.82);
  const lift = addPadButton(dock, { left: "50%", bottom: "0" }, "LIFT", "#a24e26", 1.0);
  lift.el.classList.add("moon-lift");
  for (const [pad, label] of [[left, "Thrust left"], [right, "Thrust right"], [lift, "Lift and drag to steer"]] as const) {
    pad.el.setAttribute("role", "button");
    pad.el.setAttribute("aria-label", label);
  }
  let dragStart = 0, dragSide = 0;
  lift.el.addEventListener("pointerdown", e => { dragStart = e.clientX; dragSide = 0; });
  lift.el.addEventListener("pointermove", e => {
    if (lift.held()) dragSide = THREE.MathUtils.clamp((e.clientX - dragStart) / 30, -1, 1);
  });
  const readout = el("div", "moon-readout", "", root);
  const place = el("div", "moon-contract", "", readout);
  const telemetry = el("div", "moon-instruments", "", readout);
  function instrument(label: string): HTMLElement {
    const meter = el("div", "", "", telemetry);
    el("small", "", label, meter);
    return el("b", "", "", meter);
  }
  const fuel = instrument("Fuel"), altitude = instrument("Height"), descent = instrument("Down"), drift = instrument("Drift");
  const status = el("div", "moon-status", "", root);
  addExitButton(root, onExit);
  let index = 0, contract = CONTRACTS[0], flight = spawn(contract);
  let site: THREE.Group | null = null;
  let phase: "brief" | "fly" | "feedback" | "result" = "brief";
  let total = 0, feedback = 0, pulse = 0, leftPulse = 0, rightPulse = 0, disposed = false;
  let hudClock = 0;

  function instruments(): void {
    fuel.textContent = Math.ceil(flight.fuel) + "%";
    fuel.classList.toggle("warn", flight.fuel < 25);
    altitude.textContent = Math.max(0, flight.y).toFixed(1) + " m";
    descent.textContent = Math.max(0, -flight.vy).toFixed(1);
    drift.textContent = Math.abs(flight.vx).toFixed(1);
    descent.classList.toggle("warn", -flight.vy > SAFE_FALL);
    drift.classList.toggle("warn", Math.abs(flight.vx) > SAFE_DRIFT);
  }
  function stage(i: number): void {
    index = i;
    contract = CONTRACTS[i];
    flight = spawn(contract);
    if (site) {
      scene.remove(site);
      disposeScene(site);
    }
    site = buildSite(contract);
    scene.add(site);
    phase = "brief";
    ship.visible = true;
    dust.visible = false;
    pulse = leftPulse = rightPulse = 0;
    place.textContent = `${i + 1}/${CONTRACTS.length} · ${contract.name}`;
    status.textContent = "";
    instruments();
  }
  async function briefing(): Promise<void> {
    await showPicker(root, {
      title: index === 0 ? "Moonbound Express" : contract.name,
      subtitle: `Delivery ${index + 1} · ${contract.cargo} to ${contract.name}.\nLand on the glowing strip. Keep descent under ${SAFE_FALL} m/s and drift under ${SAFE_DRIFT} m/s.`,
      options: [{ label: "Start descent", sub: shell.desktop ? "← → steer · Space lifts" : "Hold Lift and slide to steer", color: "#a9542b", value: true }],
    });
    if (disposed) return;
    gameAudio.unlock();
    phase = "fly";
    status.textContent = shell.desktop ? "← → steer · Space lifts" : "Hold Lift and slide to steer";
  }
  async function report(): Promise<void> {
    phase = "result";
    const landed = flight.result === "landed", last = index === CONTRACTS.length - 1;
    const detail = landed
      ? `${contract.cargo} delivered · +${landingPoints(flight)} points\nTotal ${total} · Best ${Math.max(total, getBest("moon"))}`
      : flight.result === "rough" ? "Both landing feet must touch the glowing strip."
      : flight.result === "lost" ? "Stay over the landing zone. Short thrusts will keep you close."
      : `Touchdown at ${Math.abs(flight.vy).toFixed(1)} m/s down and ${Math.abs(flight.vx).toFixed(1)} m/s sideways. Aim below ${SAFE_FALL} down and ${SAFE_DRIFT} sideways.`;
    const next = await showPicker(root, {
      title: landed ? last ? "All cargo delivered!" : "Cargo delivered!" : flight.result === "lost" ? "Out of range" : "Bumpy landing",
      subtitle: detail,
      options: [{ label: landed ? last ? "Fly again" : "Next delivery" : "Retry delivery", color: "#a9542b", value: true }, { label: "Menu", color: "#45536f", value: false }],
    });
    if (disposed) return;
    if (!next) return onExit();
    if (landed && last) total = 0;
    stage(landed ? (index + 1) % CONTRACTS.length : index);
    if (landed) void briefing();
    else { phase = "fly"; status.textContent = "Guide both feet onto the strip"; }
  }
  function finish(): void {
    phase = "feedback";
    feedback = 0;
    const landed = flight.result === "landed";
    if (landed) {
      total += landingPoints(flight);
      saveBest("moon", total);
      gameAudio.coin();
    } else {
      gameAudio.hit();
      if (flight.result !== "lost") dust.visible = true;
    }
    status.textContent = landed ? "Touchdown · Cargo secure" : flight.result === "lost" ? "Flight path lost" : "Landing interrupted";
  }
  shell.onFrame((dt, time) => {
    let side = 0, boosting = false;
    if (phase === "fly") {
      if (left.pressed()) leftPulse = 0.12;
      if (right.pressed()) rightPulse = 0.12;
      if (lift.pressed()) pulse = 0.16;
      const leftOn = left.held() || leftPulse > 0 || keys.down("ArrowLeft") || keys.down("KeyA");
      const rightOn = right.held() || rightPulse > 0 || keys.down("ArrowRight") || keys.down("KeyD");
      side = Number(rightOn) - Number(leftOn) || (lift.held() ? dragSide : 0);
      boosting = lift.held() || pulse > 0 || keys.down("Space") || keys.down("ArrowUp") || keys.down("KeyW");
      const available = flight.fuel > 0;
      pulse -= dt; leftPulse -= dt; rightPulse -= dt;
      fly(flight, contract, side, boosting, dt);
      if (!available) { side = 0; boosting = false; }
      if (flight.result !== "flying") finish();
      hudClock -= dt;
      if (hudClock <= 0 || flight.result !== "flying") {
        instruments();
        hudClock = 0.09;
      }
    }
    if (phase === "feedback") {
      feedback += dt;
      if (dust.visible) {
        for (let i = 0; i < dust.count; i++) {
          const angle = i * 2.4;
          particle.position.set(flight.x + Math.cos(angle) * feedback * (1.5 + i % 3), flight.y + feedback * (2.7 + i % 4) - 4 * feedback * feedback, Math.sin(angle) * feedback);
          particle.scale.setScalar(Math.max(0, 1 - feedback * 0.74));
          particle.updateMatrix();
          dust.setMatrixAt(i, particle.matrix);
        }
        dust.instanceMatrix.needsUpdate = true;
      }
      if (feedback > 1.12) void report();
    }
    ship.position.set(flight.x, flight.y, 0);
    ship.rotation.z = THREE.MathUtils.damp(ship.rotation.z, flight.result === "rough" || flight.result === "hard" ? -0.65 : -side * 0.15, 9, dt);
    flame.visible = boosting && phase === "fly";
    flame.scale.y = 0.88 + 0.22 * Math.sin(time * 49);
    jets[0].visible = phase === "fly" && side > 0.2;
    jets[1].visible = phase === "fly" && side < -0.2;
    const inPad = Math.abs(flight.x - contract.padX) < contract.padWidth / 2;
    shadow.visible = inPad;
    shadow.position.set(flight.x, 0.065, 0);
    shadow.scale.set(1 - Math.min(0.47, flight.y * 0.034), 0.53, 1);
    renderer.render(scene, camera);
  });
  stage(0);
  void briefing();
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
