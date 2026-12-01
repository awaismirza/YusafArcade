import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { addJoystick, Keys, keyVec } from "../kit/controls";
import { clamp } from "../kit/math";
import { courseRecord } from "../kit/record";
import { startShell } from "../kit/shell";
import { disposeScene } from "../kit/three";
import { addExitButton, el, hud, showPicker, toast } from "../kit/ui";
import { glider, relayGates, relayHazards, skyLandscape, Slipstream } from "./art";
import { COURSES, finalTime, FlightEvent, gateAt, Medal, medalFor, MISS_PENALTY, newFlight, stallSpeed, stepFlight, STORM_PENALTY, windAt } from "./rules";
import "./style.css";

const COLORS = ["#207365", "#a84c32", "#b0672a", "#665192", "#3b3f63"];
const MEDAL_ICON: Record<Medal, string> = { Gold: "🥇", Silver: "🥈", Bronze: "🥉", "Flight complete": "🎖️" };
const BASE_FOV = 59;
const secs = (t: number): string => `${t.toFixed(1)}s`;

export function start(onExit: () => void): () => void {
  const shell = startShell("#527f98");
  const { root, renderer } = shell;
  root.classList.add("sky-relay");
  renderer.shadowMap.enabled = false;
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 175);
  const keys = new Keys();
  const stick = addJoystick(
    root,
    { left: "max(16px,env(safe-area-inset-left))", bottom: "max(16px,env(safe-area-inset-bottom))" },
    "#ef8251",
  );
  stick.el.setAttribute("aria-label", "Flight stick");
  const board = hud(root, { right: "max(10px,env(safe-area-inset-right))", top: "max(10px,env(safe-area-inset-top))" });
  const radio = el("div", "ar-chip relay-radio", "", root);
  const gauge = el("div", "ar-chip relay-speed", `<span>Speed <b></b></span><div class="relay-bar"><i></i></div>`, root);
  const gaugeText = gauge.querySelector("b") as HTMLElement;
  const gaugeFill = gauge.querySelector("i") as HTMLElement;
  const warn = el("div", "ar-chip relay-warn", "", root);
  const flash = el("div", "relay-flash", "", root);
  const exit = addExitButton(root, onExit);
  let course = 0;
  let f = newFlight(COURSES[course]);
  let scene = skyLandscape(course);
  let plane = glider();
  let { rings, aim } = relayGates(scene, f);
  let hazards = relayHazards(scene, f);
  let stream = new Slipstream();
  scene.add(plane, stream.lines);
  let phase: "pick" | "flight" | "finish" = "pick";
  let disposed = false;
  let feedbackUntil = 0;
  let shake = 0;
  let pulse = 0;
  let fov = BASE_FOV;
  /** Gate rings that were just flown through keep growing and fading for a moment. */
  const pops = new Map<number, number>();

  function showControls(visible: boolean) {
    for (const node of [board.el, radio, gauge, stick.el, exit]) node.style.display = visible ? "" : "none";
    if (!visible) warn.style.display = "none";
  }
  function begin(index: number) {
    disposeScene(scene);
    course = index;
    f = newFlight(COURSES[course]);
    scene = skyLandscape(course);
    plane = glider();
    stream = new Slipstream();
    scene.add(plane, stream.lines);
    ({ rings, aim } = relayGates(scene, f));
    hazards = relayHazards(scene, f);
    pops.clear();
    phase = "flight";
    feedbackUntil = 0;
    shake = pulse = 0;
    gauge.style.setProperty("--stall", `${(stallSpeed(f.course) / (f.course.speed * 1.8)) * 100}%`);
    gameAudio.unlock();
    gameAudio.startMusic();
    showControls(true);
    updateBoard();
    radio.textContent = "Fly through the amber hoop";
    toast(root, "Go!", 600, "#fde68a");
  }

  function updateBoard() {
    board.set("gate", `Gate ${Math.min(f.next + 1, f.course.count)} / ${f.course.count}`);
    board.set("chain", f.chain > 1 ? `🔥 ${f.chain}× chain` : `${f.score} pts`);
    rings.forEach(({ border }, i) => {
      border.material.color.setHex(i === f.next ? 0xff9542 : 0x4a978f);
      border.material.emissive.setHex(i === f.next ? 0xf26729 : 0x06453e);
    });
  }

  function say(text: string, time: number, hold = 1.1) {
    radio.textContent = text;
    feedbackUntil = time + hold;
  }
  function blink(color: string, strength: number) {
    flash.style.transition = "none";
    flash.style.background = color;
    flash.style.opacity = String(strength);
    void flash.offsetWidth; // restart the fade
    flash.style.transition = "";
    flash.style.opacity = "0";
  }

  function react(event: FlightEvent, time: number) {
    if (event === "stall") {
      say("Stall! Nose down to pick up speed", time, 1.6);
      gameAudio.playNote(196);
      return;
    }
    if (event === "storm") {
      say(`Storm cell! +${STORM_PENALTY}s`, time, 1.5);
      shake = 0.7;
      blink("#c4b5fd", 0.55);
      gameAudio.hit();
      updateBoard();
      return;
    }
    if (event === "boost") {
      say("Boost!", time, 0.9);
      pulse = 1;
      blink("#7df9ff", 0.25);
      gameAudio.shoot();
      gameAudio.playNote(880);
      updateBoard();
      return;
    }
    pops.set(f.next - 1, 0);
    if (event === "miss") {
      say(`Missed · +${MISS_PENALTY}s · catch the next hoop`, time);
      shake = 0.25;
      gameAudio.hit();
    } else {
      say(event === "perfect" ? "Perfect pass!" : "Gate clear!", time);
      pulse = event === "perfect" ? 1 : 0.6;
      gameAudio.coin();
      // a perfect pass rings a note that climbs with the chain
      if (event === "perfect") gameAudio.playNote(523 * 2 ** (Math.min(f.chain, 12) / 12));
    }
    updateBoard();
    if (f.next === f.gates.length) void finish();
  }

  async function choose() {
    phase = "pick";
    gameAudio.stopMusic();
    showControls(false);
    const index = await showPicker(root, {
      title: "Sky Relay",
      subtitle: `Fly through every hoop as fast as you can. Dip through the blue rings for a boost, keep clear of the storm clouds.\n${
        shell.desktop ? "Steer with the arrow keys or WASD." : "Steer with the flight stick."
      } Diving gains speed, climbing spends it.`,
      options: [
        ...COURSES.map((c, i) => {
          const best = courseRecord("relay-" + c.id);
          return {
            label: `${c.level}. ${c.name}`,
            sub: `${"★".repeat(c.level)}${"☆".repeat(5 - c.level)} · ${c.count} gates · ${c.blurb}<br>${best ? `${MEDAL_ICON[medalFor(c, best)]} Best ${secs(best)}` : `🥇 Gold ${secs(c.medals[0])}`}`,
            color: COLORS[i],
            value: i,
          };
        }),
        { label: "‹ Menu", color: "#39516a", value: -1 },
      ],
    });
    if (!disposed) {
      if (index === -1) onExit();
      else begin(index);
    }
  }

  function finish() {
    phase = "finish";
    gameAudio.stopMusic();
    showControls(false);
    const c = f.course;
    const time = finalTime(f);
    const before = courseRecord("relay-" + c.id);
    const best = courseRecord("relay-" + c.id, time) ?? time;
    const medal = medalFor(c, time);
    const fresh = before === null || time < before;
    const got = medal === "Flight complete" ? 3 : ["Gold", "Silver", "Bronze"].indexOf(medal);
    const scrim = el("div", "ar-scrim", "", root);
    const card = el(
      "div",
      "ar-card relay-card",
      `<div class="relay-head"><div class="relay-medal">${MEDAL_ICON[medal]}</div>
       <h2>${medal === "Flight complete" ? "Flight complete" : `${medal} wings!`}</h2>
       <div class="relay-time">${secs(time)}</div></div>
       <div class="relay-ladder">${["🥇 Gold", "🥈 Silver", "🥉 Bronze"].map((name, i) => `<div class="${got <= i ? "got" : ""}">${name}<small>under ${secs(c.medals[i])}</small></div>`).join("")}</div>
       <div class="relay-stats">
         <span class="ar-chip">${c.name}</span>
         <span class="ar-chip">Gates ${f.hits}/${c.count}</span>
         ${f.boosts.length ? `<span class="ar-chip">Boosts ${f.boostsHit}/${f.boosts.length}</span>` : ""}
         ${f.storms.length ? `<span class="ar-chip">Storms hit ${f.stormsHit}</span>` : ""}
         ${f.penalty ? `<span class="ar-chip">Penalties +${f.penalty}s</span>` : ""}
         <span class="ar-chip">${f.score} pts · best chain ${f.longest}</span>
         <span class="ar-chip">${fresh ? "New best time! 🏆" : `Best ${secs(best)}`}</span>
       </div>`,
      scrim,
    );
    card.dataset.scroll = "1";
    const grid = el("div", "ar-grid", "", card);
    const button = (label: string, color: string, act: () => void) => {
      const b = el("button", "ar-btn", label, grid);
      b.style.background = color;
      b.addEventListener("click", () => {
        scrim.remove();
        act();
      });
    };
    button("↻ Fly again", COLORS[course], () => begin(course));
    const next = COURSES[course + 1];
    if (next) button(`${next.name} ▶<small>Level ${next.level}</small>`, COLORS[course + 1], () => begin(course + 1));
    button("Routes", "#365c79", () => void choose());
    button("‹ Menu", "#4a496b", onExit);
  }

  shell.onResize(() => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  shell.onFrame((dt, time) => {
    const c = f.course;
    if (phase === "flight") {
      const touch = stick.vec(),
        wasd = keyVec(keys, 0),
        arrows = keyVec(keys, 1);
      const event = stepFlight(f, touch.x + wasd.x + arrows.x, -touch.y - wasd.y - arrows.y, dt);
      if (event) react(event, time);
      if (time >= feedbackUntil) {
        const gap = Math.ceil(Math.max(0, (f.gates[f.next]?.distance ?? 0) - f.distance));
        radio.innerHTML =
          f.next === 0
            ? shell.desktop
              ? "Fly through the amber hoop · <kbd>←↑↓→</kbd> or <kbd>WASD</kbd>"
              : "Fly through the amber hoop"
            : `Next hoop ${gap} m`;
      }
      board.set("time", `⏱ ${secs(finalTime(f))}`);
      // speed gauge, stall and boost states
      gaugeText.textContent = f.stalled ? "STALL" : f.boost > 0 ? "BOOST" : String(Math.round(f.speed * 10));
      gaugeFill.style.width = `${clamp(f.speed / (c.speed * 1.8), 0, 1) * 100}%`;
      gauge.classList.toggle("stall", f.stalled);
      gauge.classList.toggle("boost", f.boost > 0);
      // warn about the air a moment before the glider reaches it
      const ahead = windAt(c, f.distance + f.speed * 0.9);
      const gust = c.gusts.some((g) => f.distance + f.speed * 0.9 >= g.from && f.distance <= g.to);
      warn.style.display = gust ? "" : "none";
      if (gust) warn.textContent = Math.abs(ahead.y) > Math.abs(ahead.x) ? (ahead.y > 0 ? "⬆ Updraft" : "⬇ Downdraft") : ahead.x > 0 ? "💨 Gust ➡" : "⬅ Gust 💨";
    }
    const rate = f.speed / c.speed;
    const wind = windAt(c, f.distance);
    stream.update(dt, f.distance, phase === "flight" ? f.speed : 0, rate, wind);

    // glider: bank with the roll, pitch with the climb, shudder in a stall, pulse through a gate
    pulse = Math.max(0, pulse - dt * 3.5);
    const shudder = f.stalled ? Math.sin(time * 40) * 0.06 : 0;
    plane.position.set(f.x, f.y + Math.sin(time * 3) * 0.045, -f.distance);
    plane.rotation.set(f.vy * 0.04 + shudder, -f.vx * 0.013, -f.roll * 0.8 + shudder);
    plane.scale.set(1 + pulse * 0.18, 1 - pulse * 0.12, 1 + pulse * 0.3);

    // gates slide, pulse and pop
    rings.forEach(({ group, border }, i) => {
      const pop = pops.get(i);
      group.visible = (i >= f.next && i < f.next + 4) || pop !== undefined;
      if (!group.visible) return;
      const at = gateAt(f.gates[i], c.pulse, f.time);
      group.position.x = at.x;
      let k = at.r / c.radius;
      if (pop !== undefined) {
        k *= 1 + pop * 1.2;
        if (pop >= 0.35) pops.delete(i);
        else pops.set(i, pop + dt);
      }
      group.scale.setScalar(k);
      border.material.emissiveIntensity = i === f.next ? 0.65 + Math.sin(time * 6) * 0.25 : 0.65;
    });
    hazards.boosts.forEach((ring, i) => {
      ring.visible = i >= f.nextBoost;
      ring.rotation.z = time * 1.5;
    });
    hazards.stormMat.emissiveIntensity = Math.sin(time * 23) > 0.92 ? 1.4 : 0.12;

    const gate = f.gates[f.next];
    aim.visible = phase === "flight" && !!gate;

    // camera: wider and further back when fast, leaning into the turn, shaken by storms
    fov += (BASE_FOV + clamp((f.speed - c.speed) * 1.7, -5, 15) - fov) * (1 - Math.exp(-5 * dt));
    camera.fov = fov;
    camera.updateProjectionMatrix();
    shake = Math.max(0, shake - dt * 1.6);
    const back = 6.7 + clamp((f.speed - c.speed) * 0.1, -0.4, 1);
    camera.position.set(f.x * 0.88 + (Math.random() - 0.5) * shake, f.y + 2.7 + (Math.random() - 0.5) * shake, -f.distance + back);
    camera.lookAt(f.x * 0.87, f.y + 0.17, -f.distance - 11.5);
    camera.rotateZ(-f.roll * 0.2);
    if (gate) {
      aim.position.set(f.x, f.y, -gate.distance + 0.05);
      aim.scale.setScalar(((gate.distance - f.distance + back) * 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * 17) / shell.size().h);
    }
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
