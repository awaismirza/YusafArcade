/** Orbit Slingshot: integrator accuracy and a solvability proof for every level. Run with: npm test -- orbit-sling */
import assert from "node:assert/strict";
import { LEVELS, WORLDS } from "../src/arena/orbit/levels";
import {
  DT, MIN_POW, PROBE_R, bodyPositions, burn, cloneSim, createSim, energy, launch, simulate, starsFor, step, type Level, type Plan, type Sim,
} from "../src/arena/orbit/physics";

let passed = 0;
const failed: string[] = [];
const check = (name: string, fn: () => void): void => {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (e) {
    failed.push(name);
    console.log(`FAIL  ${name}\n      ${(e as Error).message}`);
  }
};

/** An empty test level: one fixed body at the origin, nothing to hit, a goal far away. */
function lab(mu: number, extra: Partial<Level> = {}): Level {
  return {
    name: "lab", tip: "", field: { w: 400, h: 400 }, probe: { x: 10, y: 0 }, vmax: 1, launches: 0, burns: 0, dv: 1, preview: 1, maxT: 1e9,
    bodies: [{ kind: "planet", x: 0, y: 0, r: 1, mu, color: 0 }], belts: [], gates: [], stars: [], goal: { type: "reach", x: 1000, y: 1000, r: 1 },
    par: { launches: 1, fuel: 0 }, tol: { deg: 1, pow: 0.01, t: 0 }, ...extra,
  };
}

check("circular orbit stays circular and energy is conserved over 10 periods", () => {
  const mu = 100, R = 10, v = Math.sqrt(mu / R);
  const L = lab(mu, { vmax: v });
  const s = createSim(L);
  launch(s, 90, 1);
  const e0 = energy(s);
  const period = (2 * Math.PI * R) / v;
  let rMin = R, rMax = R, eDrift = 0;
  while (s.t < period * 10) {
    step(s);
    const r = Math.hypot(s.x, s.y);
    rMin = Math.min(rMin, r);
    rMax = Math.max(rMax, r);
    eDrift = Math.max(eDrift, Math.abs(energy(s) - e0) / Math.abs(e0));
  }
  assert.equal(s.status, "flying");
  assert.ok(rMax / R - 1 < 0.002 && 1 - rMin / R < 0.002, `radius drifted to ${rMin.toFixed(4)}..${rMax.toFixed(4)}`);
  assert.ok(eDrift < 0.001, `energy drift ${eDrift}`);
  // After whole periods the probe is back where it started (phase error stays small).
  assert.ok(Math.hypot(s.x - R, s.y) < 0.5, `phase error ${Math.hypot(s.x - R, s.y)}`);
});

check("eccentric orbit keeps its energy (velocity Verlet is symplectic)", () => {
  const L = lab(80, { vmax: 2.2 });
  const s = createSim(L);
  launch(s, 90, 1);
  const e0 = energy(s);
  let worst = 0;
  for (let i = 0; i < 120 * 200; i++) {
    step(s);
    worst = Math.max(worst, Math.abs(energy(s) - e0) / Math.abs(e0));
  }
  assert.equal(s.status, "flying");
  assert.ok(worst < 0.01, `energy drift ${worst}`);
});

check("the same launch always gives the same flight", () => {
  for (const L of [LEVELS[4], LEVELS[10], LEVELS[21]]) {
    const plan: Plan = { angle: 17.3, power: 0.71, burns: L.burns ? [{ t: 1.5, dir: -1 }] : [] };
    const a = simulate(L, plan), b = simulate(L, plan);
    assert.deepEqual([a.x, a.y, a.t, a.status], [b.x, b.y, b.t, b.status]);
  }
});

check("burns, repulsors, black holes and atmospheres behave", () => {
  const L = lab(0, { vmax: 4, burns: 2, dv: 1.5 });
  const s = createSim(L);
  launch(s, 0, 1);
  assert.ok(burn(s, 1));
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 5.5) < 1e-9);
  assert.ok(burn(s, -1));
  assert.ok(!burn(s, 1), "no fuel left");
  // A repulsor pushes the probe away.
  const W = lab(-50, { probe: { x: 5, y: 0 }, vmax: 0.0001 });
  W.bodies[0].kind = "white";
  const w = createSim(W);
  launch(w, 0, 1);
  for (let i = 0; i < 240; i++) step(w);
  assert.ok(w.x > 5.5);
  // A probe falling straight into a black hole is swallowed at the horizon.
  const H = lab(200, { probe: { x: 6, y: 0 }, vmax: 0.0001 });
  H.bodies[0] = { kind: "hole", x: 0, y: 0, r: 0.5, mu: 200, color: 0 };
  const h = simulate(H, { angle: 0, power: MIN_POW, burns: [] });
  assert.equal(h.status, "crash");
  assert.equal(h.hit, "hole");
  // Atmosphere drag slows a fast probe.
  const A = lab(50, { probe: { x: 0, y: -2.6 }, vmax: 12 });
  A.bodies[0].atmo = 3;
  A.bodies[0].drag = 2;
  const a = createSim(A);
  launch(a, 0, 1);
  for (let i = 0; i < 12; i++) step(a);
  assert.ok(a.inAtmo && Math.hypot(a.vx, a.vy) < 12);
});

check("moons follow their rails", () => {
  const L = LEVELS.find((l) => l.bodies.some((b) => b.rail && b.rail.around !== undefined))!;
  const i = L.bodies.findIndex((b) => b.rail && b.rail.around !== undefined);
  const rail = L.bodies[i].rail!;
  const pos = new Float64Array(L.bodies.length * 2);
  for (const t of [0, 1.3, rail.period / 2, rail.period]) {
    bodyPositions(L, t, pos);
    const d = Math.hypot(pos[i * 2] - pos[rail.around! * 2], pos[i * 2 + 1] - pos[rail.around! * 2 + 1]);
    assert.ok(Math.abs(d - rail.r) < 1e-9);
  }
});

check(`campaign has ${LEVELS.length} well-formed levels in ${WORLDS.length} worlds`, () => {
  assert.ok(LEVELS.length >= 20);
  LEVELS.forEach((L, li) => {
    const tag = `L${li + 1} ${L.name}`;
    assert.ok(L.name && L.tip, tag);
    assert.ok(L.bodies.length > 0 && L.stars.length > 0, `${tag}: needs bodies and a data star`);
    L.bodies.forEach((b, i) => {
      assert.ok(b.r > 0 && Number.isFinite(b.mu), tag);
      if (b.rail?.around !== undefined) assert.ok(b.rail.around < i, `${tag}: rails ride earlier bodies`);
      if (b.kind === "white") assert.ok(b.mu < 0, `${tag}: repulsors push`);
      else assert.ok(b.mu > 0, `${tag}: bodies pull`);
    });
    if (L.goal.type === "orbit") assert.ok(L.goal.body < L.bodies.length && L.goal.rIn > L.bodies[L.goal.body].r && L.goal.rOut > L.goal.rIn, tag);
    const inField = (p: { x: number; y: number }): boolean => Math.abs(p.x) <= L.field.w / 2 && Math.abs(p.y) <= L.field.h / 2;
    assert.ok(inField(L.probe), tag);
    L.stars.forEach((p) => assert.ok(inField(p), `${tag}: star in field`));
    L.gates.forEach((p) => assert.ok(inField(p), `${tag}: gate in field`));
    const s = createSim(L);
    L.bodies.forEach((b, i) => assert.ok(Math.hypot(L.probe.x - s.pos[i * 2], L.probe.y - s.pos[i * 2 + 1]) > b.r + PROBE_R + 0.5, `${tag}: probe starts clear`));
    assert.ok(L.tol.deg >= 0.4 && L.tol.pow >= 0.012, `${tag}: aim tolerance must stay touch-friendly`);
    if (L.burns > 0) assert.ok(L.hint && L.tol.t >= 0.1, `${tag}: burn levels need a hint and a timing tolerance`);
    assert.ok(L.par.launches >= 1 && L.par.fuel <= L.burns, tag);
  });
  // Tolerance shrinks across the campaign: the first level is the most forgiving, the last world the strictest.
  const avg = (w: number): number => WORLDS[w].levels.reduce((a, l) => a + l.tol.deg, 0) / WORLDS[w].levels.length;
  assert.ok(LEVELS[0].tol.deg >= 2.5, "level 1 is a gentle tutorial");
  for (let w = 1; w < WORLDS.length; w++) assert.ok(avg(w) <= avg(w - 1) + 1e-9, `world ${w + 1} is no more forgiving than world ${w}`);
});

/** True when every launch/burn within the level's tolerance of the plan also wins. */
function robust(L: Level, plan: Plan): boolean {
  const { deg, pow, t } = L.tol;
  const dts = plan.burns.length ? [-t, 0, t] : [0];
  for (const da of [-deg, 0, deg]) for (const dp of [-pow, 0, pow]) for (const dt of dts) {
    if (!da && !dp && !dt) continue;
    const power = plan.power + dp;
    if (power > 1 || power < MIN_POW) return false;
    const burns = plan.burns.map((b, k) => ({ t: k === plan.burns.length - 1 ? b.t + dt : b.t, dir: b.dir }));
    if (simulate(L, { angle: plan.angle + da, power, burns }).status !== "won") return false;
  }
  return true;
}

/** Searches the whole aim space (1 degree, 0.02 power) for a launch that wins with a tolerance window. */
function solveLaunch(L: Level): { plan: Plan | null; allStars: boolean } {
  let plan: Plan | null = null, allStars = false;
  for (let a = 0; a < 360 && !(plan && allStars); a += 1) {
    for (let p = MIN_POW; p <= 1.0001 && !(plan && allStars); p += 0.02) {
      const s = simulate(L, { angle: a, power: p, burns: [] });
      if (s.status !== "won") continue;
      if (s.got.every(Boolean)) allStars = true;
      if (!plan && robust(L, { angle: a, power: p, burns: [] })) plan = { angle: a, power: p, burns: [] };
    }
  }
  return { plan, allStars };
}

/**
 * Burn levels: launches near the stored hint, and for each one every burn time along the flight (every 0.05 s,
 * both directions). Earlier burns of the hint are kept; the search is over the last one.
 */
function solveWithBurns(L: Level): { plan: Plan | null; allStars: boolean } {
  const hint = L.hint!;
  const fixed = hint.burns.slice(0, -1);
  const dir0 = hint.burns[hint.burns.length - 1].dir;
  let allStars = false;
  for (const da of [0, -0.5, 0.5, -1, 1]) for (const dp of [0, -0.01, 0.01, -0.02, 0.02]) {
    const angle = hint.angle + da, power = hint.power + dp;
    const base: Sim = createSim(L);
    launch(base, angle, power);
    let k = 0;
    const fixedN = fixed.map((b) => ({ n: Math.round(b.t / DT), dir: b.dir }));
    while (base.status === "flying") {
      while (k < fixedN.length && fixedN[k].n <= base.n) burn(base, fixedN[k++].dir);
      if (base.n % 6 === 0 && k === fixedN.length) {
        for (const dir of [dir0, -dir0 as 1 | -1]) {
          const s = cloneSim(base);
          burn(s, dir);
          while (s.status === "flying") step(s);
          if (s.status !== "won") continue;
          const plan: Plan = { angle, power, burns: [...fixed, { t: base.n * DT, dir }] };
          if (s.got.every(Boolean)) allStars = true;
          if (robust(L, plan)) return { plan, allStars: allStars || simulate(L, plan).got.every(Boolean) };
        }
      }
      step(base);
    }
  }
  return { plan: null, allStars };
}

LEVELS.forEach((L, li) => {
  check(`L${li + 1} ${L.name}: solvable with ±${L.tol.deg}° / ±${L.tol.pow} power${L.burns ? ` / ±${L.tol.t}s burn` : ""} to spare`, () => {
    const { plan, allStars } = L.burns > 0 ? solveWithBurns(L) : solveLaunch(L);
    assert.ok(plan, `L${li + 1}: no robust winning launch found`);
    const s = simulate(L, plan!);
    assert.equal(s.status, "won");
    assert.ok(starsFor(L, s, 1) >= 2, "a first-try win within par earns at least two stars");
    assert.ok(allStars, `L${li + 1}: some winning flight must collect every data star`);
    if (L.hint) assert.equal(simulate(L, L.hint).status, "won", "stored hint wins");
  });
});

console.log(`\n${passed} orbit-sling checks passed`);
if (failed.length) {
  console.log(`${failed.length} failed`);
  process.exit(1);
}
