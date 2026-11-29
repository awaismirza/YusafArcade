import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { addJoystick, Keys, keyVec } from "../kit/controls";
import { startShell } from "../kit/shell";
import { disposeScene } from "../kit/three";
import { addExitButton, el, hud, showPicker } from "../kit/ui";
import { glider, relayGates, skyLandscape } from "./art";
import { COURSES, flightMedal, newFlight, stepFlight } from "./rules";

const COLORS = ["#207365", "#a84c32", "#665192"];

export function start(onExit: () => void): () => void {
  const shell = startShell("#527f98");
  const { root, renderer } = shell;
  renderer.shadowMap.enabled = false;
  const camera = new THREE.PerspectiveCamera(59, 1, 0.1, 175);
  const keys = new Keys();
  const stick = addJoystick(
    root,
    { left: "max(16px,env(safe-area-inset-left))", bottom: "max(16px,env(safe-area-inset-bottom))" },
    "#ef8251",
  );
  stick.el.setAttribute("aria-label", "Flight stick");
  const board = hud(root, { right: "max(10px,env(safe-area-inset-right))", top: "12px" });
  const radio = el("div", "ar-chip", "", root);
  Object.assign(radio.style, {
    position: "absolute",
    bottom: "13px",
    left: "50%",
    transform: "translateX(-50%)",
    pointerEvents: "none",
  });
  const exit = addExitButton(root, onExit);
  let course = 0;
  let f = newFlight(COURSES[course]);
  let scene = skyLandscape(course);
  let plane = glider();
  let { rings, aim } = relayGates(scene, f);
  scene.add(plane);
  let phase: "pick" | "flight" | "finish" = "pick";
  let disposed = false;
  let feedbackUntil = 0;

  function showControls(visible: boolean) {
    for (const node of [board.el, radio, stick.el, exit]) node.style.display = visible ? "" : "none";
  }
  function begin(index: number) {
    disposeScene(scene);
    course = index;
    f = newFlight(COURSES[course]);
    scene = skyLandscape(course);
    plane = glider();
    scene.add(plane);
    ({ rings, aim } = relayGates(scene, f));
    phase = "flight";
    feedbackUntil = 0;
    gameAudio.unlock();
    gameAudio.startMusic();
    showControls(true);
    updateBoard();
  }

  function updateBoard() {
    board.set("gate", `Gate ${Math.min(f.next + 1, f.course.count)} / ${f.course.count}`);
    board.set("score", `${f.score} pts · ${f.chain}× chain`);
    rings.forEach(({ group, border }, i) => {
      group.visible = i >= f.next && i < f.next + 4;
      border.material.color.setHex(i === f.next ? 0xff9542 : 0x4a978f);
      border.material.emissive.setHex(i === f.next ? 0xf26729 : 0x06453e);
    });
  }

  async function choose() {
    phase = "pick";
    gameAudio.stopMusic();
    showControls(false);
    const index = await showPicker(root, {
      title: "Sky Relay",
      subtitle:
        "Fly through the amber hoops. Line up your crosshair with the centre for a perfect pass. Consecutive gates build your chain.\nDrag the flight stick or steer with arrows / WASD.",
      options: [
        ...COURSES.map((c, i) => ({
          label: c.name,
          sub: `${c.count} gates · ${["calm air", "crosswind", "strong wind"][i]}${getBest("relay-" + i) ? " · best " + getBest("relay-" + i) : ""}`,
          color: COLORS[i],
          value: i,
        })),
        { label: "‹ Menu", color: "#39516a", value: -1 },
      ],
    });
    if (!disposed) {
      if (index === -1) onExit();
      else begin(index);
    }
  }

  async function finish() {
    phase = "finish";
    gameAudio.stopMusic();
    showControls(false);
    saveBest("relay-" + course, f.score);
    const result = flightMedal(f);
    const action = await showPicker(root, {
      title: result === "Flight complete" ? result : result + " wings",
      subtitle: `${f.course.name} · ${f.hits} of ${f.course.count} gates\n${f.score} points · best chain ${f.longest} · course best ${Math.max(f.score, getBest("relay-" + course))}`,
      options: [
        { label: "Fly again", color: COLORS[course], value: 0 },
        { label: "Change course", color: "#365c79", value: 1 },
        { label: "‹ Menu", color: "#4a496b", value: 2 },
      ],
    });
    if (disposed) return;
    if (action === 0) begin(course);
    else if (action === 1) void choose();
    else onExit();
  }

  let crossScale = 0;
  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    crossScale = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 17) / h;
    camera.updateProjectionMatrix();
  });
  shell.onFrame((dt, time) => {
    if (phase === "flight") {
      const touch = stick.vec(),
        wasd = keyVec(keys, 0),
        arrows = keyVec(keys, 1);
      const event = stepFlight(f, touch.x + wasd.x + arrows.x, -touch.y - wasd.y - arrows.y, dt);
      if (event) {
        radio.textContent = event === "miss" ? "Missed · catch the next hoop" : event === "perfect" ? "Perfect pass!" : "Gate clear!";
        feedbackUntil = time + 1.1;
        if (event === "miss") gameAudio.hit();
        else gameAudio.coin();
        updateBoard();
        if (f.next === f.gates.length) void finish();
      }
      if (time >= feedbackUntil) {
        radio.textContent =
          f.next === 0
            ? "Aim the cross at the amber hoop"
            : `${f.course.name} · ${Math.ceil(Math.max(0, (f.gates[f.next]?.distance ?? 0) - f.distance))} m`;
      }
    }
    plane.position.set(f.x, f.y + Math.sin(time * 3) * 0.045, -f.distance);
    plane.rotation.set(f.vy * 0.034, -f.vx * 0.013, -f.vx * 0.065);
    const gate = f.gates[f.next];
    aim.visible = phase === "flight" && !!gate;
    if (gate) {
      aim.position.set(f.x, f.y, -gate.distance + 0.05);
      aim.scale.setScalar((gate.distance - f.distance + 6.7) * crossScale);
    }
    camera.position.set(f.x * 0.88, f.y + 2.7, -f.distance + 6.7);
    camera.lookAt(f.x * 0.87, f.y + 0.17, -f.distance - 11.5);
    renderer.render(scene, camera);
  });
  updateBoard();
  void choose();
  return () => {
    disposed = true;
    stick.dispose();
    keys.dispose();
    gameAudio.stopMusic();
    disposeScene(scene);
    shell.dispose();
  };
}
