import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { HOLE, ICE, makeFrost, SNOW, solveFrost } from "../src/games/labs/frost";

let worst = 0;
for (const tier of [0, 1] as const) {
  let last = 0;
  for (let round = 0; round < 8; round++) {
    // A random source that never finds a board must still end on the fixed fallback.
    for (const rng of [...Array.from({ length: 20 }, (_, seed) => mulberry32(seed * 23 + round + tier * 500 + 1)), () => 0.5]) {
      const t0 = performance.now();
      const p = makeFrost(tier, round, rng);
      worst = Math.max(worst, performance.now() - t0);
      const best = solveFrost(p);
      assert.equal(best, p.best);
      assert.ok(tier ? best >= 8 && best <= 12 : best >= 4 && best <= 6, `band t${tier} r${round}: ${best}`);
      assert.ok(best >= last, "slides never drop as rounds rise");
      assert.equal(p.cells[p.start], ICE);
      assert.equal(p.cells[p.exit], ICE);
      assert.notEqual(p.start, p.exit);
      assert.equal(p.key >= 0, tier === 1 && round >= 6);
      assert.equal(p.cells.includes(HOLE), tier === 1 && round >= 2);
      assert.equal(p.cells.includes(SNOW), tier === 1 && round >= 4);
    }
    last = makeFrost(tier, round, mulberry32(1)).best;
  }
}
console.log(`frost ok, slowest ${worst.toFixed(1)} ms`);
