import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { countCrownSolutions, crownConflicts, FALLBACK_CROWNS, fallbackCrowns, makeCrowns, type Crowns } from "../src/games/labs/crowns";

function check(board: Crowns): void {
  const { n, region, solution } = board;
  assert.equal(region.length, n * n);
  assert.equal(countCrownSolutions(n, region, 3), 1, "exactly one answer");
  const crowns = solution.map((c, r) => r * n + c);
  assert.equal(crownConflicts(n, region, crowns).size, 0, "the stored answer breaks no rule");
  assert.equal(new Set(crowns.map(c => region[c])).size, n);
  for (let r = 0; r < n; r++) {
    // Every region is one connected piece.
    const cells = region.flatMap((v, i) => (v === r ? [i] : []));
    const seen = new Set([cells[0]]);
    for (const c of seen) for (const m of cells) if (Math.abs((c % n) - (m % n)) + Math.abs(Math.floor(c / n) - Math.floor(m / n)) === 1) seen.add(m);
    assert.equal(seen.size, cells.length);
  }
}

for (const n of [5, 6, 7]) check(fallbackCrowns(n));
assert.equal(crownConflicts(5, Array(25).fill(0).map((_, i) => i % 5), [0, 6]).size, 2, "touching crowns clash");

for (const tier of [0, 1] as const) {
  for (let round = 0; round < 8; round++) {
    for (let seed = 1; seed <= 20; seed++) {
      const started = performance.now();
      const board = makeCrowns(tier, round, mulberry32(seed * 7 + round));
      assert.ok(performance.now() - started < 100, "fast enough");
      assert.equal(board.n, tier ? (round < 4 ? 6 : 7) : 5);
      assert.notEqual(board.region.join(""), FALLBACK_CROWNS[board.n], "never falls back");
      check(board);
      assert.equal(board.given.length, tier ? (round < 2 ? 1 : 0) : round < 2 ? 2 : round < 5 ? 1 : 0);
      board.given.forEach(cell => assert.equal(board.solution[Math.floor(cell / board.n)], cell % board.n));
    }
  }
}
console.log("crowns ok");
