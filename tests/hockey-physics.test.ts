/** Air Hockey physics. Run with: npm test */
import assert from "node:assert/strict";
import {
  AI_LEVELS, aiMove, ARENAS, ArenaDef, clampPaddle, collidePucks, gateX, goalPoints, goalWidth, LADDER, matchStars, MAX_SPEED, newPuck, newRink, Paddle, PADDLE_R, pickThreat,
  predictX, Puck, PUCK_R, servePucks, stepPuck, TABLE,
} from "../src/arena/hockey/physics";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const still = (x: number, y: number): Paddle => ({ x, y, px: x, py: y });

check("puck bounces off a side wall with mirrored x velocity", () => {
  const p = newPuck();
  p.x = TABLE.w / 2 - PUCK_R - 0.01;
  p.y = 1;
  p.vx = 4;
  p.vy = 0;
  stepPuck(p, [still(0, 4), still(0, -4)], 1 / 60);
  assert.ok(p.vx < 0, "x velocity flipped");
  assert.ok(p.x <= TABLE.w / 2 - PUCK_R + 1e-9, "stays on the table");
});

check("goal only counts inside the goal mouth", () => {
  const p = newPuck();
  p.x = 0;
  p.y = TABLE.h / 2 - 0.05;
  p.vy = 6;
  const r = stepPuck(p, [still(2, 3), still(0, -4)], 1 / 30);
  assert.equal(r.goal, 1, "puck past the bottom end scores for the top player (1)");
  const q = newPuck();
  q.x = TABLE.goalW / 2 + 0.6;
  q.y = TABLE.h / 2 - PUCK_R - 0.01;
  q.vy = 6;
  const r2 = stepPuck(q, [still(-2, 3), still(0, -4)], 1 / 30);
  assert.equal(r2.goal, null);
  assert.ok(q.vy < 0, "bounced off the end wall");
});

check("puck never exceeds the max speed", () => {
  const p = newPuck();
  p.x = 0;
  p.y = 1;
  const pad: Paddle = { x: 0, y: 1.3, px: 0, py: 4 };
  stepPuck(p, [pad, still(0, -4)], 1 / 60);
  assert.ok(Math.hypot(p.vx, p.vy) <= MAX_SPEED + 1e-9);
  assert.ok(p.vy < 0, "hit towards the top");
});

check("a fast paddle cannot pass through the puck in one long frame", () => {
  const p = newPuck();
  p.x = 0;
  p.y = 1.5;
  const pad: Paddle = { x: 0, y: 0.6, px: 0, py: 3.5 }; // moved 2.9 units up through the puck in one step
  stepPuck(p, [pad, still(0, -4)], 1 / 20);
  assert.ok(p.vy < 0, "puck was hit, not passed");
  assert.ok(p.y < 0.6, "puck is ahead of the paddle");
});

check("paddles stay in their own half", () => {
  const a = clampPaddle(0, 10, -10);
  assert.ok(a.y >= PADDLE_R && a.x <= TABLE.w / 2 - PADDLE_R);
  const b = clampPaddle(1, 0, 3);
  assert.ok(b.y <= -PADDLE_R);
});

check("computer paddle moves towards a puck in its half and home otherwise", () => {
  const p = newPuck();
  p.x = 1;
  p.y = -2;
  p.vy = -1;
  const pad = still(0, -4);
  const m = aiMove(p, pad, 1, 1 / 60);
  assert.ok(m.y >= -4 - 1e-9 && Math.hypot(m.x - pad.x, m.y - pad.y) > 0);
  const far = newPuck();
  far.y = 3;
  const home = aiMove(far, still(2, -1), 1, 1);
  assert.ok(home.y < -1, "returns towards its goal");
});


check("a side-wall rebound earns a double only for the last striker in the cup", () => {
  const puck = { ...newPuck(), x: TABLE.w / 2 - PUCK_R - 0.02, vx: 8, striker: 0 };
  assert.equal(goalPoints(puck, 0, true), 1);
  stepPuck(puck, [], 0.04);
  assert.equal(goalPoints(puck, 0, true), 2);
  assert.equal(goalPoints(puck, 1, true), 1);
  assert.equal(goalPoints(puck, 0, false), 1);
});

check("a glancing hit sets the puck spinning, and spin bends its path", () => {
  const p = newPuck();
  p.x = 0.5;
  p.y = 1;
  // paddle sweeps sideways under the puck: mostly a rub, a little push
  const pad: Paddle = { x: 0.35, y: 1.6, px: -0.4, py: 1.75 };
  const r = stepPuck(p, [pad, still(0, -4)], 1 / 60);
  assert.ok(r.hit && r.impact > 0);
  assert.ok(Math.abs(p.spin ?? 0) > 1, `spin ${p.spin}`);
  const flat = stepPuck({ ...newPuck(), y: 1 }, [{ x: 0, y: 1.6, px: 0, py: 2.2 }, still(0, -4)], 1 / 60);
  assert.ok(flat.hit);
  const curve = { ...newPuck(), y: 3, vy: -6, spin: 8 };
  const straight = { ...newPuck(), y: 3, vy: -6, spin: 0 };
  for (let i = 0; i < 30; i++) {
    stepPuck(curve, [], 1 / 60);
    stepPuck(straight, [], 1 / 60);
  }
  assert.ok(Math.abs(straight.x) < 1e-9);
  assert.ok(Math.abs(curve.x) > 0.15, `curved by ${curve.x.toFixed(2)}`);
  assert.ok(Math.abs(Math.hypot(curve.vx, curve.vy) - Math.hypot(straight.vx, straight.vy)) < 1e-6, "spin does not change the speed");
  assert.ok(Math.abs(curve.spin!) < 8 && Math.abs(curve.spin!) > 1, "spin fades slowly");
});

check("a bumper kicks the puck away faster than it came", () => {
  const arena = ARENAS.find((a) => a.bumpers.length)!;
  const b = arena.bumpers[0];
  const p = { ...newPuck(), x: b.x, y: b.y + b.r + PUCK_R + 0.05, vy: -4 };
  const r = stepPuck(p, [], 1 / 30, newRink(arena));
  assert.equal(r.bumper, 0);
  assert.ok(p.vy > 4.5, `left at ${p.vy.toFixed(1)}`);
  assert.equal(stepPuck({ ...newPuck(), x: b.x, y: b.y + b.r + PUCK_R + 0.05, vy: -4 }, [], 1 / 30).bumper, null, "no bumpers on the plain rink");
});

check("a sliding gate blocks the puck only where it is", () => {
  const arena = ARENAS.find((a) => a.gates.length)!;
  const g = arena.gates[0];
  const rink = newRink(arena);
  rink.time = g.period / 4; // gate fully to one side
  const gx = gateX(g, rink.time);
  assert.ok(Math.abs(Math.abs(gx) - g.amp) < 1e-9);
  const blocked = { ...newPuck(), x: gx, y: g.y + 0.6, vy: -6 };
  for (let i = 0; i < 12; i++) stepPuck(blocked, [], 1 / 60, rink);
  assert.ok(blocked.vy > 0 && blocked.y > g.y, "bounced back");
  const free = { ...newPuck(), x: -gx, y: g.y + 0.6, vy: -6 };
  for (let i = 0; i < 12; i++) stepPuck(free, [], 1 / 60, rink);
  assert.ok(free.vy < 0 && free.y < g.y, "passed on the open side");
  for (const a of ARENAS) for (const gt of a.gates) assert.ok(gt.amp + gt.w / 2 <= TABLE.w / 2 + 1e-9, `${a.name}: gate leaves the table`);
});

check("shrinking goals: narrower with each goal, never closed", () => {
  const arena = ARENAS.find((a) => a.shrink)!;
  assert.ok(goalWidth(arena, 0) > goalWidth(arena, 3) && goalWidth(arena, 3) > goalWidth(arena, 6));
  assert.ok(goalWidth(arena, 50) >= PUCK_R * 4, "a puck always fits");
  assert.equal(goalWidth(ARENAS[0], 9), TABLE.goalW);
  const shot = (goals: number): 0 | 1 | null => {
    const rink = newRink(arena);
    rink.goalW = goalWidth(arena, goals);
    return stepPuck({ ...newPuck(), x: 0.85, y: TABLE.h / 2 - 0.05, vy: 6 }, [], 1 / 30, rink).goal;
  };
  assert.equal(shot(0), 1);
  assert.equal(shot(8), null);
});

check("two pucks bounce off each other and a serve never overlaps anything", () => {
  const a = { ...newPuck(), x: -0.2, vx: 3 };
  const b = { ...newPuck(), x: 0.2, vx: -3 };
  assert.ok(collidePucks([a, b]));
  assert.ok(a.vx < 0 && b.vx > 0 && Math.abs(b.x - a.x) >= PUCK_R * 2 - 1e-9);
  assert.ok(!collidePucks([{ ...newPuck(), x: -2 }, { ...newPuck(), x: 2 }]));
  for (const arena of ARENAS) {
    for (const towards of [0, 1] as const) {
      const pucks = servePucks(arena.pucks, towards);
      assert.equal(pucks.length, arena.pucks);
      if (arena.pucks === 1) assert.ok(towards === 0 ? pucks[0].y > 0 : pucks[0].y < 0);
      for (const p of pucks) {
        for (const bm of arena.bumpers) assert.ok(Math.hypot(p.x - bm.x, p.y - bm.y) > bm.r + PUCK_R, `${arena.name}: served onto a bumper`);
        for (const g of arena.gates) assert.ok(Math.abs(p.y - g.y) > PUCK_R + 0.2, `${arena.name}: served onto a gate`);
      }
    }
  }
});

check("the champion reads rebounds and watches the most dangerous puck", () => {
  const xr = TABLE.w / 2 - PUCK_R;
  const p = { ...newPuck(), x: 2, y: 3, vx: 6, vy: -6 };
  const at = predictX(p, -3)!;
  // straight line would end at x = 8: folded back off the right wall
  assert.ok(Math.abs(at - (2 * xr - 8)) < 1e-9, `predicted ${at}`);
  assert.equal(predictX({ ...newPuck(), y: 3, vy: 4 }, -3), null, "moving away");
  const near = { ...newPuck(), y: -2, vy: -1 };
  const far = { ...newPuck(), y: 3, vy: 2 };
  assert.equal(pickThreat([far, near]), near);
  // champion waits at the predicted spot; easy just shadows the puck
  const champ = aiMove(p, still(0, -3.9), 3, 1);
  const easy = aiMove(p, still(0, -3.9), 0, 1);
  assert.ok(Math.abs(champ.x - Math.max(-1.6, Math.min(1.6, predictX(p, -TABLE.h / 2 + 1.7)!))) < 0.05);
  assert.ok(easy.x !== champ.x);
});

/** The top-side computer, mirrored so it can play the bottom side too. */
const flipPuck = (p: Puck): Puck => ({ ...p, y: -p.y, vy: -p.vy });
const flipPad = (k: Paddle): Paddle => ({ x: k.x, y: -k.y, px: k.px, py: -k.py });
/** Two computers play a match. Returns the score and the longest time any puck sat still. */
const match = (arena: ArenaDef, levels: [number, number], target: number, minutes = 8): { score: [number, number]; stuck: number } => {
  const rink = newRink(arena);
  // Off-centre starts: two mirror-image computers on the centre line would pinch the puck between them for ever.
  const pads: Paddle[] = [still(0.8, TABLE.h / 2 - 1.1), still(-0.3, -TABLE.h / 2 + 1.1)];
  let pucks = servePucks(arena.pucks, 0);
  const score: [number, number] = [0, 0];
  const dt = 1 / 60;
  let still_ = 0;
  let stuck = 0;
  for (let step = 0; step < minutes * 60 * 60 && Math.max(...score) < target; step++) {
    rink.time += dt;
    for (const k of pads) {
      k.px = k.x;
      k.py = k.y;
    }
    const m1 = aiMove(pickThreat(pucks), pads[1], levels[1], dt, pads[0]);
    const m0 = aiMove(pickThreat(pucks.map(flipPuck)), flipPad(pads[0]), levels[0], dt, flipPad(pads[1]));
    Object.assign(pads[1], m1);
    Object.assign(pads[0], { x: m0.x, y: -m0.y });
    let scored: 0 | 1 | null = null;
    for (const p of pucks) {
      const r = stepPuck(p, pads, dt, rink);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy) && Number.isFinite(p.spin), `${arena.name}: puck went NaN`);
      assert.ok(Math.abs(p.x) <= TABLE.w / 2 && Math.abs(p.y) <= TABLE.h / 2 + 1, `${arena.name}: puck left the table`);
      assert.ok(Math.hypot(p.vx, p.vy) <= MAX_SPEED + 1e-6);
      if (r.goal !== null && scored === null) {
        scored = r.goal;
        score[r.goal] += goalPoints(p, r.goal, !!arena.banks);
      }
    }
    collidePucks(pucks);
    if (scored !== null) {
      rink.goalW = goalWidth(arena, score[0] + score[1]);
      pucks = servePucks(arena.pucks, scored === 0 ? 1 : 0);
      still_ = 0;
    }
    still_ = pucks.every((p) => Math.hypot(p.vx, p.vy) < 0.05) ? still_ + dt : 0;
    stuck = Math.max(stuck, still_);
  }
  return { score, stuck };
};

check("every arena plays a full match between two computers without a stuck puck", () => {
  assert.ok(ARENAS.length >= 6 && new Set(ARENAS.map((a) => a.name)).size === ARENAS.length);
  const order = ARENAS.map((a) => a.difficulty);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "arenas are listed from gentle to wild");
  for (const arena of ARENAS) {
    const { score, stuck } = match(arena, [1, 1], 5);
    console.log(`      ${arena.name}: medium v medium ${score[0]}-${score[1]}, longest stand-still ${stuck.toFixed(1)} s`);
    assert.ok(Math.max(...score) >= 5, `${arena.name}: nobody reached 5 (${score})`);
    assert.ok(stuck < 5, `${arena.name}: pucks sat still for ${stuck.toFixed(1)} s`);
  }
});

check("better computer levels win: champion beats hard beats easy", () => {
  assert.equal(AI_LEVELS.length, 4);
  let champ = 0;
  let hard = 0;
  let easyVsChamp = 0;
  let easyVsHard = 0;
  for (const arena of ARENAS) {
    const a = match(arena, [0, 3], 7).score;
    const b = match(arena, [0, 2], 7).score;
    const c = match(arena, [2, 3], 7).score;
    console.log(`      ${arena.name}: easy v champion ${a[0]}-${a[1]}, easy v hard ${b[0]}-${b[1]}, hard v champion ${c[0]}-${c[1]}`);
    easyVsChamp += a[0];
    champ += a[1];
    easyVsHard += b[0];
    hard += b[1];
  }
  assert.ok(champ > easyVsChamp * 2, `champion ${champ} v easy ${easyVsChamp}`);
  assert.ok(hard > easyVsHard, `hard ${hard} v easy ${easyVsHard}`);
});

check("the tournament ladder climbs, and stars reward a clear win", () => {
  assert.equal(LADDER.length, 5);
  for (const [i, r] of LADDER.entries()) {
    assert.ok(ARENAS[r.arena] && r.level >= 0 && r.level < AI_LEVELS.length && r.target >= 3);
    if (i > 0) assert.ok(r.level >= LADDER[i - 1].level && ARENAS[r.arena].difficulty >= ARENAS[LADDER[i - 1].arena].difficulty, "each rung is at least as hard as the last");
  }
  assert.equal(LADDER[0].level, 0);
  assert.equal(LADDER[4].level, 3);
  assert.deepEqual([matchStars(7, 2), matchStars(7, 4), matchStars(7, 6), matchStars(3, 7)], [3, 2, 1, 0]);
});

console.log(`${passed} hockey physics checks passed.`);
