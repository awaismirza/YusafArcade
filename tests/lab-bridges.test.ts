import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { bridgesSolved, countBridgeSolutions, crossBlocked, fallbackBridges, makeBridges, type Bridges } from "../src/games/labs/bridges";

function check(p: Bridges, unique: boolean): void {
  assert.ok(bridgesSolved(p, p.solution), "the stored answer is valid");
  p.solution.forEach((v, k) => {
    assert.ok(v >= 0 && v <= 2);
    if (v) assert.ok(!p.solution.some((u, j) => u > 0 && j !== k && crossBlocked(p.edges, p.solution.map((x, i) => (i === j ? x : 0)), k)), "no crossing bridges");
  });
  p.islands.forEach(i => assert.ok(i.need >= 1 && i.need <= 8 && i.x >= 0 && i.y >= 0 && i.x < p.w && i.y < p.h));
  p.edges.forEach(e => assert.ok(e.cells.length >= 1, "there is always water to tap between two islands"));
  assert.ok(countBridgeSolutions(p, 3) >= 1);
  if (unique) assert.equal(countBridgeSolutions(p, 3), 1, "exactly one answer");
}

check(fallbackBridges(), true);
for (const tier of [0, 1] as const) {
  for (let round = 0; round < 8; round++) {
    for (let seed = 1; seed <= 20; seed++) {
      const started = performance.now();
      const p = makeBridges(tier, round, mulberry32(seed * 17 + round));
      assert.ok(performance.now() - started < 100, "fast enough");
      assert.ok(p.w <= (tier ? (round < 4 ? 7 : 9) : round < 3 ? 5 : 6) && p.h <= (tier ? 7 : 6));
      assert.equal(new Set(p.edges.map(e => `${e.a}-${e.b}`)).size, p.edges.length);
      assert.equal(p.islands.length, tier ? 8 + round - (round >= 4 ? 1 : 0) : 4 + Math.ceil(round / 2), "never falls back");
      check(p, tier === 1);
    }
  }
}
console.log("bridges ok");
