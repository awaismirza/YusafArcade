/** Turbo Karts track and driving. Run with: npm test */
import assert from "node:assert/strict";
import { angleDiff, mulberry32 } from "../src/arena/kit/math";
import { AI_LEVELS, DRIFT_MIN, aiDrive, aiTopScale, createRace, driveKart, Input, inPit, Kart, LAPS, newAi, placings, Race, RaceEvent, stepRace, trialStars } from "../src/arena/karts/physics";
import { along, buildTrack, cupOrder, CUP_POINTS, CUPS, indexAt, locate, moverSide, PIT, Track, TRACKS, updateLap } from "../src/arena/karts/track";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

check("progress increases along the centre line and wraps at the finish", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    let prev = -1;
    let wraps = 0;
    let hint = -1;
    for (let i = 0; i < t.n; i += 3) {
      const loc = locate(t, t.xs[i], t.zs[i], hint);
      hint = loc.i;
      if (prev >= 0 && loc.s < prev) wraps++;
      prev = loc.s;
    }
    assert.equal(wraps, 0, `${def.name}: progress went backwards`);
    assert.equal(updateLap(1, t.length - 1, 0.5, t.length), 2, "crossing the line adds a lap");
    assert.equal(updateLap(2, 0.5, t.length - 1, t.length), 1, "reversing over it takes one off");
  }
});

check("the track never crosses itself (no two far-apart parts closer than its width)", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    for (let i = 0; i < t.n; i += 2) {
      for (let j = 0; j < t.n; j += 2) {
        const along = Math.min(Math.abs(i - j), t.n - Math.abs(i - j));
        if (along < def.width * 3) continue;
        const d = Math.hypot(t.xs[i] - t.xs[j], t.zs[i] - t.zs[j]);
        assert.ok(d > def.width + 4, `${def.name}: parts ${i} and ${j} are only ${d.toFixed(1)} apart`);
      }
    }
  }
});

/** Runs a full race of 4 computers at one level. Returns each kart's finish time (null = did not finish). */
const aiRace = (t: Track, level: number, seed = 5): { r: Race; times: (number | null)[]; counts: Record<string, number> } => {
  const r = createRace(t, 4);
  r.started = true;
  const ai = r.karts.map((k) => newAi(k.id, level));
  const rng = mulberry32(seed);
  const dt = 1 / 30;
  const counts: Record<string, number> = {};
  for (let step = 0; step < 30 * 300 && r.karts.some((k) => k.finished === null); step++) {
    for (const k of r.karts) for (const e of driveKart(r, k.id, aiDrive(r, k.id, ai[k.id], dt, rng), dt, aiTopScale(r, k.id, [], level))) counts[e.type] = (counts[e.type] ?? 0) + 1;
    stepRace(r, dt);
  }
  return { r, times: r.karts.map((k) => k.finished), counts };
};

check("computer karts of every level finish 3 laps on every track, and better levels are quicker", () => {
  assert.equal(AI_LEVELS.length, 4);
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const wins: number[] = [];
    for (let level = 0; level < AI_LEVELS.length; level++) {
      const { r, times, counts } = aiRace(t, level);
      for (const k of r.karts) assert.notEqual(k.finished, null, `${def.name} ${AI_LEVELS[level]}: kart ${k.id} did not finish (lap ${k.lap})`);
      wins.push(Math.min(...(times as number[])));
      assert.equal(placings(r).length, 4);
      if (level === 3) console.log(`      ${def.name}: ${Math.round(t.length)} units, pro events ${JSON.stringify(counts)}`);
    }
    console.log(`      ${def.name}: winners ${wins.map((w) => w.toFixed(1)).join(" / ")} s`);
    assert.ok(wins[3] < wins[0] - 5, `${def.name}: Pro (${wins[3].toFixed(1)}) should beat Easy (${wins[0].toFixed(1)}) clearly`);
    assert.ok(wins[2] < wins[1], `${def.name}: Fast should beat Medium`);
    // A steady solo lap by a medium driver earns at least 1 star and never more than 3.
    const stars = trialStars(t, wins[1]);
    assert.ok(stars >= 1 && stars <= 3);
    assert.equal(trialStars(t, 1), 3);
    assert.equal(trialStars(t, 9999), 1);
    assert.ok(LAPS === 3);
  }
});

check("a race is deterministic: the same seed gives the same result", () => {
  const t = buildTrack(TRACKS[7]);
  assert.deepEqual(aiRace(t, 2, 9).times, aiRace(t, 2, 9).times);
});

check("hazards sit on the road, apart from each other, and ramps are on straights", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    assert.ok(def.difficulty >= 1 && def.difficulty <= 5 && def.icon.length > 0);
    const spots: [string, number][] = [
      ...def.boosts.map((f) => ["boost", f] as [string, number]),
      ...def.items.map((f) => ["items", f] as [string, number]),
      ...(def.jumps ?? []).map((f) => ["jump", f] as [string, number]),
      ...(def.movers ?? []).map((m) => ["mover", m.at] as [string, number]),
    ];
    for (const [name, f] of [...spots, ...(def.oil ?? []).map(([f]) => ["oil", f] as [string, number])]) assert.ok(f > 0.02 && f < 0.97, `${def.name}: ${name} at ${f} is on the start grid`);
    for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) {
      const d = Math.abs(along(t, spots[a][1] * t.length, spots[b][1]));
      assert.ok(d > 8, `${def.name}: ${spots[a][0]} and ${spots[b][0]} are only ${d.toFixed(1)} apart`);
    }
    for (const [f, lane] of def.oil ?? []) {
      assert.ok(Math.abs(lane) <= 0.3, `${def.name}: oil off the road`);
      for (const [name, g] of spots) assert.ok(Math.abs(along(t, f * t.length, g)) > 5, `${def.name}: oil on top of ${name}`);
      for (const j of def.jumps ?? []) assert.ok(along(t, f * t.length, j) < -3 || along(t, f * t.length, j) > 24, `${def.name}: oil in a landing zone`);
    }
    for (const m of def.movers ?? []) assert.ok(m.amp * def.width + 1.6 < def.width / 2 + 0.9, `${def.name}: a mover blocks the whole road`);
    for (const f of def.jumps ?? []) {
      // The flight (17 units, 25 with a boost) must stay close to the road.
      const a = indexAt(t, f * t.length - 2);
      const b = indexAt(t, f * t.length + 20);
      const bend = Math.abs(angleDiff(Math.atan2(t.dz[a], t.dx[a]), Math.atan2(t.dz[b], t.dx[b])));
      assert.ok(bend < 0.5, `${def.name}: ramp at ${f} is on a bend (${bend.toFixed(2)} rad)`);
      for (const [name, g] of spots) if (g !== f) assert.ok(along(t, g * t.length, f) < -3 || along(t, g * t.length, f) > 26, `${def.name}: ${name} in the flight path of ramp ${f}`);
    }
    for (const [from, to] of def.ice ?? []) assert.ok(from < to && to - from < 0.15, `${def.name}: ice stretch too long`);
  }
  assert.ok(new Set(TRACKS.map((d) => d.name)).size === TRACKS.length && TRACKS.length >= 8);
  const order = TRACKS.map((d) => d.difficulty);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "tracks are listed from gentle to expert");
});

/** A lone kart placed on the centre line at a lap fraction, already moving. */
const solo = (t: Track, f: number, speed: number): { r: Race; k: Kart } => {
  const r = createRace(t, 1);
  r.started = true;
  r.boxes = [];
  const k = r.karts[0];
  const i = indexAt(t, f * t.length);
  Object.assign(k, { x: t.xs[i], z: t.zs[i], i, s: t.s[i], side: 0, h: Math.atan2(t.dz[i], t.dx[i]), speed, lap: 1 });
  k.vd = k.h;
  return { r, k };
};
const run = (r: Race, inp: Input, seconds: number, each?: (e: RaceEvent[]) => void): string[] => {
  const seen: string[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const e = driveKart(r, 0, inp, 1 / 60);
    stepRace(r, 1 / 60);
    seen.push(...e.map((x) => x.type));
    each?.(e);
  }
  return seen;
};
const GO: Input = { steer: 0, gas: 1, useItem: false };

check("the kart slides: travel direction trails the heading, far more on ice", () => {
  const slipAfter = (ice: boolean): number => {
    const t = buildTrack({ ...TRACKS[0], ice: ice ? [[0, 1]] : undefined });
    const { r, k } = solo(t, 0.1, 20);
    run(r, { steer: 1, gas: 1, useItem: false }, 0.4);
    return Math.abs(k.slip);
  };
  const road = slipAfter(false);
  const ice = slipAfter(true);
  assert.ok(road > 0.05 && road < 0.35, `road slip ${road.toFixed(2)}`);
  assert.ok(ice > road * 2, `ice slip ${ice.toFixed(2)} should be far more than ${road.toFixed(2)}`);
});

check("holding a hard turn at speed charges a drift; straightening up releases a mini boost", () => {
  const t = buildTrack({ ...TRACKS[0], width: 60 }); // a car park: room to turn
  const { r, k } = solo(t, 0.1, 22);
  const turning = run(r, { steer: 1, gas: 1, useItem: false }, DRIFT_MIN + 0.1);
  assert.ok(k.drift >= DRIFT_MIN && !turning.includes("drift"), `charge ${k.drift}`);
  const after = run(r, GO, 0.05);
  assert.ok(after.includes("drift"), "drift boost fired");
  assert.ok(k.boost > 0.4 && k.drift === 0);
  const { r: r2, k: k2 } = solo(t, 0.1, 22);
  assert.ok(!run(r2, { steer: 1, gas: 1, useItem: false }, DRIFT_MIN - 0.2).concat(run(r2, GO, 0.1)).includes("drift"), "a short flick gives nothing");
  assert.equal(k2.boost, 0);
});

check("oil takes the grip away for a moment", () => {
  const def = TRACKS.find((d) => d.oil)!;
  const t = buildTrack(def);
  const [f, lane] = def.oil![0];
  const { r, k } = solo(t, f - 6 / t.length, 20);
  k.x += -t.dz[k.i] * lane * t.width;
  k.z += t.dx[k.i] * lane * t.width;
  const seen = run(r, GO, 0.6);
  assert.ok(seen.includes("slip") && k.slick > 0);
  const h = k.h;
  k.h += 0.8;
  driveKart(r, 0, GO, 1 / 60);
  assert.ok(Math.abs(angleDiff(k.vd, h)) < 0.05, "still sliding the old way");
});

check("a fast kart flies over the pit behind a ramp; a slow kart ploughs through it", () => {
  const def = TRACKS.find((d) => d.jumps)!;
  const t = buildTrack(def);
  const f = def.jumps![0];
  const fast = solo(t, f - 5 / t.length, 23);
  let top = 0;
  let pitOnGround = false;
  const seen = run(fast.r, GO, 1.4, () => {
    top = Math.max(top, fast.k.y);
    if (fast.k.air <= 0 && inPit(t, fast.k.s)) pitOnGround = true;
  });
  assert.ok(seen.includes("jump") && seen.includes("land"), `events ${seen}`);
  assert.ok(top > 1.2 && fast.k.y === 0);
  assert.ok(!pitOnGround, "landed past the pit");
  assert.ok(along(t, fast.k.s, f) > PIT.to && fast.k.speed > 20);
  const slow = solo(t, f - 5 / t.length, 10);
  const seen2 = run(slow.r, { steer: 0, gas: 0.45, useItem: false }, 1.6);
  assert.ok(!seen2.includes("jump"));
  assert.ok(inPit(t, slow.k.s) && slow.k.speed < 10, `slow kart at ${slow.k.speed.toFixed(1)}`);
});

check("a sliding obstacle stops a kart that drives into it, once", () => {
  const def = TRACKS.find((d) => d.movers)!;
  const t = buildTrack(def);
  const m = def.movers![0];
  const { r, k } = solo(t, m.at - 3 / t.length, 20);
  r.time = 0; // mover is at the centre (phase 0) and so is the kart
  assert.ok(Math.abs(moverSide(t, m, 0)) < 0.01);
  const seen = run(r, GO, 0.4);
  assert.equal(seen.filter((e) => e === "crash").length, 1);
  assert.ok(k.speed < 12 && k.crash > 0);
  const miss = solo(t, m.at - 3 / t.length, 20);
  miss.r.time = m.period / 4; // mover is far to one side
  const far = -Math.sign(moverSide(t, m, m.period / 4)) * t.width * 0.35;
  miss.k.x += -t.dz[miss.k.i] * far;
  miss.k.z += t.dx[miss.k.i] * far;
  assert.ok(!run(miss.r, GO, 0.3).includes("crash"), "passing on the open side is safe");
});

check("a banana spins the kart once round and leaves it pointing the same way", () => {
  const t = buildTrack(TRACKS[0]);
  const { r, k } = solo(t, 0.1, 20);
  const h = k.h;
  r.bananas.push({ x: k.x + Math.cos(k.h) * 2, z: k.z + Math.sin(k.h) * 2, owner: 9, age: 5 });
  const seen = run(r, GO, 1.3);
  assert.ok(seen.includes("spin"));
  assert.ok(Math.abs(angleDiff(h, k.h)) < 0.2, `heading moved by ${angleDiff(h, k.h).toFixed(2)}`);
});

check("cup points: 4 races, most points wins, ties go to the lower kart", () => {
  for (const c of CUPS) {
    assert.equal(c.tracks.length, 4);
    for (const i of c.tracks) assert.ok(TRACKS[i]);
  }
  assert.equal(new Set(CUPS.flatMap((c) => c.tracks)).size, TRACKS.length, "every track is in exactly one cup");
  assert.ok(CUP_POINTS.every((p, i) => i === 0 || p < CUP_POINTS[i - 1]));
  assert.deepEqual(cupOrder([14, 40, 14, 9]), [1, 0, 2, 3]);
});

check("leaving the road lowers the top speed", () => {
  const t = buildTrack(TRACKS[0]);
  const run = (offset: number): number => {
    const r = createRace(t, 1);
    r.started = true;
    const k = r.karts[0];
    k.x += -t.dz[k.i] * offset;
    k.z += t.dx[k.i] * offset;
    for (let i = 0; i < 40; i++) {
      driveKart(r, 0, { steer: 0, gas: 1, useItem: false }, 1 / 30);
      // keep it parallel to the road at the same offset
      const j = k.i;
      k.h = Math.atan2(t.dz[j], t.dx[j]);
      k.x = t.xs[j] + -t.dz[j] * offset;
      k.z = t.zs[j] + t.dx[j] * offset;
    }
    return k.speed;
  };
  assert.ok(run(t.width / 2 + 2) < run(0) * 0.6);
});

console.log(`${passed} kart checks passed.`);
