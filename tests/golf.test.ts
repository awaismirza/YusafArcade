/** Mini Golf physics and courses. Run with: npm test */
import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { COURSES, HOLES, holeWalls, onFairway, roundStars, SUMMIT, surfaceAt } from "../src/arena/golf/course";
import { Ball, BALL_R, Fx, PIPE_R, planShot, previewShot, simulateShot, stepBall } from "../src/arena/golf/physics";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const first = HOLES[0];

const ALL = COURSES.flatMap((c) => c.holes);
const roll = (b: Ball, h = first, max = 900, fx?: Fx[]): string => {
  let s = "moving";
  for (let i = 0; i < max && s === "moving"; i++) s = stepBall(b, h, i / 60, 1 / 60, fx);
  return s;
};

check("three courses of rising difficulty; every hole is well formed", () => {
  assert.deepEqual(COURSES.map((c) => c.holes.length), [9, 6, 6]);
  assert.deepEqual(COURSES.map((c) => c.stars), [1, 2, 3]);
  assert.equal(new Set(ALL.map((h) => h.name)).size, ALL.length, "hole names are unique");
  const overPar = COURSES.map((c) => c.holes.reduce((a, h) => a + h.par, 0) / c.holes.length);
  assert.ok(overPar[0] < overPar[1] && overPar[1] < overPar[2], "average par rises with difficulty");
  for (const h of ALL) {
    const dry = (p: { x: number; y: number }, what: string): void => {
      assert.ok(onFairway(h, p.x, p.y), `${h.name} ${what} on the fairway`);
      assert.ok(!h.water.some((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h), `${h.name} ${what} is dry`);
      for (const w of holeWalls(h)) assert.ok(p.x < w.x - BALL_R || p.x > w.x + w.w + BALL_R || p.y < w.y - BALL_R || p.y > w.y + w.h + BALL_R, `${h.name} ${what} clear of walls`);
    };
    dry(h.tee, "tee");
    dry(h.cup, "cup");
    assert.equal(surfaceAt(h, h.tee.x, h.tee.y), "grass", `${h.name} tees off grass`);
    assert.ok(holeWalls(h).length >= 4, `${h.name} walls`);
    for (const p of h.pipes) {
      dry(p.a, "pipe mouth");
      dry(p.b, "pipe exit");
      for (const q of h.pipes) assert.ok(Math.hypot(p.b.x - q.a.x, p.b.y - q.a.y) > PIPE_R + BALL_R, `${h.name} pipe exit clear of mouths`);
      assert.ok(Math.hypot(p.a.x - h.cup.x, p.a.y - h.cup.y) > 1, `${h.name} pipe away from the cup`);
    }
    for (const u of h.bumpers) assert.ok(Math.hypot(u.x - h.cup.x, u.y - h.cup.y) > u.r + 0.5 && Math.hypot(u.x - h.tee.x, u.y - h.tee.y) > u.r + 0.5, `${h.name} bumper spacing`);
  }
});

check("ice is slippery, sand is sticky", () => {
  const ice = SUMMIT[0];
  const sandy = HOLES[8];
  const run = (h: typeof ice, x: number, y: number, vx: number, vy: number): number => {
    const b: Ball = { x, y, vx, vy };
    for (let i = 0; i < 12; i++) stepBall(b, h, 0, 1 / 60);
    return Math.hypot(b.vx, b.vy);
  };
  assert.equal(surfaceAt(ice, 0.5, 8), "ice");
  assert.equal(surfaceAt(sandy, 1, 1.9), "sand");
  const onIce = run(ice, 0.5, 8.5, 0, -2);
  const onGrass = run(first, 1.5, 9, 0, -2);
  const onSand = run(sandy, 0.6, 1.9, 0.5, -2);
  assert.ok(onIce > onGrass && onGrass > onSand, `${onIce} > ${onGrass} > ${onSand}`);
});

check("a pipe carries the ball to its far end and fires it out", () => {
  const h = SUMMIT[1];
  const p = h.pipes[0];
  const fx: Fx[] = [];
  const b: Ball = { x: p.a.x, y: p.a.y + 1, vx: 0, vy: -2.5 };
  for (let i = 0; i < 40 && !fx.length; i++) stepBall(b, h, i / 60, 1 / 60, fx);
  assert.equal(fx[0]?.kind, "pipe");
  assert.ok(Math.hypot(b.x - p.b.x, b.y - p.b.y) < 0.2, "came out at the far end");
  assert.ok(Math.hypot(b.vx, b.vy) >= 2.9 && b.vy < 0, "fired out along the pipe");
});

check("bumpers kick, walls soak up speed, and both are reported", () => {
  const h = HOLES[2];
  const u = h.bumpers[2];
  const fx: Fx[] = [];
  const b: Ball = { x: u.x, y: u.y + 1, vx: 0, vy: -3 };
  for (let i = 0; i < 20 && !fx.length; i++) stepBall(b, h, 0, 1 / 60, fx);
  assert.equal(fx[0]?.kind, "bumper");
  assert.ok(b.vy > 2.6, `kicked back harder than a wall would (${b.vy})`);
  const w: Ball = { x: 2.6, y: 9, vx: 5, vy: 1 };
  const wfx: Fx[] = [];
  for (let i = 0; i < 10; i++) stepBall(w, first, 0, 1 / 60, wfx);
  assert.equal(wfx[0]?.kind, "wall");
  assert.ok(w.vx < 0 && w.vx > -5 * 0.75 && w.vy > 0 && w.vy < 1, "lost speed along and across the wall");
});

check("a fast ball off-centre lips out and curls; dead weight drops", () => {
  const fx: Fx[] = [];
  const b: Ball = { x: 1.5 + 0.15, y: 2.6, vx: 0, vy: -5.5 };
  let s = "moving";
  for (let i = 0; i < 40 && s === "moving" && b.y > 1.0; i++) s = stepBall(b, first, 0, 1 / 60, fx);
  assert.notEqual(s, "sunk");
  assert.ok(fx.some((f) => f.kind === "lip"), "lip-out reported");
  assert.ok(b.vx < -0.3, `curled across the cup (${b.vx})`);
  const edge: Ball = { x: 1.5 + 0.15, y: 1.9, vx: 0, vy: -1.6 };
  assert.equal(roll(edge), "sunk");
});

check("a ball comes to rest on a gentle hill but not on a steep one", () => {
  const crown = SUMMIT[5];
  const b: Ball = { x: 3.5, y: 3, vx: 0, vy: 0 };
  assert.equal(stepBall(b, crown, 0, 1 / 60), "stopped");
  const steep = HOLES[4];
  const c: Ball = { x: 2, y: 6, vx: 0, vy: 0 };
  assert.equal(stepBall(c, steep, 0, 1 / 60), "moving");
});

check("the aim guide follows the real shot and marks the first bounce", () => {
  const p = previewShot(first, first.tee, 0, 0.6, 0);
  assert.ok(p.bounce && Math.abs(p.bounce.x - (3 - BALL_R)) < 0.1, "bounce on the right-hand wall");
  const last = p.pts[p.pts.length - 1];
  assert.ok(last.x < p.bounce.x, "carries on a little after the bounce");
  const clear = previewShot(first, first.tee, -Math.PI / 2, 0.3, 0);
  assert.equal(clear.bounce, null);
  assert.ok(clear.pts.length > 5 && clear.pts.every((q) => Math.abs(q.x - 1.5) < 1e-6));
});

check("stars reward par", () => {
  const par = HOLES.reduce((a, h) => a + h.par, 0);
  assert.equal(roundStars(par, HOLES), 3);
  assert.equal(roundStars(par + 9, HOLES), 2);
  assert.equal(roundStars(par + 10, HOLES), 1);
});

check("a ball rolling on flat ground slows down and stops", () => {
  const b: Ball = { x: 1.5, y: 9, vx: 0, vy: -2 };
  assert.equal(roll(b), "stopped");
  assert.ok(b.y < 9 && b.y > 7);
});

check("a ball bounces off a wall", () => {
  const b: Ball = { x: 2.6, y: 9, vx: 5, vy: 0 };
  for (let i = 0; i < 10; i++) stepBall(b, first, i / 60, 1 / 60);
  assert.ok(b.vx < 0, "rebounded");
  assert.ok(b.x < 3, "still inside");
});

check("the cup only captures a slow ball", () => {
  const fast: Ball = { x: 1.5, y: 2.5, vx: 0, vy: -8 };
  let s = "moving";
  for (let i = 0; i < 5 && s === "moving"; i++) s = stepBall(fast, first, i / 60, 1 / 60);
  assert.notEqual(s, "sunk", "a fast ball lips out");
  const slow: Ball = { x: 1.5, y: 2.1, vx: 0, vy: -1.5 };
  s = "moving";
  for (let i = 0; i < 60 && s === "moving"; i++) s = stepBall(slow, first, i / 60, 1 / 60);
  assert.equal(s, "sunk");
});

check("every hole can be finished within 8 shots by the planner", () => {
  for (const [i, h] of ALL.entries()) {
    const rng = mulberry32(100 + i);
    let at = { ...h.tee };
    let t = 0;
    let shots = 0;
    let done = false;
    while (shots < 8 && !done) {
      const p = planShot(h, at, t, rng, 220);
      shots++;
      t = p.result.t;
      if (p.result.state === "sunk") done = true;
      else at = { x: p.result.x, y: p.result.y };
    }
    assert.ok(done, `${h.name} not finished in 8 shots`);
    console.log(`      ${h.name}: ${shots} shot(s), par ${h.par}`);
  }
});

check("water puts the ball back where it was hit from", () => {
  const h = HOLES.find((x) => x.water.length)!;
  const r = simulateShot(h, h.tee, -Math.PI / 2 - 0.3, 0.75, 0);
  assert.equal(r.state, "water");
  assert.deepEqual({ x: r.x, y: r.y }, h.tee);
});

console.log(`${passed} golf checks passed.`);
