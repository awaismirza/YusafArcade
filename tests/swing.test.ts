/** Swing Circuit physics and levels. Run with: npm test -- swing */
import assert from "node:assert/strict";
import { circleRect } from "../src/arena/kit/math";
import { CHUNK, play, search } from "../src/arena/swing/autopilot";
import { LEVELS, WORLDS } from "../src/arena/swing/levels";
import { DT, G, R, anchorPos, newState, respawn, stars, step, target, type Level, type State } from "../src/arena/swing/physics";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const HOLD = { hold: true, reel: 0 };
const LET_GO = { hold: false, reel: 0 };
const run = (s: State, L: Level, n: number, inp = HOLD): void => {
  for (let i = 0; i < n; i++) step(s, L, inp);
};
/** An empty room with one hook at the origin and the robot hanging off it. */
const room = (x: number, y: number, extra: Partial<Level> = {}): Level => ({
  name: "Test", world: 0, hint: "", par: 10, start: { x, y }, goal: { x: 500, y: 500, w: 1, h: 1 },
  blocks: [], anchors: [{ x: 0, y: 0 }], bolts: [], drag: 0, ...extra,
});
const energy = (s: State): number => 0.5 * (s.vx * s.vx + s.vy * s.vy) + G * s.y;

/** Input plans found by the searching autopilot (search() in src/arena/swing/autopilot.ts), one per level. */
const PLANS: Record<number, string> = {
  1: "h1.1h22.1h1.10h1.1h1.13h2.1h2.1",
  2: ".5h5.4h2.2h2.2h16.4h16.1h1.7h3.3h2.2",
  3: ".13h1.2h1.2h2.1h20.2h2.2h3.2h1.7h14.1h4.1h1.2h1.3h2.1h1.1",
  4: ".14h5.1h2.1h1.1h1.1h1.5h14.3h1.5h1.3h6.2h1.4h15.2h9.1h3.8h10.3h1.2h1.9h1.1h2.1h5.1",
  5: ".1h3+1.3+10h1+3h3+8.1h2.1+1h2.3+1.1h1.1+1.1h1+1h1.1",
  6: ".4h3+1.3+4h1+2h1+2h1+2h1+5h1.1h1.4h2+13.1+2.1+1h1+1.5+2h1+1.1+3.2",
  7: ".8+4h2.1h1.1+1h1.1h2.5+4h2+1h1.2+1h2+3h1+3h3.1+3h1+1.2+4.2h1.2+2h5+2.1",
  8: ".7h1+1h1+2h1+3.1+8h1+6.4+8h2.1+1.7h3+2.2h5.3+3.1",
  9: ".8h5.1h1.1h1.7h1.1h1.4h2.3h21.2h1.5h7.4",
  10: ".9h1.2h2.4h26.8h17.2h6.1h2.6h4.3h1.2",
  11: ".7h1.1h4.2h4.5h2.1h4.4h21.3h2.1h2.1h14.1h8.5h2.5h5.9h3.6h1.8h1.1h1.1h1.7h2.4h1.1h1.2",
  12: ".8+1.1h2+2.2h2.1+2h1+2.1h1.3+2h7+3h4+3h1+3h5+10h3.1+1.2+1h1.3+2h2.2+1.2+1.3+6h1+8h3+2h2+1.4h2.5h5+1h1.1+1h2.1+2.3+3.1+2.1h1+2.1+4h3+10h5+1h3.1h1+1.1+1.2+2h1+5.1+1.4h2+5h4.1+2h2+2.1+1h2+1h1+6h2+1h1+4.3+3.1h1.1+1h2.4+1.1+1.1+22.3+1h1+3h1.8+1.1+1h1+1h1.1+1h1.1+2.1h4.2h1.2",
  13: ".24h1.1h3.1h3.3h1.3h2.2h2.1h1.1h8.7h12.6h2.1h1.2h2.4",
  14: ".7h6.1h3.1h17.2h2.2h12.2h1.3h18.1h1.1h4.1h2.2h2.2h1.4h1.1h2.3",
  15: ".23h21.4h21.4h15.7h16.1h2.1h2.1h2.2h5.4h3.1h1.1h4.1",
  16: ".5h1.10h21.2h8.4h1.1h2.2h6.6h14.1h1.2h1.2h1.1h4.2h2.3h2.2",
  17: ".7h6.1h3.1h21.3h4.2h2.1h2.1h3.2h10.1h1.8h2.1h1.5h20.2h1.1h2.2h2.2h2.4h1.1",
  18: "+1h5.1+1h2.4+11.2+7h1+2.3+4.3h1+4.1h4+2.1+1h4.1",
  19: ".7h6.1h3.1h20.1h2.5h14.4h19.6h3.1h5.2h1.1h3.1h4.3h1.2h4.3h2.1h2.1h1.3",
  20: ".5+1h1+2.1h1.3+4h1+9h1.1+1h1+12h1.1+1.1+1.2+10.3+3.7+4h1+1.2h1.4+2h1.3+1h2+1.1",
  21: ".8h5.1h1.1h1.7h1.3h1.3h1.3h1.1h1.4h5.3h1.7h4.2h1.2h1.1h2.3h14.1h3.3h8.1h1.2h3.3h1.1",
  22: ".8h5.1h1.1h1.9h1.1h1.1h4.2h10.1h1.1h1.2h1.2h15.5h10.4h3.9h4.1h1.1h2.2h2.1h3.8h1.2",
  23: ".1h3+1.3+10h1+3h3+5.5h2.5+2.1h2+1.1h1.4+1.1h1.3+11.1h10.1h1.1h1+1.2",
  24: ".6+1h1.1+1.1+2h2+10h3+3h1.2+1h1.2h1.2+4h1+2h1+1h2+1h1.1+3.1+4h5+4.4h1.1+2h1+2.1h1+1h1+2.2+5h1+1h1+1h1.2+4.3+3.1h1.4",
};

check("24 levels in 6 worlds of 4, every level well formed", () => {
  assert.equal(LEVELS.length, 24);
  assert.equal(WORLDS.length, 6);
  assert.deepEqual(WORLDS.map((_, w) => LEVELS.filter((l) => l.world === w).length), [4, 4, 4, 4, 4, 4]);
  assert.equal(new Set(LEVELS.map((l) => l.name)).size, LEVELS.length, "names are unique");
  LEVELS.forEach((L, i) => {
    if (i) assert.ok(L.world >= LEVELS[i - 1].world, `${L.name}: worlds in order`);
    assert.ok(L.par > 0 && L.hint.length > 0 && L.anchors.length > 0, L.name);
    const solid = [...L.blocks, ...(L.doors ?? [])];
    const clear = (p: { x: number; y: number }, what: string): void => {
      for (const b of solid) assert.ok(!circleRect(p.x, p.y, R * 0.9, b), `${L.name}: ${what} is not inside a block`);
    };
    clear(L.start, "start");
    L.bolts.forEach((b) => clear(b, "bolt"));
    (L.keys ?? []).forEach((k) => clear(k, "key"));
    (L.checkpoints ?? []).forEach((c) => clear(c, "checkpoint"));
    L.anchors.forEach((a) => clear(a, "anchor"));
    assert.equal((L.keys ?? []).length, (L.doors ?? []).length, `${L.name}: one key per door`);
    for (const b of L.blocks) assert.ok(b.w > 0 && b.h > 0, `${L.name}: blocks have size`);
    const s = newState(L);
    assert.ok(L.goal.y > s.lo && L.goal.x > L.start.x, `${L.name}: goal is ahead and above the drop`);
    if (L.lava !== undefined) assert.ok(L.start.y - R > L.lava, `${L.name}: start above the lava`);
    // Something to stand on under the start, and a floor under the finish gate.
    const under = (x: number, y: number): boolean => L.blocks.some((b) => b.kind !== "spike" && x >= b.x && x <= b.x + b.w && Math.abs(b.y + b.h - y) < 0.6);
    assert.ok(under(L.start.x, L.start.y - R), `${L.name}: start on a platform`);
    assert.ok(under(L.goal.x + L.goal.w / 2, L.goal.y), `${L.name}: gate on a platform`);
  });
  assert.ok(LEVELS.slice(0, 4).every((l) => !l.reel && !l.lava), "world 1 is plain swinging");
  for (const f of ["reel", "wind", "flips", "keys", "lava", "checkpoints"] as const) assert.ok(LEVELS.some((l) => l[f]), f);
  for (const k of ["once", "bungee", "timed"] as const) assert.ok(LEVELS.some((l) => l.anchors.some((a) => a.kind === k)), k);
  assert.ok(LEVELS.some((l) => l.anchors.some((a) => a.move)) && LEVELS.some((l) => l.anchors.some((a) => a.spin)), "moving and spinning hooks");
  assert.ok(LEVELS.some((l) => l.blocks.some((b) => b.kind === "bounce")) && LEVELS.some((l) => l.blocks.some((b) => b.kind === "spike")), "pads and spikes");
});

check("small swings keep the pendulum period 2π√(L/g)", () => {
  const len = 4;
  const th = 0.12;
  const L = room(len * Math.sin(th), -len * Math.cos(th));
  const s = newState(L);
  let last = s.x;
  const crossings: number[] = [];
  for (let i = 0; i < 1200; i++) {
    step(s, L, HOLD);
    if (last > 0 && s.x <= 0) crossings.push(s.t);
    last = s.x;
  }
  assert.ok(crossings.length >= 3);
  const period = (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
  const ideal = 2 * Math.PI * Math.sqrt(len / G);
  assert.ok(Math.abs(period - ideal) / ideal < 0.02, `period ${period.toFixed(3)} vs ${ideal.toFixed(3)}`);
});

check("a big swing without drag keeps its energy", () => {
  const L = room(5, -1);
  const s = newState(L);
  step(s, L, HOLD);
  const e0 = energy(s);
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    step(s, L, HOLD);
    worst = Math.max(worst, Math.abs(energy(s) - e0));
  }
  assert.ok(s.rope, "still on the rope");
  assert.ok(worst / (G * 5) < 0.03, `energy drift ${worst.toFixed(3)}`);
});

check("drag bleeds energy slowly", () => {
  const L = { ...room(5, -1), drag: undefined };
  const s = newState(L);
  step(s, L, HOLD);
  const e0 = energy(s);
  run(s, L, 600);
  assert.ok(energy(s) < e0 && energy(s) > e0 - G * 2);
});

check("a slack rope does not pull: the robot falls freely inside it", () => {
  const L = room(0, -1);
  const s = newState(L);
  step(s, L, HOLD);
  assert.ok(s.rope && s.rope.len === 1.2, "rope at its shortest");
  // Throw the robot up past the hook: inside the rope length it flies freely.
  const L2 = room(0.5, -6, { anchors: [{ x: 0, y: 0 }] });
  const f = newState(L2);
  step(f, L2, HOLD);
  const len = f.rope!.len;
  f.vy = 6;
  const y0 = f.y;
  const t0 = f.t;
  for (let i = 0; i < 30; i++) step(f, L2, HOLD);
  const t = f.t - t0;
  assert.ok(Math.hypot(f.x, f.y) < len, "slack");
  assert.ok(Math.abs(f.y - (y0 + 6 * t - 0.5 * G * t * t)) < 0.05, "free fall");
});

check("letting go keeps the velocity", () => {
  const L = room(4, -3);
  const s = newState(L);
  run(s, L, 50);
  const { vx, vy } = s;
  step(s, L, LET_GO);
  assert.equal(s.rope, null);
  assert.ok(Math.abs(s.vx - vx) < 0.01 && Math.abs(s.vy - (vy - G * DT)) < 0.01);
});

check("reeling in a taut rope pumps speed", () => {
  const L = room(0, -5, { reel: true });
  const a = newState(L);
  const b = newState(L);
  a.vx = b.vx = 6;
  for (let i = 0; i < 30; i++) {
    step(a, L, HOLD);
    step(b, L, { hold: true, reel: 1 });
  }
  assert.ok(b.rope!.len < a.rope!.len - 0.5);
  assert.ok(energy(b) > energy(a) + 5, "reeling does work on the robot");
});

check("pads bounce, spikes and lava end the run, doors need keys", () => {
  const pad = room(0, 3, { anchors: [{ x: 50, y: 50 }], blocks: [{ x: -2, y: -1, w: 4, h: 1, kind: "bounce" }] });
  const s = newState(pad);
  run(s, pad, 80, LET_GO);
  assert.ok(s.vy > 8 || s.y > 3, "bounced back up");
  const spike = room(0, 2, { anchors: [{ x: 50, y: 50 }], blocks: [{ x: -2, y: -1, w: 4, h: 1, kind: "spike" }] });
  const d = newState(spike);
  run(d, spike, 120, LET_GO);
  assert.ok(d.dead && d.deaths === 1);
  respawn(d);
  assert.ok(!d.dead && d.x === 0 && d.y === 2);
  const lava = room(0, 2, { anchors: [{ x: 50, y: 50 }], lava: -1 });
  const v = newState(lava);
  run(v, lava, 120, LET_GO);
  assert.ok(v.dead);
  const door = room(0, R, { anchors: [{ x: 50, y: 50 }], blocks: [{ x: -5, y: -1, w: 20, h: 1 }], doors: [{ x: 3, y: 0, w: 1, h: 30 }], keys: [{ x: 8, y: 0.5 }] });
  const w = newState(door);
  run(w, door, 400, LET_GO);
  assert.ok(w.x < 3 && !w.keys[0], "the locked door stops the walk");
  w.keys[0] = true;
  run(w, door, 400, LET_GO);
  assert.ok(w.x > 4, "open door lets it through");
});

check("the aim prefers hooks ahead and skips used ones", () => {
  const L = room(0, -3, { anchors: [{ x: -2, y: 0 }, { x: 3, y: 0, kind: "once" }] });
  const s = newState(L);
  assert.equal(target(s, L), 1);
  s.used[1] = true;
  assert.equal(target(s, L), 0);
  assert.deepEqual(anchorPos({ x: 1, y: 1, spin: { r: 2, period: 4 } }, 1), { x: 1 + 2 * Math.cos(Math.PI / 2), y: 3 });
});

check("first level: hold from the start and let go any time in a generous window", () => {
  const L = LEVELS[0];
  let wins = 0;
  for (let n = 1; n < 60; n++) if (play(L, `h${n}.1`).won) wins++;
  assert.ok(wins * CHUNK * DT >= 0.5, `release window ${(wins * CHUNK * DT).toFixed(2)} s`);
});

check("the searching autopilot solves the opening levels from scratch", () => {
  for (const L of LEVELS.slice(0, 2)) {
    const plan = search(L, 7);
    assert.ok(plan && play(L, plan).won, L.name);
  }
});

check("every level is completable: the stored autopilot plans reach the finish", () => {
  const fresh: Record<number, string> = {};
  LEVELS.forEach((L, i) => {
    let plan = PLANS[i + 1];
    let s = plan ? play(L, plan) : null;
    if (!s?.won) {
      // The level changed: search again and print the new plan to paste into PLANS.
      for (let seed = 1; seed <= 4 && !s?.won; seed++) {
        plan = search(L, seed) ?? "";
        s = plan ? play(L, plan) : null;
      }
      fresh[i + 1] = plan;
    }
    assert.ok(s?.won, `${L.name} could not be finished`);
    assert.ok(s.t < L.par * 2.5, `${L.name}: autopilot time ${s.t.toFixed(1)} s`);
    assert.ok(stars(L, s) >= 1);
  });
  if (Object.keys(fresh).length) console.log("New plans:", JSON.stringify(fresh));
});

console.log(`\n${passed} Swing Circuit checks passed`);
