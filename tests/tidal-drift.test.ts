import assert from "node:assert/strict";
import {
  BOUNDS,
  CONTRACTS,
  HULL,
  ROPE,
  fuseLeft,
  launchRescue,
  rescueMedal,
  rescueScore,
  rescueStars,
  steerTug,
  swell,
  tideAngle,
  waterFlow,
  type Circle,
  type Contract,
  type Rescue,
  type WaterPoint,
} from "../src/arena/tide/rules";

const gap = (a: WaterPoint, b: WaterPoint) => Math.hypot(a.x - b.x, a.z - b.z);

// Every contract is well formed: nothing overlaps and every raft and the harbour can be reached.
assert.ok(CONTRACTS.length >= 7);
assert.equal(new Set(CONTRACTS.map((c) => c.id)).size, CONTRACTS.length);
CONTRACTS.forEach((c, n) => {
  if (n) assert.ok(c.difficulty >= CONTRACTS[n - 1].difficulty, "difficulty never drops: " + c.name);
  const hazards: Circle[] = [...c.reefs, ...c.whirlpools];
  for (const p of [c.port, ...c.rafts]) {
    assert.ok(Math.abs(p.x) <= BOUNDS.x && Math.abs(p.z) <= BOUNDS.z, c.name + " in bounds");
    for (const h of hazards) assert.ok(gap(p, h) > h.r + HULL + 0.9, `${c.name}: (${p.x}, ${p.z}) is clear of hazards`);
  }
  for (const r of c.rafts) assert.ok(gap(r, c.port) > 3, c.name + " rafts start away from port");
  hazards.forEach((a, i) => hazards.slice(i + 1).forEach((b) => assert.ok(gap(a, b) > a.r + b.r + 2 * HULL + 0.5, `${c.name}: a channel runs between hazards`)));
  let fuse = 0;
  for (const r of c.rafts) if (r.fuse) assert.ok(r.fuse > fuse && (fuse = r.fuse) < c.seconds, c.name + " fuses rise");
});
assert.ok(CONTRACTS[0].difficulty === 1 && CONTRACTS.at(-1)!.difficulty === 5);
assert.ok(CONTRACTS.some((c) => c.sight) && CONTRACTS.some((c) => c.night) && CONTRACTS.some((c) => c.whirlpools.length));
assert.ok(CONTRACTS.some((c) => c.rafts.some((r) => r.fuse)) && CONTRACTS.some((c) => Math.abs(c.tideTurn) > 0.08));

// A simple helmsman: head for the target, swinging wide of the first hazard in the way.
function helm(s: Rescue, dest: WaterPoint): WaterPoint {
  const c = s.contract;
  const wide = s.cargo >= 0 ? 1.15 : 0.75;
  const hazards = [...c.reefs.map((r) => ({ ...r, r: r.r + HULL + wide })), ...c.whirlpools.map((w) => ({ ...w, r: w.r * 0.85 + (s.cargo >= 0 ? 0.5 : 0) }))];
  let aim = dest;
  for (let pass = 0; pass < 3; pass++) {
    const dx = aim.x - s.x,
      dz = aim.z - s.z,
      len = Math.hypot(dx, dz) || 1;
    const ux = dx / len,
      uz = dz / len;
    let first: Circle | null = null,
      firstAt = Infinity,
      firstSide = 0;
    for (const h of hazards) {
      const along = (h.x - s.x) * ux + (h.z - s.z) * uz;
      const side = (h.x - s.x) * -uz + (h.z - s.z) * ux;
      if (along < 0 || along > len || Math.abs(side) >= h.r || along >= firstAt) continue;
      first = h;
      firstAt = along;
      firstSide = side;
    }
    if (!first) break;
    const pick = (sign: number) => ({ x: first!.x + -uz * sign * (first!.r + 0.5), z: first!.z + ux * sign * (first!.r + 0.5) });
    const near = pick(firstSide > 0 ? -1 : 1);
    aim = Math.abs(near.x) > BOUNDS.x - 0.5 || Math.abs(near.z) > BOUNDS.z - 0.5 ? pick(firstSide > 0 ? 1 : -1) : near;
  }
  const d = Math.hypot(aim.x - s.x, aim.z - s.z) || 1;
  return { x: (aim.x - s.x) / d, z: (aim.z - s.z) / d };
}

function sail(c: Contract): Rescue {
  const s = launchRescue(c);
  for (let step = 0; step < 60 * 200 && !s.ended; step++) {
    let dest: WaterPoint = c.port;
    if (s.cargo < 0) {
      // Go for the raft that sinks first, else the nearest one.
      const open = c.rafts.map((_, i) => i).filter((i) => !s.saved.includes(i) && !s.lost.includes(i));
      open.sort((a, b) => fuseLeft(s, a) - fuseLeft(s, b) || gap(s, c.rafts[a]) - gap(s, c.rafts[b]));
      dest = c.rafts[open[0]];
    }
    const steer = helm(s, dest);
    steerTug(s, steer.x, steer.z, 1 / 60);
    if (s.cargo >= 0) assert.ok(gap(s, s.tow) <= ROPE + 1e-6, "the rope never stretches");
    for (const r of c.reefs) assert.ok(gap(s, r) >= r.r + HULL - 1e-6, "the tug never ends a step inside a reef");
  }
  return s;
}

for (const c of CONTRACTS) {
  const s = sail(c);
  console.log(`${c.name}: helmsman took ${s.elapsed.toFixed(1)} of ${c.seconds} s, saved ${s.saved.length}/${c.rafts.length}, ${s.strikes} strikes`);
  assert.equal(s.ended, true, c.name + " ends");
  assert.equal(s.saved.length, c.rafts.length, `${c.name}: every raft comes home (${s.saved.length}, lost ${s.lost.length}, ${s.left.toFixed(0)} s left)`);
  assert.equal(rescueMedal(s), "Gold", `${c.name}: gold is within reach (${s.left.toFixed(0)} of ${c.seconds} s left, ${s.strikes} strikes)`);
  assert.equal(rescueStars(s), 3);
  assert.ok(rescueScore(s) > 300 * s.saved.length);
  // Harder contracts leave a helmsman less slack.
  assert.ok(s.left / c.seconds < (c.difficulty === 1 ? 0.8 : 0.7), `${c.name}: the clock matters (${(s.left / c.seconds).toFixed(2)})`);
  // The same inputs always give the same run.
  assert.deepEqual(sail(c), s);
}

const bay = CONTRACTS[0];
// Reef bumps have a cooldown, and a timeout ends the run.
const hull = launchRescue(bay);
Object.assign(hull, { x: bay.reefs[1].x, z: bay.reefs[1].z });
assert.equal(steerTug(hull, 0, 0, 1 / 60), "bump");
assert.equal(hull.strikes, 1);
Object.assign(hull, { x: bay.reefs[1].x, z: bay.reefs[1].z });
steerTug(hull, 0, 0, 1 / 60);
assert.equal(hull.strikes, 1);
hull.left = 0.01;
assert.equal(steerTug(hull, 0, 0, 1 / 60), "timeout");
assert.equal(hull.ended, true);
assert.equal(rescueMedal(hull), "Time up");
assert.equal(rescueStars(hull), 0);

// With the engine off the tug drifts with the tide and settles at the water's own speed.
const adrift = launchRescue(CONTRACTS[1]);
Object.assign(adrift, { x: 4, z: -1 });
for (let i = 0; i < 240; i++) steerTug(adrift, 0, 0, 1 / 60);
const flow = waterFlow(adrift.contract, adrift.x, adrift.z, adrift.elapsed);
assert.ok(Math.hypot(adrift.vx - flow.x, adrift.vz - flow.z) < 0.25 && Math.hypot(adrift.vx, adrift.vz) > 0.3);

// Momentum: full ahead takes time to build, tops out, and the tug coasts on after the engine stops.
const run = launchRescue({ ...bay, current: 0, swell: 0, reefs: [], rafts: [{ x: 13, z: -7 }] });
Object.assign(run, { x: -12, z: 0, heading: Math.PI / 2 });
steerTug(run, 1, 0, 1 / 60);
assert.ok(run.vx > 0 && run.vx < 0.5);
for (let i = 0; i < 180; i++) steerTug(run, 1, 0, 1 / 60);
const top = run.vx;
assert.ok(top > 5.2 && top < 6.2, "top speed " + top);
for (let i = 0; i < 30; i++) steerTug(run, 0, 0, 1 / 60);
assert.ok(run.vx > 1.5 && run.vx < top);
// A hard turn skids: the keel bleeds off sideways speed faster than the engine builds new speed.
steerTug(run, 0, 1, 1 / 60);
assert.ok(run.spin < 0 && run.heading < Math.PI / 2);

// Towing: the raft swings behind on a rope and slows the tug down.
const tug = launchRescue({ ...bay, current: 0, swell: 0, reefs: [], port: { x: 13, z: 7 }, rafts: [{ x: -11, z: 0 }] });
Object.assign(tug, { x: -12, z: 0, heading: Math.PI / 2 });
assert.equal(steerTug(tug, 1, 0, 1 / 60), "pickup");
for (let i = 0; i < 180; i++) steerTug(tug, 1, 0, 1 / 60);
assert.ok(tug.vx < top - 0.8 && tug.vx > 3, "towing speed " + tug.vx);
assert.ok(tug.tow.x < tug.x - ROPE * 0.9, "the raft trails astern");
for (let i = 0; i < 40; i++) steerTug(tug, 0, 1, 1 / 60);
assert.ok(Math.abs(tug.tow.vx) > 0.5, "the raft keeps swinging after the tug turns");

// Whirlpools drag the water round and inward; the eye throws the tug out with a strike.
const gapStage = CONTRACTS.find((c) => c.id === "maelstrom")!;
const pool = gapStage.whirlpools[0];
const still = { ...gapStage, current: 0, swell: 0 };
const pull = waterFlow(still, pool.x + 1, pool.z, 0);
assert.ok(pull.x < -0.5 && Math.abs(pull.z) > 1);
assert.deepEqual(waterFlow(still, pool.x + pool.r + 0.1, pool.z, 0), { x: 0, z: 0 });
const eye = launchRescue(gapStage);
Object.assign(eye, { x: pool.x, z: pool.z });
assert.equal(steerTug(eye, 0, 0, 1 / 60), "whirl");
assert.ok(eye.strikes === 1 && gap(eye, pool) > 1);

// The tide swings round on the harder contracts, and the swell is gentle and bounded.
const spring = CONTRACTS.find((c) => c.id === "spring")!;
assert.ok(Math.cos(tideAngle(spring, 0)) > 0.9 && Math.cos(tideAngle(spring, 35)) < -0.9);
for (let i = 0; i < 50; i++) assert.ok(Math.abs(swell(spring, i * 0.5 - 12, i * 0.3 - 7, i * 0.7)) <= spring.swell * 0.085 + 1e-9);

// A raft with a fuse sinks if nobody reaches it; one already in tow is safe.
const fused = CONTRACTS.find((c) => c.id === "sinking")!;
const idle = launchRescue(fused);
const seen: string[] = [];
while (!idle.ended) {
  const e = steerTug(idle, 0, 0, 1 / 30);
  if (e && e !== "bump" && e !== "whirl") seen.push(e);
}
assert.deepEqual(seen, ["lost", "lost", "lost", "lost"]);
assert.ok(idle.left > 0 && idle.saved.length === 0 && rescueScore(idle) === 0);
const held = launchRescue({ ...fused, current: 0, swell: 0, reefs: [], whirlpools: [], rafts: [{ x: 3, z: 5.6, fuse: 2 }] });
for (let i = 0; i < 400 && held.cargo < 0 && !held.ended; i++) steerTug(held, 1, 0, 1 / 60);
assert.equal(held.cargo, 0);
for (let i = 0; i < 300; i++) steerTug(held, 0, -1, 1 / 60);
assert.deepEqual(held.lost, []);

console.log(`All ${CONTRACTS.length} contracts are well formed and a simple helmsman earns gold on each. Momentum, towing, whirlpools, fuses and timeouts behave.`);
