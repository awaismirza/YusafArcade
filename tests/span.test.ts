/** Span Works: truss physics and campaign. Run with: npm test -- span */
import assert from "node:assert/strict";
import { LEVELS, WORLDS } from "../src/arena/span/levels";
import {
  Beam, checkBeam, createSim, designCost, freeJoints, isAnchor, Level, Mat, MATS, P, rocks, segHitsRect, simulate, starsFor, step, stress,
} from "../src/arena/span/sim";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

const p = (x: number, y: number): P => ({ x, y });
/** A chain of beams through the given points: B("road", x0, y0, x1, y1, ...). */
const B = (m: Mat, ...n: number[]): Beam[] => {
  const r: Beam[] = [];
  for (let i = 0; i + 3 < n.length; i += 2) r.push({ a: p(n[i], n[i + 1]), b: p(n[i + 2], n[i + 3]), m });
  return r;
};
// Reference solutions, one per level in campaign order, never shown to the player. Each beam is "material x1 y1 x2 y2"
// (r road, w wood, s steel, c cable). They were found by searching truss shapes, then frozen here.
const SOLUTION_TEXT = [
// 1 First Planks: 56
  "w 0 -2 2 0, w 2 0 4 -2",
  // 2 Triangle Trick: 156
  "r 0 0 2 0, r 2 0 4 0, w 0 0 1 1, w 1 1 2 0, w 2 0 3 1, w 3 1 4 0, w 1 1 3 1",
  // 3 Creek Crossing: 272
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, w 0 0 1 -1, w 1 -1 2 0, w 2 0 3 -1, w 3 -1 4 0, w 1 -1 3 -1, w 4 0 5 -1, w 5 -1 6 0, w 3 -1 5 -1, w 0 -2 1 -1, w 6 -2 5 -1",
  // 4 Penny Bridge: 244
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, w 0 0 1 1, w 1 1 2 0, w 2 0 3 1, w 3 1 4 0, w 1 1 3 1, w 4 0 5 1, w 5 1 6 0, w 3 1 5 1",
  // 5 Steel Arrives: 480
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, w 0 0 1 2, w 1 2 2 0, w 2 0 3 2, w 3 2 4 0, s 1 2 3 2, w 4 0 5 2, w 5 2 6 0, s 3 2 5 2, w 6 0 7 2, w 7 2 8 0, s 5 2 7 2",
  // 6 Middle Pier: 498
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, w 0 0 1 1, w 1 1 2 0, w 2 0 3 1, w 3 1 4 0, w 1 1 3 1, w 4 0 5 1, w 5 1 6 0, w 3 1 5 1, w 6 0 7 1, w 7 1 8 0, w 8 0 9 1, w 9 1 10 0, w 7 1 9 1, w 10 0 11 1, w 11 1 12 0, w 9 1 11 1, w 6 -1 6 0",
  // 7 Uneven Banks: 360
  "r 0 2 2 2, r 2 2 4 2, r 4 2 6 1, r 6 1 8 0, w 0 2 1 3, w 1 3 2 2, w 2 2 3 3, w 3 3 4 2, w 1 3 3 3, w 4 2 5 3, w 5 3 6 1, w 3 3 5 3, w 6 1 7 2, w 7 2 8 0, w 5 3 7 2",
  // 8 Twin Piers: 752
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, r 14 0 16 0, r 16 0 18 0, w 0 0 1 1, w 1 1 2 0, w 2 0 3 1, w 3 1 4 0, w 1 1 3 1, w 4 0 5 1, w 5 1 6 0, w 3 1 5 1, w 6 0 7 1, w 7 1 8 0, w 8 0 9 1, w 9 1 10 0, w 7 1 9 1, w 10 0 11 1, w 11 1 12 0, w 9 1 11 1, w 12 0 13 1, w 13 1 14 0, w 14 0 15 1, w 15 1 16 0, w 13 1 15 1, w 16 0 17 1, w 17 1 18 0, w 15 1 17 1, w 6 -1 6 0, w 12 -1 12 0",
  // 9 Delivery Van: 396
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, w 0 0 1 -2, w 1 -2 2 0, w 2 0 3 -2, w 3 -2 4 0, w 1 -2 3 -2, w 4 0 5 -2, w 5 -2 6 0, w 3 -2 5 -2, w 6 0 7 -2, w 7 -2 8 0, w 5 -2 7 -2",
  // 10 Convoy: 480
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, w 0 0 1 2, w 1 2 2 0, w 2 0 3 2, w 3 2 4 0, s 1 2 3 2, w 4 0 5 2, w 5 2 6 0, s 3 2 5 2, w 6 0 7 2, w 7 2 8 0, s 5 2 7 2",
  // 11 Big Rig: 932
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, s 0 0 1 2, s 1 2 2 0, s 2 0 3 2, s 3 2 4 0, s 1 2 3 2, s 4 0 5 2, s 5 2 6 0, s 3 2 5 2, s 6 0 7 2, s 7 2 8 0, s 5 2 7 2, s 8 0 9 2, s 9 2 10 0, s 7 2 9 2",
  // 12 Rush Hour: 888
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, s 0 0 1 -1, s 1 -1 2 0, s 2 0 3 -1, s 3 -1 4 0, s 1 -1 3 -1, s 4 0 5 -1, s 5 -1 6 0, s 3 -1 5 -1, s 6 0 7 -1, s 7 -1 8 0, s 8 0 9 -1, s 9 -1 10 0, s 7 -1 9 -1, s 10 0 11 -1, s 11 -1 12 0, s 9 -1 11 -1, s 6 -2 6 0",
  // 13 Mast Clearance: 476
  "r 0 0 2 1, r 2 1 4 2, r 4 2 6 2, r 6 2 8 1, r 8 1 10 0, w 0 0 1 2, w 1 2 2 1, w 2 1 3 3, w 3 3 4 2, w 1 2 3 3, w 4 2 5 3, w 5 3 6 2, w 3 3 5 3, w 6 2 7 3, w 7 3 8 1, w 5 3 7 3, w 8 1 9 2, w 9 2 10 0, w 7 3 9 2",
  // 14 Cable Stay: 768
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, c -1 6 2 0, c -1 6 4 0, c 13 6 10 0, c 13 6 8 0, w 0 0 1 1, w 1 1 2 0, w 2 0 3 1, w 3 1 4 0, w 1 1 3 1, w 4 0 5 1, w 5 1 6 0, w 3 1 5 1, w 6 0 7 1, w 7 1 8 0, w 5 1 7 1, w 8 0 9 1, w 9 1 10 0, w 7 1 9 1, w 10 0 11 1, w 11 1 12 0, w 9 1 11 1",
  // 15 Ferry Lane: 1152
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, s 0 0 1 1, s 1 1 2 0, s 2 0 3 1, s 3 1 4 0, s 1 1 3 1, s 4 0 5 1, s 5 1 6 0, s 3 1 5 1, s 6 0 7 1, s 7 1 8 0, s 5 1 7 1, s 8 0 9 1, s 9 1 10 0, s 7 1 9 1, s 10 0 11 1, s 11 1 12 0, s 9 1 11 1, s 12 0 13 1, s 13 1 14 0, s 11 1 13 1, s 4 -1 2 0, s 4 -1 6 0",
  // 16 Harbour Mouth: 1460
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, r 14 0 16 0, c -1 6 2 0, c -1 6 4 0, c 17 6 14 0, c 17 6 12 0, s 0 0 1 1, s 1 1 2 0, s 2 0 3 1, s 3 1 4 0, s 1 1 3 1, s 4 0 5 1, s 5 1 6 0, s 3 1 5 1, s 6 0 7 1, s 7 1 8 0, s 5 1 7 1, s 8 0 9 1, s 9 1 10 0, s 7 1 9 1, s 10 0 11 1, s 11 1 12 0, s 9 1 11 1, s 12 0 13 1, s 13 1 14 0, s 11 1 13 1, s 14 0 15 1, s 15 1 16 0, s 13 1 15 1",
  // 17 Breezy: 480
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, w 0 0 1 2, w 1 2 2 0, w 2 0 3 2, w 3 2 4 0, s 1 2 3 2, w 4 0 5 2, w 5 2 6 0, s 3 2 5 2, w 6 0 7 2, w 7 2 8 0, s 5 2 7 2",
  // 18 Suspension: 993
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, r 14 0 16 0, c -1 6 2 3, c 2 3 4 2, c 4 2 6 1, c 6 1 8 1, c 8 1 10 1, c 10 1 12 2, c 12 2 14 3, c 14 3 17 6, c 2 3 2 0, c 4 2 4 0, c 6 1 6 0, c 8 1 8 0, c 10 1 10 0, c 12 2 12 0, c 14 3 14 0, w 0 0 1 -1, w 1 -1 2 0, w 2 0 3 -1, w 3 -1 4 0, w 1 -1 3 -1, w 4 0 5 -1, w 5 -1 6 0, w 3 -1 5 -1, w 6 0 7 -1, w 7 -1 8 0, w 5 -1 7 -1, w 8 0 9 -1, w 9 -1 10 0, w 7 -1 9 -1, w 10 0 11 -1, w 11 -1 12 0, w 9 -1 11 -1, w 12 0 13 -1, w 13 -1 14 0, w 11 -1 13 -1, w 14 0 15 -1, w 15 -1 16 0, w 13 -1 15 -1",
  // 19 Gale Haul: 876
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, w 0 0 1 2, w 1 2 2 0, w 2 0 3 2, w 3 2 4 0, w 1 2 3 2, w 4 0 5 2, w 5 2 6 0, w 3 2 5 2, w 6 0 7 2, w 7 2 8 0, w 8 0 9 2, w 9 2 10 0, w 7 2 9 2, w 10 0 11 2, w 11 2 12 0, w 9 2 11 2, s 6 -3 5 -1, s 6 -3 7 -1, s 5 -1 7 -1, s 5 -1 4 0, s 7 -1 8 0, s 5 -1 6 0, s 7 -1 6 0",
  // 20 Long Drop: 1533
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, r 14 0 16 0, r 16 0 18 0, r 18 0 20 0, c -1 7 2 4, c 2 4 4 3, c 4 3 6 2, c 6 2 8 1, c 8 1 10 1, c 10 1 12 1, c 12 1 14 2, c 14 2 16 3, c 16 3 18 4, c 18 4 21 7, c 2 4 2 0, c 4 3 4 0, c 6 2 6 0, c 8 1 8 0, c 10 1 10 0, c 12 1 12 0, c 14 2 14 0, c 16 3 16 0, c 18 4 18 0, w 0 0 1 -1, w 1 -1 2 0, w 2 0 3 -1, w 3 -1 4 0, s 1 -1 3 -1, w 4 0 5 -1, w 5 -1 6 0, s 3 -1 5 -1, w 6 0 7 -1, w 7 -1 8 0, s 5 -1 7 -1, w 8 0 9 -1, w 9 -1 10 0, s 7 -1 9 -1, w 10 0 11 -1, w 11 -1 12 0, s 9 -1 11 -1, w 12 0 13 -1, w 13 -1 14 0, s 11 -1 13 -1, w 14 0 15 -1, w 15 -1 16 0, s 13 -1 15 -1, w 16 0 17 -1, w 17 -1 18 0, s 15 -1 17 -1, w 18 0 19 -1, w 19 -1 20 0, s 17 -1 19 -1",
  // 21 Four Pivots: 672
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, s 0 -2 2 0, s 0 -2 4 -2, s 4 -2 8 -2, s 4 -2 2 0, s 4 -2 4 0, s 4 -2 6 0, s 8 -2 6 0",
  // 22 Bascule: 494
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, s 3 -1 2 0, s 3 -1 4 0, s 9 -1 8 0, s 9 -1 10 0, s 4 0 6 1, s 6 1 8 0, w 6 1 6 0",
  // 23 Lonely Anchors: 908
  "r 0 1 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 -1, s 0 1 1 -1, s 1 -1 2 0, s 2 0 3 -2, s 3 -2 4 0, s 1 -1 3 -2, s 4 0 5 -2, s 5 -2 6 0, s 3 -2 5 -2, s 6 0 7 -2, s 7 -2 8 0, s 5 -2 7 -2, s 8 0 9 -2, s 9 -2 10 -1, s 7 -2 9 -2",
  // 24 Grand Finale: 1568
  "r 0 0 2 0, r 2 0 4 0, r 4 0 6 0, r 6 0 8 0, r 8 0 10 0, r 10 0 12 0, r 12 0 14 0, r 14 0 16 0, s 0 0 1 1, s 1 1 2 0, s 2 0 3 1, s 3 1 4 0, s 1 1 3 1, s 4 0 5 1, s 5 1 6 0, s 3 1 5 1, s 6 0 7 1, s 7 1 8 0, s 5 1 7 1, s 8 0 9 1, s 9 1 10 0, s 7 1 9 1, s 10 0 11 1, s 11 1 12 0, s 9 1 11 1, s 12 0 13 1, s 13 1 14 0, s 11 1 13 1, s 14 0 15 1, s 15 1 16 0, s 13 1 15 1, s 4 -2 2 0, s 4 -2 4 0, s 4 -2 6 0, s 12 -2 10 0, s 12 -2 12 0, s 12 -2 14 0",
];
const MAT_CODE: Record<string, Mat> = { r: "road", w: "wood", s: "steel", c: "cable" };
const SOLUTIONS: Beam[][] = SOLUTION_TEXT.map((txt) =>
  txt.split(", ").map((part) => {
    const [m, ...n] = part.split(" ");
    return { a: p(+n[0], +n[1]), b: p(+n[2], +n[3]), m: MAT_CODE[m] };
  }),
);

const report = process.argv.includes("--report");
if (report) {
  LEVELS.forEach((l, i) => {
    const s = simulate(l, SOLUTIONS[i]);
    const err = SOLUTIONS[i].map((b) => checkBeam(l, [], b)).find((e) => e);
    console.log(`${String(i + 1).padStart(2)} ${l.name.padEnd(16)} ${s.status.padEnd(5)} ${s.reason.padEnd(6)} t=${s.t.toFixed(1).padStart(5)} cost=${designCost(SOLUTIONS[i])}/${l.target}/${l.budget} breaks=${s.breaks.length} max=${s.maxStress.toFixed(2)} joints=${freeJoints(l, SOLUTIONS[i])}/${l.maxJoints} ${err ?? ""} ${s.breaks.slice(0, 3).map((k) => { const m = s.members[k]; const a = SOLUTIONS[i].concat(l.pre); return m.m + "@" + (m.pre ? "pre" : JSON.stringify([a[k - l.pre.length]?.a, a[k - l.pre.length]?.b])) + "@" + s.firstBreakT.toFixed(1); }).join(" ")}`);
  });
  process.exit(0);
}

check("24 levels in six worlds, difficulty rising", () => {
  assert.equal(LEVELS.length, 24);
  assert.equal(WORLDS.length, 6);
  assert.equal(new Set(LEVELS.map((l) => l.name)).size, LEVELS.length, "names are unique");
  for (let i = 1; i < LEVELS.length; i++) assert.ok(LEVELS[i].world >= LEVELS[i - 1].world, "worlds in order");
  const avgBudget = WORLDS.map((_, w) => LEVELS.filter((l) => l.world === w).reduce((s, l) => s + l.budget, 0) / 4);
  assert.ok(avgBudget[5] > avgBudget[0] * 3 && avgBudget[3] > avgBudget[1], "bridges grow with the campaign");
  assert.ok(LEVELS.slice(12).every((l) => l.clear.length || l.wind || l.maxJoints || l.piers.length), "late levels add a twist");
  assert.ok(LEVELS[0].pre.length > 0, "level 1 starts nearly built");
});

check("every level is well formed", () => {
  for (const l of LEVELS) {
    assert.ok(l.hint.length > 10 && l.hint.length < 140, `${l.name} hint is one line`);
    assert.ok(l.target > 0 && l.target < l.budget, `${l.name} target is below the budget`);
    assert.ok(l.right.x > l.left.x + 2, `${l.name} has a gap`);
    assert.ok(l.floor < Math.min(l.left.y, l.right.y) - 2, `${l.name} water is below the banks`);
    assert.ok(l.mats.includes("road"), `${l.name} offers road`);
    assert.ok(l.vehicles.length > 0, `${l.name} has traffic`);
    for (const a of [l.left, l.right, ...l.anchors, ...l.piers]) {
      assert.ok(Number.isInteger(a.x) && Number.isInteger(a.y), `${l.name} anchor on grid`);
      assert.ok(a.x >= l.grid.x0 && a.x <= l.grid.x1 && a.y >= l.grid.y0 && a.y <= l.grid.y1, `${l.name} anchor in the grid`);
    }
    for (const b of l.pre) assert.equal(checkBeam({ ...l, pre: [] }, [], b), null, `${l.name} prebuilt beam is legal`);
  }
});

check("the empty design fails every level", () => {
  for (const l of LEVELS) assert.equal(simulate(l, []).status, "lost", l.name);
});

check("every level is solvable within budget by its reference bridge", () => {
  LEVELS.forEach((l, i) => {
    const sol = SOLUTIONS[i];
    let built: Beam[] = [];
    for (const b of sol) {
      const err = checkBeam(l, built, b);
      assert.equal(err, null, `${l.name}: ${JSON.stringify(b)} ${err}`);
      built = [...built, b];
    }
    const cost = designCost(sol);
    assert.ok(cost <= l.budget, `${l.name} costs ${cost} > ${l.budget}`);
    const s = simulate(l, sol);
    assert.equal(s.status, "won", `${l.name}: ${s.reason} after ${s.t.toFixed(1)}s, ${s.breaks.length} broke`);
    assert.ok(starsFor(l, cost, s) >= 1);
  });
});

check("budgets are tight: the reference bridge is within 40% of the budget on later levels", () => {
  LEVELS.forEach((l, i) => {
    if (i >= 8) assert.ok(designCost(SOLUTIONS[i]) >= l.budget * 0.6, `${l.name} budget is not slack`);
  });
});

const test = (o: Partial<Level>): Level => ({
  name: "t", hint: "", left: p(0, 0), right: p(4, 0), floor: -4, grid: { x0: -2, x1: 30, y0: -6, y1: 8 }, anchors: [], piers: [],
  mats: ["road", "wood", "steel", "cable"], budget: 9999, target: 9999, vehicles: [], pre: [], clear: [], wind: 0, maxJoints: 0, ...o,
});

check("a single wooden beam holds a small load and breaks under a big one", () => {
  // A wooden post hanging a weight: one anchor above, one free joint below.
  const hang = (extraMass: number): ReturnType<typeof createSim> => {
    const l = test({ anchors: [p(10, 4)] });
    const s = createSim(l, B("wood", 10, 4, 10, 2));
    const j = s.joints.find((q) => !q.fixed)!;
    j.w = 1 / extraMass;
    for (let i = 0; i < 1200; i++) step(s);
    return s;
  };
  const light = hang(1);
  assert.equal(light.breaks.length, 0);
  const f = light.members[0].force;
  assert.ok(Math.abs(f - 9.81) < 0.6, `tension ${f} carries the weight`);
  assert.ok(stress(light.members[0]) > 0.3 && stress(light.members[0]) < 0.5);
  assert.equal(hang(4).breaks.length, 1, "four times the weight snaps it");
});

check("cables carry tension but never compression", () => {
  const l = test({ anchors: [p(10, 0)] });
  // A post standing on an anchor: a cable folds and the weight drops through to hang below; steel stands.
  for (const m of ["cable", "steel"] as const) {
    const s = createSim(l, B(m, 10, 0, 10, 2));
    let least = Infinity;
    for (let i = 0; i < 1200; i++) {
      step(s);
      least = Math.min(least, s.members[0].force);
    }
    const top = s.joints.find((q) => !q.fixed)!;
    if (m === "cable") {
      assert.ok(least >= 0, "a cable never pushes");
      assert.ok(top.y < -1.5 && s.members[0].force > 0, "the cable ends up hanging in tension");
    } else {
      assert.ok(top.y > 1.99 && s.members[0].force < 0, "steel holds the weight up in compression");
    }
  }
});

check("long struts buckle earlier than short ones", () => {
  assert.ok(createSim(test({}), B("steel", 0, 0, 4, 0))[`members`][0].cLim < createSim(test({}), B("steel", 0, 0, 2, 0)).members[0].cLim);
});

check("the simulation stays finite and stable for 20 seconds", () => {
  for (const [i, l] of LEVELS.entries()) {
    for (const design of [SOLUTIONS[i], SOLUTIONS[i].filter((_, k) => k % 3 !== 0)]) {
      const s = createSim(l, design);
      for (let k = 0; k < 20 / 0.001666; k++) step(s);
      for (const j of s.joints) assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y) && Math.abs(j.x) < 1e4, `${l.name} joint finite`);
      for (const v of s.vehicles) assert.ok(Number.isFinite(v.front.x) && Number.isFinite(v.rear.y), `${l.name} vehicle finite`);
    }
  }
  // A good bridge at rest barely moves.
  const s = createSim({ ...LEVELS[1], vehicles: [] }, SOLUTIONS[1]);
  for (let k = 0; k < 6000; k++) step(s);
  const speed = Math.max(...s.joints.map((j) => Math.hypot(j.x - j.px, j.y - j.py)));
  assert.ok(speed < 1e-5, `settled (${speed})`);
});

check("the simulation is deterministic", () => {
  const a = simulate(LEVELS[10], SOLUTIONS[10]);
  const b = simulate(LEVELS[10], SOLUTIONS[10]);
  assert.equal(a.t, b.t);
  assert.deepEqual(a.joints, b.joints);
});

check("building rules: reach, rock, channels, pivots, grid", () => {
  const l = LEVELS[0];
  assert.match(checkBeam(l, [], { a: p(0, 0), b: p(3, 0), m: "road" }) ?? "", /reaches/);
  assert.match(checkBeam(l, [], { a: p(0, 0), b: p(-2, -1), m: "wood" }) ?? "", /rock/);
  assert.match(checkBeam(l, [], { a: p(0, 0), b: p(1, 0), m: "steel" }) ?? "", /No steel/);
  assert.match(checkBeam(l, [], { a: p(0, 0), b: p(2, 0), m: "road" }) ?? "", /Already/);
  assert.match(checkBeam(l, [], { a: p(0, 0), b: p(0.5, 0), m: "road" }) ?? "", /grid/);
  const harbour = LEVELS.find((q) => q.clear.length)!;
  const c = harbour.clear[0];
  assert.match(checkBeam(harbour, [], { a: p(Math.ceil(c.x0), 0), b: p(Math.ceil(c.x0), -1), m: "wood" }) ?? "", /channel/);
  const pivots = LEVELS.find((q) => q.maxJoints === 4)!;
  let built: Beam[] = [];
  for (let x = 2; x <= 8; x += 2) built = [...built, { a: p(x - 2, 0), b: p(x, 0), m: "road" }];
  assert.equal(freeJoints(pivots, built), 3);
  assert.equal(checkBeam(pivots, built, { a: p(2, 0), b: p(3, 1), m: "wood" }), null);
  built.push({ a: p(2, 0), b: p(3, 1), m: "wood" });
  assert.match(checkBeam(pivots, built, { a: p(4, 0), b: p(5, 1), m: "wood" }) ?? "", /Only 4/);
  assert.ok(isAnchor(LEVELS[5], LEVELS[5].piers[0]));
  assert.ok(rocks(LEVELS[5]).length === 3);
  assert.ok(segHitsRect(p(-1, 1), p(1, -1), { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 }));
  assert.ok(!segHitsRect(p(-1, 1), p(1, 1), { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 }));
  assert.equal(MATS.cable.compress, 0);
});

check("stars: crossing, cost target, nothing broken", () => {
  const l = LEVELS[1];
  const s = simulate(l, SOLUTIONS[1]);
  assert.equal(starsFor(l, l.target, s), s.breaks.length ? 2 : 3);
  assert.equal(starsFor(l, l.target + 1, s), s.breaks.length ? 1 : 2);
  assert.equal(starsFor(l, 0, simulate(l, [])), 0);
});

console.log(`\n${passed} Span Works checks passed.`);
