import assert from "node:assert/strict";
import {
  CEILING,
  CONTRACTS,
  EDGE,
  FOOT,
  MAX_TILT,
  SAFE_DRIFT,
  SAFE_FALL,
  SAFE_TILT,
  clearance,
  fly,
  groundUnder,
  landingPoints,
  landingStars,
  mass,
  padSpeed,
  padX,
  safeFall,
  settleGear,
  spawn,
  terrain,
  windAt,
  type Contract,
  type Flight,
  type FlightEvent,
} from "../src/arena/moon/physics";

// Every contract is well formed.
assert.ok(CONTRACTS.length >= 9);
assert.equal(new Set(CONTRACTS.map((c) => c.id)).size, CONTRACTS.length);
CONTRACTS.forEach((c, n) => {
  if (n) assert.ok(c.difficulty >= CONTRACTS[n - 1].difficulty, "difficulty never drops: " + c.name);
  assert.ok(Math.abs(c.startX) < EDGE - 2 && c.par < c.fuel && c.pads.length >= 1, c.name);
  for (const p of c.pads) {
    assert.ok(p.width > 2 * FOOT + 1.2, c.name + ": the feet fit the pad with room to spare");
    for (const at of [-1, 0, 1]) {
      const x = p.x + at * (p.sway ?? 0);
      assert.ok(Math.abs(x) + p.width / 2 < EDGE - 1.5, c.name + ": pad inside the flight zone");
      assert.equal(terrain(c, x), 0, c.name + ": flat under the pad along its whole track");
      assert.ok(terrain(c, x + p.width / 2) < 1e-9);
    }
  }
  if (c.canyon) assert.ok(c.canyon.gap > c.pads[0].width && c.canyon.depth + 2.5 < spawn(c).y && terrain(c, c.pads[0].x + c.canyon.gap / 2 + 1) >= c.canyon.depth);
  for (let x = -EDGE; x <= EDGE; x += 0.25) assert.ok(terrain(c, x) >= 0 && terrain(c, x) < CEILING - 6, c.name + ": room to fly over everything");
});
assert.ok(CONTRACTS[0].difficulty === 1 && CONTRACTS.at(-1)!.difficulty === 5 && CONTRACTS.at(-1)!.pads.length >= 3);
for (const feature of ["wind", "canyon", "fragile"] as const) assert.ok(CONTRACTS.some((c) => c[feature]), feature);
assert.ok(CONTRACTS.some((c) => c.pads.some((p) => p.sway)) && CONTRACTS.some((c) => c.gravity < 0.7) && CONTRACTS.some((c) => c.gravity > 2));

// A simple pilot: cruise above the highest ground on the way, line up over the pad, then sink at a speed that eases off.
function pilot(s: Flight, c: Contract): { side: number; lift: boolean } {
  if (s.grounded) return { side: 0, lift: true };
  const p = c.pads[s.stop];
  const dx = padX(p, s.t) - s.x;
  const slack = p.width / 2 - FOOT - 0.3;
  let top = 0;
  for (let x = Math.min(s.x, s.x + dx) - FOOT - 0.4; x <= Math.max(s.x, s.x + dx) + FOOT + 0.4; x += 0.2) top = Math.max(top, terrain(c, x));
  const wantVx = Math.max(-2.3, Math.min(2.3, dx * 1.1)) + padSpeed(p, s.t);
  let side = Math.max(-1, Math.min(1, (wantVx - s.vx) * 2.5));
  const lined = Math.abs(dx) < slack && Math.abs(s.vx - padSpeed(p, s.t)) < 0.9;
  const cruise = top + 1.6;
  const wantVy = lined ? -Math.min(2.4, 0.3 + 0.5 * s.y) : Math.max(-1.6, Math.min(1.6, (cruise - s.y) * 1.2));
  if (s.y < 0.7) side = Math.max(-0.5, Math.min(0.5, side));
  return { side, lift: s.vy < wantVy };
}
function run(c: Contract, steer: (s: Flight, c: Contract) => { side: number; lift: boolean }, dt = 1 / 60): { s: Flight; events: FlightEvent[] } {
  const s = spawn(c);
  const events: FlightEvent[] = [];
  for (let i = 0; i < 60 * 240 && s.result === "flying"; i++) {
    const { side, lift } = steer(s, c);
    const e = fly(s, c, side, lift, dt);
    if (e) events.push(e);
    settleGear(s, dt);
    assert.ok(s.y >= groundUnder(c, s.x) - 1e-9 && Math.abs(s.tilt) < MAX_TILT + 0.12, c.name + ": stays above ground and never flips");
  }
  return { s, events };
}

for (const c of CONTRACTS) {
  const s = spawn(c);
  const start = s.y;
  fly(s, c, 0, false, 1 / 30);
  assert.ok(s.y < start && s.vy < 0);
  const freefall = run(c, () => ({ side: 0, lift: false }), 1 / 30).s;
  assert.ok(freefall.result === "rough" || freefall.result === "hard" || freefall.result === "lost", c.name + ": doing nothing never delivers");

  const { s: f, events } = run(c, pilot);
  console.log(`${c.name}: pilot ${f.result} in ${f.t.toFixed(1)} s, fuel ${f.fuel.toFixed(0)} of ${c.fuel} (par ${c.par}), touchdown ${f.impact.toFixed(2)}, ${landingStars(f, c)} stars`);
  assert.equal(f.result, "landed", `${c.name} (${f.why})`);
  assert.equal(f.stop, c.pads.length);
  assert.deepEqual(events.filter((e) => e === "stop").length, c.pads.length - 1);
  assert.equal(landingStars(f, c), 3, c.name + ": three stars are within reach");
  assert.ok(landingPoints(f, c) > 100);
  // The fuel budget matters: the pilot uses a fair share of the tank.
  assert.ok(f.fuel / c.fuel < (c.difficulty === 1 ? 0.9 : 0.8), `${c.name}: fuel is not free (${(f.fuel / c.fuel).toFixed(2)})`);
  assert.deepEqual(run(c, pilot).s, f, "the same inputs give the same flight");
  // The same pilot at an iPad's slowest frame step still lands.
  assert.equal(run(c, pilot, 1 / 20).s.result, "landed", c.name + " at 20 fps");
}

const c = CONTRACTS[0];
const pad = c.pads[0];
const over = (extra: Partial<Flight>): Flight => ({ ...spawn(c), x: pad.x, y: 0.001, vx: 0, vy: -0.4, ...extra });

// Both landing speeds and the lean matter.
for (const [extra, why] of [[{ vx: SAFE_DRIFT + 0.3 }, "drift"], [{ vy: -SAFE_FALL * 1.6 }, "fast"], [{ tilt: SAFE_TILT + 0.05 }, "tilt"]] as const) {
  const s = over(extra);
  assert.equal(fly(s, c, 0, false, 0.01), "hard");
  assert.equal(s.why, why);
}
const overhang = over({ x: pad.x + pad.width / 2 - 0.67 });
fly(overhang, c, 0, false, 0.01);
assert.equal(overhang.result, "rough", "the outer landing foot must fit the pad");

// A firm landing bounces on the gear instead of failing, costs a star, and the spring settles.
const firm = over({ vy: -SAFE_FALL * 1.3 });
assert.equal(fly(firm, c, 0, false, 0.01), "bounce");
assert.ok(firm.vy > 0 && firm.bounces === 1 && firm.result === "flying" && firm.gearV > 0);
let deepest = 0;
for (let i = 0; i < 600 && firm.result === "flying"; i++) {
  fly(firm, c, 0, false, 1 / 60);
  settleGear(firm, 1 / 60);
  deepest = Math.max(deepest, firm.gear);
}
assert.equal(firm.result, "landed");
assert.equal(landingStars(firm, c), 2);
assert.ok(deepest > 0.03 && deepest <= 0.3);
for (let i = 0; i < 240; i++) settleGear(firm, 1 / 60);
assert.ok(Math.abs(firm.gear) < 0.002, "the gear comes to rest");

// Fragile cargo breaks at a speed that ordinary cargo shrugs off, and never bounces.
const glass = CONTRACTS.find((k) => k.fragile)!;
assert.ok(safeFall(glass) < SAFE_FALL && safeFall(c) === SAFE_FALL);
const crate = { ...spawn(glass), x: glass.pads[0].x, y: 0.001, vx: 0, vy: -1.4 };
assert.equal(fly(crate, glass, 0, false, 0.01), "hard");
assert.equal(fly(over({ vy: -1.4 }), c, 0, false, 0.01), "landed");

// Fuel: an empty tank gives no thrust, and a lighter tank climbs faster.
const empty = { ...spawn(c), fuel: 0 };
fly(empty, c, 1, true, 1 / 30);
assert.ok(empty.fuel === 0 && empty.vy < -0.32 && empty.vx === 0);
const full = { ...spawn(c), fuel: 100, vy: 0 },
  light = { ...spawn(c), fuel: 10, vy: 0 };
fly(full, c, 0, true, 0.1);
fly(light, c, 0, true, 0.1);
assert.ok(mass(light) < mass(full) && light.vy > full.vy && full.vy > 0);

// Tilt: the side jets lean the lander, the main engine then pushes sideways, and it levels itself when released.
const lean = spawn(c),
  jetsOnly = spawn(c);
for (let i = 0; i < 30; i++) {
  fly(lean, c, 1, true, 1 / 60);
  fly(jetsOnly, c, 1, false, 1 / 60);
}
assert.ok(lean.tilt > 0.25 && lean.tilt <= MAX_TILT + 0.05 && lean.vx > jetsOnly.vx && jetsOnly.vx > 0.4);
for (let i = 0; i < 45; i++) fly(lean, c, 0, false, 1 / 60);
assert.ok(Math.abs(lean.tilt) < 0.03);

// Wind pushes a drifting lander; gusts swell and fade but stay bounded.
const windy = CONTRACTS.find((k) => k.wind && k.pads.length === 1)!;
const blown = spawn(windy);
for (let i = 0; i < 120; i++) fly(blown, windy, 0, true, 1 / 60);
assert.ok(Math.abs(blown.vx) > 0.3 && Math.sign(blown.vx) === Math.sign(windy.wind!.push));
for (let t = 0; t < 40; t += 0.3) assert.ok(Math.abs(windAt(windy, t) - windy.wind!.push) <= windy.wind!.gust + 1e-9);
assert.equal(windAt(c, 3), 0);

// A sliding pad really moves, and landing speed is judged against it.
const rover = CONTRACTS.find((k) => k.pads[0].sway)!;
const slide = rover.pads[0];
assert.ok(Math.abs(padX(slide, 2) - padX(slide, 0)) > 1 && Math.abs(padSpeed(slide, 0)) > SAFE_DRIFT);
const riding = { ...spawn(rover), x: padX(slide, 0), y: 0.0001, vx: padSpeed(slide, 0), vy: -0.4 };
assert.equal(fly(riding, rover, 0, false, 0.001), "landed");
const standing = { ...spawn(rover), x: padX(slide, 0), y: 0.0001, vx: 0, vy: -0.4 };
assert.equal(fly(standing, rover, 0, false, 0.001), "hard");

// Canyon walls: drifting into the cliff is a crash, and clearance is measured to the rock below.
const needle = CONTRACTS.find((k) => k.canyon)!;
const cliff = { ...spawn(needle), x: needle.pads[0].x - needle.canyon!.gap / 2 - 2, y: needle.canyon!.depth - 0.5 };
assert.equal(fly(cliff, needle, 0, false, 0.01), "rough");
assert.ok(clearance(needle, { ...spawn(needle), x: cliff.x }) < spawn(needle).y - needle.canyon!.depth + 0.5);

// The multi-stop run: each stop refuels a little, waits for lift-off, and the wrong pad does not count.
const tour = CONTRACTS.find((k) => k.pads.length > 2)!;
const hop = { ...spawn(tour), x: tour.pads[0].x, y: 0.001, vx: 0, vy: -0.4, fuel: 50 };
assert.equal(fly(hop, tour, 0, false, 0.01), "stop");
assert.ok(hop.grounded && hop.stop === 1 && hop.fuel === 50 + tour.refuel! && hop.result === "flying");
assert.equal(fly(hop, tour, 0, false, 0.5), undefined);
assert.equal(hop.y, 0);
assert.equal(fly(hop, tour, 0, true, 1 / 60), "liftoff");
for (let i = 0; i < 30; i++) fly(hop, tour, 0, true, 1 / 60);
assert.ok(hop.y > 0.3 && !hop.grounded);
const early = { ...spawn(tour), x: tour.pads[2].x, y: 0.001, vx: 0, vy: -0.4 };
assert.equal(fly(early, tour, 0, false, 0.01), "wrong");
assert.equal(early.stop, 0);
const dry = { ...hop, grounded: true, on: 0, fuel: 0 };
assert.equal(fly(dry, tour, 0, true, 0.01), "lost");
assert.equal(dry.why, "dry");

// Leaving the flight zone ends the run.
const stray = { ...spawn(c), x: EDGE - 0.01, vx: 3 };
assert.equal(fly(stray, c, 0, false, 0.1), "lost");
console.log(`All ${CONTRACTS.length} deliveries are well formed and a simple pilot earns three stars on each. Fuel mass, tilt, gear bounce, wind, sliding pads, canyons, fragile cargo and multi-stop runs behave.`);
