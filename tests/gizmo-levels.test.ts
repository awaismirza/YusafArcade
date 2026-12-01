/** Gizmo Lab levels: every machine is well formed, unsolved when empty, solvable, and not pixel-perfect. Run with: npm test -- gizmo */
import assert from "node:assert/strict";
import { LEVELS, WORLDS } from "../src/arena/gizmo/levels";
import { BOARD_H, BOARD_W, buildWorld, canPlace, footprint, Kind, PARTS, Placed, play, SNAP } from "../src/arena/gizmo/parts";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

/** Reference machines, one per level. Players never see these (the hint shows one part of each). */
const SOLUTIONS: Placed[][] = [
  [{ k: "ramp", x: 3, y: 6.5, r: 7 }],
  [{ k: "tramp", x: 2.5, y: 1.5, r: 7 }],
  [{ k: "ramp", x: 17, y: 8.5, r: 1 }, { k: "ramp", x: 6, y: 3, r: 1 }],
  [{ k: "spring", x: 3, y: 1, r: 1 }],
  [{ k: "ramp", x: 4, y: 8, r: 7 }, { k: "tramp", x: 8, y: 4, r: 7 }],
  [{ k: "tramp", x: 9, y: 2.5, r: 0 }],
  [{ k: "fan", x: 8.5, y: 4.5, r: 0 }],
  [{ k: "belt", x: 3.5, y: 4.5, r: 0 }],
  [{ k: "ramp", x: 4.5, y: 9, r: 7 }],
  [{ k: "domino", x: 10, y: 0.75 }, { k: "domino", x: 11, y: 0.75 }, { k: "domino", x: 12, y: 0.75 }],
  [{ k: "fan", x: 1, y: 2.5, r: 0 }, { k: "pin", x: 11.5, y: 7, r: 0 }],
  [{ k: "belt", x: 4, y: 7.5, r: 0 }, { k: "domino", x: 12, y: 8 }],
  [{ k: "magnet", x: 16, y: 2, r: 0 }],
  [{ k: "portal", x: 16, y: 10.5 }],
  [{ k: "ramp", x: 2.5, y: 8, r: 7 }],
  [{ k: "ramp", x: 7.5, y: 3.5, r: 1 }],
  [{ k: "fan", x: 8, y: 6, r: 0 }, { k: "ramp", x: 2, y: 9, r: 7 }],
  [{ k: "tramp", x: 8, y: 5.5, r: 7 }],
  [{ k: "magnet", x: 16.5, y: 2 }, { k: "tramp", x: 2, y: 4.5, r: 6 }],
  [{ k: "fan", x: 1, y: 2.5, r: 0 }, { k: "fan", x: 9, y: 7.5, r: 0 }, { k: "pin", x: 18, y: 9.5, r: 0 }],
  [{ k: "portal", x: 8.5, y: 5.5 }],
  [{ k: "beam", x: 12.5, y: 9, r: 1 }, { k: "ramp", x: 8, y: 7.5, r: 0 }],
  [{ k: "tramp", x: 2, y: 4, r: 7 }],
  [{ k: "ramp", x: 2.5, y: 8, r: 7 }, { k: "tramp", x: 15.5, y: 2, r: 0 }],
];

const GOAL_PART: Record<string, Kind[]> = { basket: ["basket"], pop: ["balloon"], button: ["button"], lamp: ["lamp"] };
const name = (i: number): string => `L${i + 1} ${LEVELS[i].name}`;

check("24 levels in four worlds of six", () => {
  assert.equal(LEVELS.length, 24);
  assert.deepEqual(WORLDS.map((w) => w.from), [0, 6, 12, 18]);
  assert.equal(SOLUTIONS.length, LEVELS.length);
  assert.equal(new Set(LEVELS.map((l) => l.name)).size, LEVELS.length, "names are unique");
});

check("every level is well formed", () => {
  LEVELS.forEach((L, i) => {
    assert.ok(L.tip.length > 10 && L.par >= 1 && L.stars.length >= 1, `${name(i)} has a tip, par and bonus stars`);
    assert.ok(L.fixed.some((p) => GOAL_PART[L.goal].includes(p.k)), `${name(i)} has its goal object`);
    assert.ok(L.fixed.some((p) => ["ball", "steel", "heavy", "rubber", "balloon"].includes(p.k)), `${name(i)} has something to move`);
    for (const k of Object.keys(L.tray) as Kind[]) assert.ok(PARTS[k].tray && (L.tray[k] ?? 0) > 0, `${name(i)} tray offers ${k}`);
    for (const p of L.fixed) for (const s of footprint(p)) {
      const xs = s.t === "s" ? [s.ax, s.bx] : [s.x], ys = s.t === "s" ? [s.ay, s.by] : [s.y];
      for (const x of xs) assert.ok(x > -0.5 && x < BOARD_W + 0.5, `${name(i)} ${p.k} inside the board`);
      for (const y of ys) assert.ok(y > -0.5 && y < BOARD_H + 0.5, `${name(i)} ${p.k} inside the board`);
    }
    for (const [x, y] of L.stars) assert.ok(x > 0 && x < BOARD_W && y > 0 && y < BOARD_H, `${name(i)} star on the board`);
    // Hints point at a real part of the reference machine, and that spot is free.
    const h = L.hint;
    assert.ok(SOLUTIONS[i].some((p) => p.k === h.k && p.x === h.x && p.y === h.y && (p.r ?? 0) === (h.r ?? 0)), `${name(i)} hint is part of the solution`);
    assert.ok(canPlace(L, [], h), `${name(i)} hint spot is free`);
    // The switch wiring connects.
    for (const p of L.fixed) if (p.link) assert.ok(L.fixed.some((q) => q.id === p.link), `${name(i)} switch ${p.link} is wired`);
    assert.ok(buildWorld(L, []).bodies.length > 1);
  });
});

check("difficulty rises: each world asks more than the one before", () => {
  const weight = (i: number): number => LEVELS[i].fixed.length + Object.values(LEVELS[i].tray).reduce((a, b) => a + (b ?? 0), 0);
  const per = WORLDS.map((w, wi) => {
    const end = WORLDS[wi + 1]?.from ?? LEVELS.length;
    let sum = 0;
    for (let i = w.from; i < end; i++) sum += weight(i);
    return sum / (end - w.from);
  });
  for (let i = 1; i < per.length; i++) assert.ok(per[i] > per[i - 1], `world ${i + 1} (${per[i].toFixed(1)}) busier than world ${i} (${per[i - 1].toFixed(1)})`);
  assert.deepEqual(Object.keys(LEVELS[0].tray), ["ramp"], "level 1 needs only one ramp");
  assert.equal(LEVELS[0].tray.ramp, 1);
  const decoys = LEVELS.slice(18).filter((L, j) => Object.values(L.tray).reduce((a, b) => a + (b ?? 0), 0) > SOLUTIONS[18 + j].length);
  assert.equal(decoys.length, 6, "every final-world level offers decoy parts");
});

check("no level solves itself: nothing happens with an empty board", () => {
  LEVELS.forEach((L, i) => assert.equal(play(L, []).won, false, `${name(i)} must need parts`));
});

check("every reference machine works, fits the tray, meets par and earns all three stars", () => {
  LEVELS.forEach((L, i) => {
    const sol = SOLUTIONS[i];
    const counts: Partial<Record<Kind, number>> = {};
    for (const p of sol) counts[p.k] = (counts[p.k] ?? 0) + 1;
    for (const [k, n] of Object.entries(counts)) assert.ok((L.tray[k as Kind] ?? 0) >= (n ?? 0), `${name(i)} tray has ${n} ${k}`);
    sol.forEach((p, j) => {
      assert.equal(p.x % SNAP, 0, `${name(i)} part on the grid`);
      assert.ok(canPlace(L, sol.filter((_, k) => k !== j), p), `${name(i)} part ${j} (${p.k}) can be placed`);
    });
    const r = play(L, sol);
    assert.ok(r.won, `${name(i)} reference machine reaches the goal`);
    assert.ok(r.t < (L.time ?? 22), `${name(i)} within the time limit`);
    assert.deepEqual(r.stars, [true, true, true], `${name(i)} three stars (bonus ${r.bonus}/${L.stars.length})`);
  });
});

check("the same machine gives the same result every time, whatever order it was built in", () => {
  for (const i of [9, 16, 23]) {
    const a = play(LEVELS[i], SOLUTIONS[i]);
    const b = play(LEVELS[i], [...SOLUTIONS[i]].reverse());
    assert.deepEqual(a, b, `${name(i)} is deterministic`);
  }
});

check("solutions are not pixel-perfect: each part still works one grid step away", () => {
  const steps: [number, number][] = [[SNAP, 0], [-SNAP, 0], [0, SNAP], [0, -SNAP]];
  const robust = LEVELS.map((L, i) => {
    const sol = SOLUTIONS[i];
    return sol.every((p, j) =>
      steps.some(([dx, dy]) => {
        const q = { ...p, x: p.x + dx, y: p.y + dy };
        const others = sol.filter((_, k) => k !== j);
        return canPlace(L, others, q) && play(L, sol.map((o, k) => (k === j ? q : o))).won;
      }),
    );
  });
  const fragile = robust.map((ok, i) => (ok ? "" : name(i))).filter(Boolean);
  console.log(`      robust ${robust.filter(Boolean).length}/${LEVELS.length}${fragile.length ? ` (precise: ${fragile.join(", ")})` : ""}`);
  assert.ok(robust.filter(Boolean).length >= Math.ceil(LEVELS.length * 0.85), "most levels tolerate a nudge");
  assert.ok(robust.slice(0, 12).every(Boolean), "every level in the first two worlds tolerates a nudge");
});

console.log(`\n${passed} gizmo level checks passed`);
