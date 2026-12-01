import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { conflicts, countSolutions, isSolved, makeFutoshiki } from "../src/games/labs/futoshiki";

let worst = 0;
for (const tier of [0, 1] as const) {
  let lastGivens = Infinity;
  for (let round = 0; round < 8; round++) {
    let givens = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const t0 = performance.now();
      const p = makeFutoshiki(tier, round, mulberry32(seed * 31 + round + tier * 100));
      worst = Math.max(worst, performance.now() - t0);
      assert.equal(p.n, tier ? 5 : 4);
      assert.equal(countSolutions(p, p.givens), 1, `unique t${tier} r${round} s${seed}`);
      assert.ok(isSolved(p, p.solution));
      p.givens.forEach((v, i) => assert.ok(!v || v === p.solution[i]));
      assert.ok(p.givens.includes(0));
      givens += p.givens.filter(Boolean).length;
      const wrong = [...p.solution];
      [wrong[0], wrong[1]] = [wrong[1], wrong[0]];
      assert.ok(conflicts(p, wrong).size > 0);
    }
    assert.ok(givens <= lastGivens * 1.05, `givens do not grow t${tier} r${round}`);
    lastGivens = givens;
  }
}
console.log(`futoshiki ok, slowest ${worst.toFixed(1)} ms`);
