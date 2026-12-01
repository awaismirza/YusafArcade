/** Marble Summit physics and levels. Run with: npm test -- marble */
import assert from "node:assert/strict";
import { LEVELS, WORLDS } from "../src/arena/marble/levels";
import { G, newRun, pose, R, respawn, starsFor, step, type Level, type Run, type Waypoint } from "../src/arena/marble/physics";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

/** A tiny flat test level. */
const flat = (extra: Partial<Level> = {}): Level => ({
  name: "test",
  world: 0,
  par: 10,
  hint: "",
  start: { x: 0, y: 0, z: 0 },
  goal: { x: 0, y: 0, z: -100 },
  blocks: [{ c: { x: 0, y: -0.3, z: 0 }, h: { x: 5, y: 0.3, z: 5 } }],
  bumpers: [],
  zones: [],
  gems: [],
  route: [],
  ...extra,
});
const energy = (run: Run): number => 0.5 * (run.ball.v.x ** 2 + run.ball.v.y ** 2 + run.ball.v.z ** 2) + G * run.ball.p.y;

check("a marble at rest stays at rest on flat ground", () => {
  const lv = flat();
  const run = newRun(lv);
  for (let i = 0; i < 600; i++) step(run, lv, { x: 0, z: 0 });
  assert.equal(run.status, "play");
  assert.ok(Math.abs(run.ball.p.y - R) < 0.01, `rests on the floor (y=${run.ball.p.y})`);
  assert.ok(Math.hypot(run.ball.v.x, run.ball.v.z) < 1e-6);
});

check("energy never grows: free rolling only loses speed, a dropped marble bounces lower", () => {
  const lv = flat({ blocks: [{ c: { x: 0, y: -0.3, z: 0 }, h: { x: 60, y: 0.3, z: 5 } }] });
  const run = newRun(lv);
  run.ball.v.x = 4;
  let e = energy(run);
  for (let i = 0; i < 240; i++) {
    step(run, lv, { x: 0, z: 0 });
    const e2 = energy(run);
    assert.ok(e2 <= e + 1e-6, "energy must not grow while rolling");
    e = e2;
  }
  assert.ok(Math.abs(run.ball.v.x) < 4 && Math.abs(run.ball.v.x) > 0.5, "rolling friction slows the marble gently");
  // spin matches rolling without slipping: |ω| R = |v|
  assert.ok(Math.abs(Math.hypot(run.ball.w.x, run.ball.w.y, run.ball.w.z) * R - Math.abs(run.ball.v.x)) < 1e-6);
  const drop = newRun(lv);
  drop.ball.p.y = 3;
  let peak = 0;
  let prevVy = 0;
  let bounces = 0;
  for (let i = 0; i < 600; i++) {
    step(drop, lv, { x: 0, z: 0 });
    if (prevVy < 0 && drop.ball.v.y > 0) bounces++;
    if (bounces === 1) peak = Math.max(peak, drop.ball.p.y);
    prevVy = drop.ball.v.y;
  }
  assert.ok(bounces >= 1 && peak < 3 && peak > R + 0.05, `bounces lower (peak ${peak.toFixed(2)})`);
});

check("walls bounce with restitution, tilt accelerates at 5/7 of the slope pull", () => {
  const lv = flat({ blocks: [...flat().blocks, { c: { x: 3, y: 0.5, z: 0 }, h: { x: 0.2, y: 0.5, z: 5 }, surf: "wall" }] });
  const run = newRun(lv);
  run.ball.v.x = 6;
  for (let i = 0; i < 60; i++) step(run, lv, { x: 0, z: 0 });
  assert.ok(run.ball.v.x < -1.5 && run.ball.v.x > -4, `bounced back slower (vx ${run.ball.v.x.toFixed(2)})`);
  const tilt = newRun(lv);
  for (let i = 0; i < 12; i++) step(tilt, lv, { x: 0, z: -1 });
  for (let i = 0; i < 60; i++) step(tilt, lv, { x: 0, z: -1 });
  assert.ok(tilt.ball.v.z < -2 && tilt.ball.v.z > -3, `tilt rolls the marble (vz ${tilt.ball.v.z.toFixed(2)})`);
});

check("rolling off the edge falls, respawn brings it back to the checkpoint", () => {
  const lv = flat();
  const run = newRun(lv);
  run.ball.v.x = 5;
  let i = 0;
  for (; i < 1200 && run.status === "play"; i++) step(run, lv, { x: 1, z: 0 });
  assert.equal(run.status, "fell");
  respawn(run);
  assert.equal(run.status, "play");
  assert.ok(Math.abs(run.ball.p.x) < 1e-9 && run.ball.v.x === 0);
});

check("ice slides further, sticky stops sooner", () => {
  const coast = (surf: "normal" | "ice" | "sticky"): number => {
    const lv = flat({ blocks: [{ c: { x: 0, y: -0.3, z: 0 }, h: { x: 50, y: 0.3, z: 5 }, surf }] });
    const run = newRun(lv);
    for (let i = 0; i < 10; i++) step(run, lv, { x: 0, z: 0 });
    run.ball.v.x = 4;
    for (let i = 0; i < 240; i++) step(run, lv, { x: 0, z: 0 });
    return run.ball.p.x;
  };
  const n = coast("normal"), ice = coast("ice"), st = coast("sticky");
  assert.ok(ice > n && n > st, `ice ${ice.toFixed(1)} > normal ${n.toFixed(1)} > sticky ${st.toFixed(1)}`);
});

// ---------------------------------------------------------------- autopilot
/** Greedy waypoint follower that drives the same step() the game uses. */
function autopilot(lv: Level, maxTime: number, trace = false, delay = 0): { run: Run; time: number; falls: number; reached: number } {
  const run = newRun(lv);
  let k = 0;
  let falls = 0;
  const route = lv.route;
  const block = (id: string) => {
    const b = lv.blocks.find((x) => x.id === id);
    assert.ok(b, `${lv.name}: block ${id}`);
    return pose(b, run.t);
  };
  const target = (w: Waypoint): { x: number; z: number; vx: number; vz: number } => {
    if (!w.ride) return { x: w.x, z: w.z, vx: 0, vz: 0 };
    const p = block(w.ride);
    return { x: p.c.x + w.x, z: p.c.z + w.z, vx: p.vel.x, vz: p.vel.z };
  };
  const ready = (w: Waypoint): boolean => {
    if (!w.wait) return true;
    const p = block(w.wait.id);
    const q = w.wait;
    if (q.x !== undefined && Math.abs(p.c.x - q.x) > q.d) return false;
    if (q.y !== undefined && Math.abs(p.c.y - q.y) > q.d) return false;
    if (q.z !== undefined && Math.abs(p.c.z - q.z) > q.d) return false;
    if (q.yaw !== undefined) {
      const a = (((p.yaw - q.yaw) % Math.PI) + Math.PI) % Math.PI;
      if (Math.min(a, Math.PI - a) > q.d) return false;
    }
    return true;
  };
  let hold = { x: lv.start.x, z: lv.start.z } as Waypoint;
  let released = -1;
  while (run.t < maxTime && run.status !== "won") {
    let w = route[Math.min(k, route.length - 1)];
    let goal = w;
    // Once a wait is over, commit to the move (do not stop half way).
    if (released < k && ready(w)) released = k;
    if (released < k) goal = hold;
    const tg = target(goal);
    const dx = tg.x - run.ball.p.x, dz = tg.z - run.ball.p.z;
    const dist = Math.hypot(dx, dz);
    if (goal === w && dist < (w.r ?? 0.6)) {
      hold = w;
      k++;
      w = route[Math.min(k, route.length - 1)];
    }
    const cap = goal.s ?? 3.5;
    const sp = goal.pass && goal === w ? cap : Math.min(cap, 0.3 + 1.6 * dist);
    const vx = dist > 1e-6 ? (dx / dist) * sp + tg.vx : tg.vx;
    const vz = dist > 1e-6 ? (dz / dist) * sp + tg.vz : tg.vz;
    const gain = 1.2;
    step(run, lv, run.t < delay ? { x: 0, z: 0 } : { x: (vx - run.ball.v.x) * gain, z: (vz - run.ball.v.z) * gain });
    run.events.length = 0;
    if (trace && Math.round(run.t * 120) % 30 === 0) {
      const b = run.ball;
      console.log(`t=${run.t.toFixed(2)} k=${k}${goal === w ? "" : " hold"} p=(${b.p.x.toFixed(2)},${b.p.y.toFixed(2)},${b.p.z.toFixed(2)}) v=(${b.v.x.toFixed(2)},${b.v.y.toFixed(2)},${b.v.z.toFixed(2)}) g=${b.grounded ? b.surf : "air"}`);
    }
    if (run.status === "fell") {
      falls++;
      break;
    }
  }
  return { run, time: run.t, falls, reached: k };
}

check("24 levels in 6 worlds, every level well formed", () => {
  assert.equal(LEVELS.length, 24);
  assert.equal(WORLDS.length, 6);
  assert.equal(new Set(LEVELS.map((l) => l.name)).size, LEVELS.length, "unique names");
  for (let w = 0; w < 6; w++) assert.equal(LEVELS.filter((l) => l.world === w).length, 4);
  LEVELS.forEach((lv, i) => {
    if (i > 0) assert.ok(lv.world >= LEVELS[i - 1].world, "worlds in order");
    assert.ok(lv.par > 0 && lv.hint.length > 0 && lv.gems.length >= 2 && lv.route.length > 0, lv.name);
    for (const b of lv.blocks) for (const v of [b.c.x, b.c.y, b.c.z, b.h.x, b.h.y, b.h.z]) assert.ok(Number.isFinite(v), `${lv.name} finite`);
    // the marble settles on the start pad
    const run = newRun(lv);
    for (let s = 0; s < 120; s++) step(run, lv, { x: 0, z: 0 });
    assert.equal(run.status, "play", `${lv.name}: start is solid`);
    assert.ok(run.ball.grounded && Math.abs(run.ball.p.y - lv.start.y - R) < 0.05, `${lv.name}: rests on the start`);
    assert.ok(Math.hypot(run.ball.p.x - lv.start.x, run.ball.p.z - lv.start.z) < 0.2, `${lv.name}: start is flat`);
    assert.ok(Math.hypot(lv.goal.x - lv.start.x, lv.goal.z - lv.start.z) > 8, `${lv.name}: goal is away from the start`);
  });
});

const times: number[] = [];
check("every level is completable: the autopilot reaches the goal, takes every gem and beats par", () => {
  const fails: string[] = [];
  LEVELS.forEach((lv, i) => {
    const r = autopilot(lv, 120, process.env.MT === String(i + 1), Number(process.env.MD ?? 0));
    const gems = r.run.gems.filter(Boolean).length;
    times.push(r.time);
    const p = r.run.ball.p;
    const line = `${String(i + 1).padStart(2)} ${lv.name.padEnd(18)} ${r.run.status.padEnd(5)} t=${r.time.toFixed(1).padStart(5)} par=${lv.par} gems=${gems}/${lv.gems.length} wp=${r.reached}/${lv.route.length} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
    console.log("      " + line);
    if (r.run.status !== "won" || gems !== lv.gems.length || r.time > lv.par) fails.push(line);
    else assert.equal(starsFor(lv, r.time, gems), 3);
  });
  assert.deepEqual(fails, []);
});

check("not a fluke of timing: every level is still finished when the player starts late", () => {
  const fails: string[] = [];
  for (const delay of [0.7, 1.9, 3.3]) {
    LEVELS.forEach((lv) => {
      const r = autopilot(lv, 120, false, delay);
      if (r.run.status !== "won") fails.push(`${lv.name} (start +${delay}s)`);
    });
  }
  assert.deepEqual(fails, []);
});

check("difficulty rises: later worlds take longer on average", () => {
  const avg = (w: number): number => {
    const t = LEVELS.map((l, i) => (l.world === w ? times[i] : 0)).filter(Boolean);
    return t.reduce((a, b) => a + b, 0) / t.length;
  };
  assert.ok(avg(0) < avg(5), "the summit takes longer than the meadow");
  assert.ok(LEVELS[0].blocks.filter((b) => b.surf === "wall").length >= 2, "level 1 has rails");
});

check("stars: finish, par and gems", () => {
  const lv = LEVELS[0];
  assert.equal(starsFor(lv, lv.par + 1, 0), 1);
  assert.equal(starsFor(lv, lv.par, 0), 2);
  assert.equal(starsFor(lv, lv.par, lv.gems.length), 3);
});


console.log(`\n${passed} marble checks passed`);
