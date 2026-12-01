/** Sky Relay flight rules and routes. Run with: npm test -- sky-relay */
import assert from "node:assert/strict";
import { BOOST_R, boostsFor, COURSES, finalTime, Flight, FlightEvent, flightMedal, gateAt, gatesFor, medalFor, MISS_PENALTY, newFlight, stallSpeed, stepFlight, STORM_R, stormsFor, windAt } from "../src/arena/relay/rules";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const DT = 1 / 60;

/** A scripted pilot: steers at where the next gate will be when it gets there. `boosts` also dips through boost rings. */
function fly(f: Flight, boosts: boolean): FlightEvent[] {
  const events: FlightEvent[] = [];
  for (let i = 0; i < 9000 && f.next < f.gates.length; i++) {
    const gate = f.gates[f.next];
    const ring = f.boosts[f.nextBoost];
    const aim = boosts && ring && ring.distance < gate.distance ? ring : gateAt(gate, f.course.pulse, f.time + (gate.distance - f.distance) / f.speed);
    const e = stepFlight(f, (aim.x - f.x) * 0.45 - f.vx * 0.1, (aim.y - f.y) * 0.6 - f.vy * 0.05, DT);
    if (e) events.push(e);
  }
  return events;
}

check("five routes, each harder than the last and well formed", () => {
  assert.equal(COURSES.length, 5);
  assert.deepEqual(COURSES.map((c) => c.level), [1, 2, 3, 4, 5]);
  assert.equal(new Set(COURSES.map((c) => c.id)).size, 5);
  for (const [i, c] of COURSES.entries()) {
    const gates = gatesFor(c);
    assert.equal(gates.length, c.count);
    assert.ok(c.medals[0] < c.medals[1] && c.medals[1] < c.medals[2], `${c.name} medal ladder`);
    for (const g of gates) for (const t of [0, 1.3, 7.7]) {
      const at = gateAt(g, c.pulse, t);
      assert.ok(Math.abs(at.x) < 11 && at.y > 1.6 && at.y < 8.6, `${c.name} gate centre in reach`);
      assert.ok(at.r >= 1.5, `${c.name} gate never too small`);
    }
    for (const s of stormsFor(c)) {
      assert.ok(gates.every((g) => Math.abs(g.distance - s.distance) >= c.interval / 2 - 1e-9), `${c.name} storm between gates`);
      assert.ok(boostsFor(c).every((b) => b.distance !== s.distance), `${c.name} no boost inside a storm gap`);
    }
    for (const g of c.gusts) assert.ok(g.from > 30 && g.to < gates[c.count - 1].distance && g.to - g.from >= 20, `${c.name} gust on the route`);
    if (i) {
      const p = COURSES[i - 1];
      assert.ok(c.speed > p.speed && c.radius < p.radius && c.count > p.count, `${c.name} is faster with more, smaller gates than ${p.name}`);
    }
  }
  const first = COURSES[0];
  assert.ok(!first.wind && !first.sway && !first.pulse && !first.storms && !first.gusts.length, "the first route has no hazards");
  const last = COURSES[4];
  assert.ok(last.sway && last.pulse && stormsFor(last).length >= 5 && last.gusts.length >= 3, "the last route has every hazard");
});

check("a steady pilot clears every gate on every route, dodges every storm and earns silver", () => {
  for (const c of COURSES) {
    const f = newFlight(c);
    const events = fly(f, false);
    assert.equal(f.hits, c.count, c.name);
    assert.equal(f.longest, c.count);
    assert.equal(f.stormsHit, 0, `${c.name} storms`);
    assert.ok(!events.includes("stall"), `${c.name} no stall`);
    assert.ok(f.score >= c.count * 100);
    assert.notEqual(flightMedal(f), "Flight complete");
    assert.notEqual(flightMedal(f), "Bronze", `${c.name} steady time ${finalTime(f).toFixed(1)} vs silver ${c.medals[1]}`);
    const lastScore = f.score;
    const lastTime = f.time;
    stepFlight(f, 1, 1, DT);
    assert.equal(f.score, lastScore);
    assert.equal(f.time, lastTime, "the clock stops at the last gate");
    console.log(`      ${c.name}: steady ${finalTime(f).toFixed(1)}s`);
  }
});

check("a pilot who also dips through the boost rings earns gold; boosts are what make the difference", () => {
  for (const c of COURSES) {
    const steady = newFlight(c);
    fly(steady, false);
    const ace = newFlight(c);
    const events = fly(ace, true);
    assert.equal(ace.hits, c.count, c.name);
    assert.equal(ace.boostsHit, ace.boosts.length, `${c.name} boosts`);
    assert.ok(events.includes("boost"));
    assert.ok(finalTime(ace) < finalTime(steady) - 0.5, `${c.name} boosts save time`);
    assert.equal(flightMedal(ace), "Gold", `${c.name} ace time ${finalTime(ace).toFixed(1)} vs gold ${c.medals[0]}`);
    assert.ok(finalTime(steady) > c.medals[0], `${c.name} gold needs more than steady flying`);
    console.log(`      ${c.name}: ace ${finalTime(ace).toFixed(1)}s, gold ${c.medals[0]}s`);
  }
});

check("flying is deterministic", () => {
  const a = newFlight(COURSES[4]);
  const b = newFlight(COURSES[4]);
  fly(a, true);
  fly(b, true);
  assert.deepEqual(a, b);
});

check("centre passes score a bonus; a missed gate breaks the chain and costs time", () => {
  const f = newFlight(COURSES[0]);
  for (let i = 0; i < 150; i++) stepFlight(f, 0, 0, DT);
  assert.equal(f.score, 150);
  let e: FlightEvent | undefined;
  while (f.next < 2) e = stepFlight(f, -1, -1, DT) ?? e;
  assert.equal(e, "miss");
  assert.equal(f.chain, 0);
  assert.equal(f.hits, 1);
  assert.equal(f.penalty, MISS_PENALTY);
  assert.ok(finalTime(f) > f.time);
});

check("bank to turn: the glider rolls first, then slides; it turns harder when fast", () => {
  const f = newFlight(COURSES[0]);
  stepFlight(f, 1, 0, DT);
  assert.ok(f.roll > 0 && f.roll < 0.3, "roll eases in");
  for (let i = 0; i < 30; i++) stepFlight(f, 1, 0, DT);
  assert.ok(f.roll > 0.8 && f.vx > 5 && f.x > 1);
  const slow = newFlight(COURSES[0]);
  const fast = newFlight(COURSES[0]);
  slow.speed = 7;
  fast.speed = 14;
  for (let i = 0; i < 20; i++) {
    stepFlight(slow, 1, 0, DT);
    stepFlight(fast, 1, 0, DT);
  }
  assert.ok(fast.vx > slow.vx * 1.2);
});

check("diving gains speed, climbing spends it, and climbing for too long stalls", () => {
  const c = COURSES[1];
  const dive = newFlight(c);
  dive.y = 9;
  for (let i = 0; i < 45; i++) stepFlight(dive, 0, -1, DT);
  assert.ok(dive.speed > c.speed + 1.5, `dive speed ${dive.speed}`);
  const climb = newFlight(c);
  climb.y = 1;
  let stalled = false;
  for (let i = 0; i < 45; i++) stepFlight(climb, 0, 1, DT);
  assert.ok(climb.speed < c.speed - 1.5 && climb.y > 4, `climb speed ${climb.speed}`);
  // keep hauling back on the stick with no height limit in the way
  for (let i = 0; i < 200 && !stalled; i++) {
    climb.y = 3;
    stalled = stepFlight(climb, 0, 1, DT) === "stall" || climb.stalled;
  }
  assert.ok(stalled && climb.speed <= stallSpeed(c) + 0.5);
  const before = climb.y;
  for (let i = 0; i < 20; i++) stepFlight(climb, 0, 1, DT);
  assert.ok(climb.y < before, "the nose drops in a stall even with the stick held back");
  for (let i = 0; i < 240; i++) stepFlight(climb, 0, 0, DT);
  assert.ok(!climb.stalled, "speed comes back and the stall ends");
});

check("gusts shove the glider and ramp in and out", () => {
  const c = COURSES[2];
  const up = c.gusts[0];
  assert.deepEqual(windAt(c, up.from - 1).y, 0);
  assert.ok(windAt(c, up.from + 2).y > 0 && windAt(c, up.from + 2).y < up.y);
  assert.equal(windAt(c, (up.from + up.to) / 2).y, up.y);
  const f = newFlight(c);
  f.distance = up.from + 6;
  f.next = f.gates.findIndex((g) => g.distance > f.distance);
  for (let i = 0; i < 40; i++) stepFlight(f, 0, 0, DT);
  assert.ok(f.y > 4.2, "an updraft lifts a hands-off glider");
});

check("a storm cell slows you, costs time and breaks the chain; a boost ring speeds you up", () => {
  const c = COURSES[1];
  const f = newFlight(c);
  const s = f.storms[0];
  f.distance = s.distance - 1;
  f.next = f.gates.findIndex((g) => g.distance > s.distance);
  f.nextBoost = f.boosts.length;
  f.x = s.x + STORM_R * 0.5;
  f.y = s.y;
  f.chain = 3;
  let e: FlightEvent | undefined;
  for (let i = 0; i < 12 && !e; i++) e = stepFlight(f, 0, 0, DT);
  assert.equal(e, "storm");
  assert.ok(f.speed < c.speed * 0.75 && f.penalty > 0 && f.chain === 0 && f.stormsHit === 1);

  const g = newFlight(c);
  const ring = g.boosts[0];
  g.distance = ring.distance - 1;
  g.next = g.gates.findIndex((x) => x.distance > ring.distance);
  g.x = ring.x + BOOST_R * 0.5;
  g.y = ring.y;
  e = undefined;
  for (let i = 0; i < 12 && !e; i++) e = stepFlight(g, 0, 0, DT);
  assert.equal(e, "boost");
  for (let i = 0; i < 60; i++) stepFlight(g, 0, 0, DT);
  assert.ok(g.speed > c.speed + 2, `boosted to ${g.speed}`);
});

check("medals follow the time ladder", () => {
  const c = COURSES[0];
  assert.equal(medalFor(c, c.medals[0]), "Gold");
  assert.equal(medalFor(c, c.medals[0] + 0.1), "Silver");
  assert.equal(medalFor(c, c.medals[1] + 0.1), "Bronze");
  assert.equal(medalFor(c, c.medals[2] + 0.1), "Flight complete");
});

console.log(`${passed} sky relay checks passed.`);
