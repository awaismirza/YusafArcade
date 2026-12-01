/** Gizmo Lab physics engine. Run with: npm test -- gizmo */
import assert from "node:assert/strict";
import { ballBody, boxBody, newWorld, step, staticBody, World } from "../src/arena/gizmo/sim";
import { addPart, frame, BOARD_H, BOARD_W } from "../src/arena/gizmo/parts";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const world = (): World => {
  const w = newWorld("basket", BOARD_W, BOARD_H);
  frame(w);
  return w;
};
const run = (w: World, secs: number, each?: () => void): void => {
  for (let i = 0; i < secs * 120; i++) {
    step(w);
    w.events.length = 0;
    each?.();
  }
};

check("a ball comes to rest on the floor without sinking or jittering", () => {
  const w = world();
  const b = ballBody(0, 5, 3, 0.32, 1, 0.45, 0.5);
  w.bodies.push(b);
  run(w, 4);
  assert.ok(Math.abs(b.y - 0.32) < 0.02, `rests on the floor (y=${b.y})`);
  let lo = Infinity, hi = -Infinity, vmax = 0;
  run(w, 3, () => {
    lo = Math.min(lo, b.y);
    hi = Math.max(hi, b.y);
    vmax = Math.max(vmax, Math.hypot(b.vx, b.vy));
  });
  assert.ok(hi - lo < 0.005, `no jitter (${hi - lo})`);
  assert.ok(vmax < 0.05, `stays still (${vmax})`);
  assert.ok(Math.abs(b.x - 5) < 0.01, "does not drift sideways");
});

check("bounce height matches restitution", () => {
  for (const e of [0.3, 0.6, 0.85]) {
    const w = world();
    const b = ballBody(0, 5, 6.32, 0.32, 1, e, 0.5);
    w.bodies.push(b);
    let fell = false, peak = 0;
    run(w, 3, () => {
      if (b.vy < -1) fell = true;
      if (fell && b.vy > 0) peak = Math.max(peak, b.y - 0.32);
      if (fell && peak > 0 && b.vy < 0) fell = false;
    });
    // First rebound peak: the height scales with e².
    const w2 = world();
    const b2 = ballBody(0, 5, 6.32, 0.32, 1, e, 0.5);
    w2.bodies.push(b2);
    let bounced = false, first = 0;
    run(w2, 2.5, () => {
      if (b2.vy > 0 && b2.y < 1) bounced = true;
      if (bounced && b2.vy > 0) first = Math.max(first, b2.y - 0.32);
      if (bounced && b2.vy < 0 && first > 0) bounced = false;
      if (first > 0 && !bounced) return;
    });
    const want = 6 * e * e;
    assert.ok(Math.abs(first - want) < 0.12 * 6 * e + 0.1, `e=${e}: rebound ${first.toFixed(2)} ≈ ${want.toFixed(2)}`);
    assert.ok(peak <= first + 1e-6);
  }
});

check("a ball rolls down a ramp and keeps rolling (spin matches speed)", () => {
  const w = world();
  w.bodies.push(staticBody("plank", 0, [{ t: "s", ax: 2, ay: 6, bx: 8, by: 3, r: 0.13, f: 0.5 }]));
  const b = ballBody(1, 2.5, 6.6, 0.32, 1, 0.3, 0.5);
  w.bodies.push(b);
  run(w, 0.8);
  assert.ok(b.x > 4 && b.vx > 1.5, `rolled down (${b.x}, vx ${b.vx})`);
  // Rolling without slipping: v ≈ -ω r along the slope.
  const v = Math.hypot(b.vx, b.vy);
  assert.ok(Math.abs(Math.abs(b.w) * 0.32 - v) < 0.25 * v, `rolling ω r=${(Math.abs(b.w) * 0.32).toFixed(2)} v=${v.toFixed(2)}`);
  assert.ok(b.w < 0, "spins clockwise going right");
});

check("a fan pushes a light ball and a steel ball less", () => {
  const dist = (k: "ball" | "steel"): number => {
    const w = world();
    addPart(w, { k: "fan", x: 2, y: 0.5, r: 0 }, 0);
    addPart(w, { k, x: 3.5, y: 0.35 }, 1);
    run(w, 1.5);
    return w.bodies[w.bodies.length - 1].x - 3.5;
  };
  const light = dist("ball"), steel = dist("steel");
  assert.ok(light > 2, `light ball blown away (${light})`);
  assert.ok(light > steel * 1.5, `steel moves less (${steel})`);
});

check("a magnet pulls steel balls only", () => {
  const go = (k: "ball" | "steel"): number => {
    const w = world();
    addPart(w, { k: "magnet", x: 10, y: 0.5 }, 0);
    addPart(w, { k, x: 7.5, y: 0.35 }, 1);
    run(w, 2);
    return w.bodies[w.bodies.length - 1].x;
  };
  assert.ok(go("steel") > 9, "steel ball pulled to the magnet");
  assert.ok(Math.abs(go("ball") - 7.5) < 0.05, "plain ball ignores it");
});

check("same machine, same result: the simulation is deterministic", () => {
  const make = (): World => {
    const w = world();
    addPart(w, { k: "ramp", x: 4, y: 6, r: 7 }, 0);
    addPart(w, { k: "ball", x: 2.8, y: 8 }, 1);
    addPart(w, { k: "tramp", x: 9, y: 2, r: 1 }, 2);
    for (let i = 0; i < 5; i++) addPart(w, { k: "domino", x: 12 + i, y: 0.75 }, 3 + i);
    return w;
  };
  const a = make(), b = make();
  run(a, 6);
  run(b, 6);
  assert.deepEqual(a.bodies.map((x) => [x.x, x.y, x.a, x.vx]), b.bodies.map((x) => [x.x, x.y, x.a, x.vx]));
});

check("dominoes stand still, then topple in a chain", () => {
  const w = world();
  const ds = [0, 1, 2, 3].map((i) => boxBody(i, 6 + i * 0.9, 0.66, 0.14, 0.65, 0, 0.6, "domino"));
  w.bodies.push(...ds);
  run(w, 2);
  for (const d of ds) assert.ok(Math.abs(d.a) < 0.01 && Math.abs(d.y - 0.65) < 0.03, `domino stands (a=${d.a}, y=${d.y})`);
  ds[0].w = -5;
  run(w, 3);
  for (const d of ds.slice(0, 3)) assert.ok(d.a < -0.5, `domino fell (a=${d.a})`);
});

check("a heavy ball on a seesaw throws a light ball up", () => {
  const w = world();
  addPart(w, { k: "seesaw", x: 10, y: 1.5, r: 1 }, 0); // right end down
  addPart(w, { k: "ball", x: 12, y: 1.15 }, 1);
  addPart(w, { k: "heavy", x: 8.3, y: 11.5 }, 2);
  let top = 0;
  const light = w.bodies[w.bodies.length - 2];
  run(w, 2.5, () => {
    top = Math.max(top, light.y);
  });
  assert.ok(top > 3.5, `light ball thrown (${top})`);
});

check("a trampoline always gives a good bounce", () => {
  const w = world();
  addPart(w, { k: "tramp", x: 5, y: 1, r: 0 }, 0);
  addPart(w, { k: "ball", x: 5, y: 4 }, 1);
  let top = 0, after = false;
  const b = w.bodies[w.bodies.length - 1];
  run(w, 1.6, () => {
    if (b.vy > 0) after = true;
    if (after) top = Math.max(top, b.y);
  });
  assert.ok(top > 4, `bounces higher than dropped (${top})`);
});

console.log(`\n${passed} gizmo physics checks passed`);
