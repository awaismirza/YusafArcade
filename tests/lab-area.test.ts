import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { judge, makeArea, measure } from "../src/games/labs/area";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

// 3 × 4 rectangle on an 8-wide grid.
const rect = new Set([0, 1, 2, 3, 8, 9, 10, 11, 16, 17, 18, 19]);
assert.deepEqual(measure(rect, 8, 6), { area: 12, perimeter: 14, connected: true, rect: true, w: 4, h: 3 });
assert.equal(measure(new Set([0, 1, 8]), 8, 6).perimeter, 8, "an L of three squares has 8 outside edges");
assert.equal(measure(new Set([0, 2]), 8, 6).connected, false);
assert.equal(measure(new Set([7, 8]), 8, 6).connected, false, "squares must not join across the grid edge");

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 30; seed++) {
      const t = makeArea(tier, round, mulberry32(seed * 131 + round * 11 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}`;
      const answer = new Set(t.solution);
      assert.ok(t.solution.every(i => i >= 0 && i < t.cols * t.rows && !t.blocked.includes(i)), `${where}: solution on free squares`);
      assert.equal(answer.size, t.solution.length);
      assert.ok(judge(answer, t).ok, `${where}: ${judge(answer, t).message}`);
      assert.equal(judge(new Set(), t).ok, false);
      assert.equal(judge(new Set(t.solution.slice(1)), t).ok, false, `${where}: one square short must fail`);
      const m = measure(answer, t.cols, t.rows);
      if (t.shape === "rect") assert.ok(m.rect);
      if (t.shape === "notRect") assert.ok(!m.rect);
      if (tier === 1 && round === 6) assert.equal(t.perimeter, 2 * t.area + 2, `${where}: longest possible perimeter`);
      if (tier === 1 && round === 7) assert.ok(t.perimeter! % 2 === 0 && t.perimeter! < 2 * t.area + 2);
    }
  }
}
console.log("lab-area ok");
