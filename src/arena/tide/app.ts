import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { Keys, keyVec } from "../kit/controls";
import { startShell } from "../kit/shell";
import { disposeScene } from "../kit/three";
import { addExitButton, el, hud, showPicker } from "../kit/ui";
import { boat, harbour, raft } from "./art";
import { CONTRACTS, launchRescue, PORT, rescueMedal, rescueScore, steerTug, tidalFlow, type WaterPoint } from "./rules";

export function start(onExit: () => void): () => void {
  const shell = startShell("#297e89");
  const { root, renderer } = shell;
  renderer.shadowMap.enabled = false;
  const keys = new Keys();
  const { scene, water, dockRing, portLabel, light } = harbour();
  const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 120);
  camera.position.set(0, 31, 20);
  camera.lookAt(0, 0, 0);
  const { group: ship, rope, foam } = boat();
  scene.add(ship);
  const courseColors = ["#177464", "#32708b", "#7b5183"];
  let contract = 0,
    s = launchRescue(CONTRACTS[0]);
  let rafts: ReturnType<typeof raft>[] = [];
  let labelHeight = 0.95;
  let phase: "pick" | "rescue" | "finish" = "pick";
  let disposed = false;
  let waypoint: WaterPoint | null = null;
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.37, 24), new THREE.MeshBasicMaterial({ color: 0xffe3a2 }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  const board = hud(root, { right: "max(10px,env(safe-area-inset-right))", top: "12px" });
  const strip = el("div", "ar-chip", "", root);
  Object.assign(strip.style, {
    position: "absolute",
    bottom: "max(10px,env(safe-area-inset-bottom))",
    left: "50%",
    transform: "translateX(-50%)",
    pointerEvents: "none",
  });
  const exit = addExitButton(root, onExit);
  let flash = "",
    flashUntil = 0;

  function controls(show: boolean) {
    for (const node of [board.el, strip, exit]) node.style.display = show ? "" : "none";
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
    replaceRafts();
    phase = "rescue";
    flashUntil = 0;
    waypoint = null;
    controls(true);
    gameAudio.unlock();
    gameAudio.startMusic();
  }
  async function choose() {
    phase = "pick";
    controls(false);
    const index = await showPicker(root, {
      title: "Tidal Drift",
      subtitle:
        "Sail beside an SOS raft, then tow it to the harbour ring. Watch the current and steer around rocky shoals.\nTap the water to set a course or steer with arrows / WASD.",
      options: [
        ...CONTRACTS.map((c, i) => ({
          label: c.name,
          sub: `${c.rafts.length} rescues · ${["gentle tide", "crosscurrent", "strong tide"][i]}${getBest("tide-" + i) ? " · best " + getBest("tide-" + i) : ""}`,
          color: courseColors[i],
          value: i,
        })),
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
    const score = rescueScore(s),
      medal = rescueMedal(s);
    saveBest("tide-" + contract, score);
    const action = await showPicker(root, {
      title: medal === "Time up" ? medal : medal + " rescue medal",
      subtitle: `${s.contract.name} · ${s.saved.length} of ${s.contract.rafts.length} brought home\n${score} points · ${s.strikes} reef bumps · contract best ${Math.max(score, getBest("tide-" + contract))}`,
      options: [
        { label: "Sail again", color: courseColors[contract], value: 0 },
        { label: "Change contract", color: "#286985", value: 1 },
        { label: "‹ Menu", color: "#48516a", value: 2 },
      ],
    });
    if (disposed) return;
    if (action === 0) begin(contract);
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
    waypoint = { x: THREE.MathUtils.clamp(hit.x, -13.4, 13.4), z: THREE.MathUtils.clamp(hit.z, -7.1, 7.1) };
    // Labels sit above the water. Tapping one should set a course to its raft or dock.
    const focus = (p: WaterPoint, y: number) => {
      hit.set(p.x, y, p.z).project(camera);
      return Math.hypot(((hit.x - ndc.x) * r.width) / 2, ((hit.y - ndc.y) * r.height) / 2);
    };
    const options = s.cargo < 0 ? s.contract.rafts.filter((_, i) => !s.saved.includes(i)) : [PORT];
    let nearest = 24;
    for (const p of options) {
      const dist = focus(p, 1.2);
      if (dist < nearest) {
        nearest = dist;
        waypoint = { ...p };
      }
    }
  };
  renderer.domElement.addEventListener("pointerdown", chartCourse);
  shell.onResize(() => {
    const { w, h } = shell.size();
    const halfW = Math.max(15.5, (8.55 * w) / h),
      halfH = (halfW * h) / w;
    labelHeight = (23 * 2 * halfH) / h;
    portLabel.scale.set(labelHeight * 3.9, labelHeight, 1);
    for (const r of rafts) r.label.scale.set(labelHeight * 2.55, labelHeight, 1);
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });

  shell.onFrame((dt, t) => {
    water.uniforms.clock.value = t;
    light.rotation.y = t * 0.68;
    if (phase === "rescue") {
      const a = keyVec(keys, 0),
        b = keyVec(keys, 1);
      let x = a.x + b.x,
        z = a.y + b.y;
      if (x || z) waypoint = null;
      if (waypoint) {
        const dx = waypoint.x - s.x,
          dz = waypoint.z - s.z,
          dist = Math.hypot(dx, dz);
        if (dist < 0.34) waypoint = null;
        else {
          x = dx / Math.max(1, dist);
          z = dz / Math.max(1, dist);
        }
      }
      const e = steerTug(s, x, z, dt);
      if (e) {
        if (e === "bump") {
          gameAudio.hit();
          flash = "Reef ahead! Sail around it";
          waypoint = null;
        } else if (e === "pickup") {
          gameAudio.coin();
          flash = "Raft in tow · head for the harbour";
          waypoint = null;
        } else if (e === "delivered") {
          gameAudio.coin();
          flash = "Safe ashore!";
          waypoint = null;
        }
        flashUntil = s.elapsed + 1.3;
      }
      const flow = tidalFlow(s);
      const heading = (Math.round(Math.atan2(flow.z, flow.x) / (Math.PI / 4)) + 8) % 8;
      board.set("saved", `${s.saved.length} / ${s.contract.rafts.length} safe`);
      board.set("clock", `${Math.ceil(s.left)} s · tide ${["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"][heading]}`);
      strip.textContent = s.elapsed < flashUntil ? flash : s.cargo < 0 ? "Reach an SOS raft" : "Tow the raft to the harbour ring";
      if (s.ended) void finish();
    }
    marker.visible = !!waypoint && phase === "rescue";
    if (waypoint) marker.position.set(waypoint.x, 0.04, waypoint.z);
    rope.visible = s.cargo >= 0;
    const motion = Math.hypot(s.vx, s.vz);
    foam.visible = motion > 1;
    foam.scale.set(1, 1, 0.66 + Math.min(1, motion / 5) * 0.45 + Math.sin(t * 7) * 0.05);
    ship.position.set(s.x, Math.sin(t * 3.4) * 0.035, s.z);
    ship.rotation.set(Math.sin(t * 2.7) * 0.035, s.heading, Math.sin(t * 2.2) * 0.045, "YXZ");
    ship.scale.setScalar(s.safeFor > 2 ? 1 + Math.sin(s.safeFor * 20) * 0.06 : 1);
    rafts.forEach(({ group, label }, i) => {
      group.visible = !s.saved.includes(i);
      label.visible = i !== s.cargo;
      const p = s.contract.rafts[i];
      const x = i === s.cargo ? s.x - Math.sin(s.heading) * 1.85 : p.x;
      const z = i === s.cargo ? s.z - Math.cos(s.heading) * 1.85 : p.z;
      group.position.set(x, Math.sin(t * 3 + i) * 0.045, z);
      group.rotation.z = Math.sin(t * 2.5 + i) * 0.07;
    });
    dockRing.scale.setScalar(s.cargo < 0 ? 1 : 1.04 + 0.12 * Math.sin(t * 4));
    renderer.render(scene, camera);
  });
  replaceRafts();
  void choose();
  return () => {
    disposed = true;
    gameAudio.stopMusic();
    renderer.domElement.removeEventListener("pointerdown", chartCourse);
    keys.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
