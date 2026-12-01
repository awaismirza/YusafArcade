import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { makeJugs, pour, solveJugs } from "../src/games/labs/jugs";

assert.deepEqual(pour({ caps: [3, 5], tap: true }, [0, 5], 1, 0), [3, 2]);
assert.deepEqual(pour({ caps: [3, 5], tap: true }, [0, 0], -1, 1), [0, 5]);
assert.equal(pour({ caps: [3, 5], tap: true }, [0, 0], 0, -1), null);
assert.equal(pour({ caps: [3, 5], tap: false }, [0, 0], -1, 1), null);
assert.equal(solveJugs({ caps: [3, 5], start: [0, 0], target: 4, tap: true }), 6);
assert.equal(solveJugs({ caps: [2, 4], start: [0, 0], target: 3, tap: true }), -1);

let worst = 0;
for (const tier of [0, 1] as const) {
  let last = 0;
  for (let round = 0; round < 8; round++) {
    // The constant source can never find a board at random, so it exercises the spare boards.
    for (const rng of [...Array.from({ length: 20 }, (_, seed) => mulberry32(seed * 29 + round + tier * 700 + 1)), () => 0]) {
      const t0 = performance.now();
      const p = makeJugs(tier, round, rng);
      worst = Math.max(worst, performance.now() - t0);
      const best = solveJugs(p);
      assert.equal(best, p.best);
      assert.equal(p.caps.length, tier ? 3 : 2);
      assert.ok(tier ? best >= 7 && best <= 10 : best >= 4 && best <= 6, `band t${tier} r${round}: ${best}`);
      assert.ok(best >= last, "steps never drop as rounds rise");
      assert.equal(p.tap, !(tier && round >= 5));
      assert.equal(p.limit > 0, tier === 1);
      if (p.limit) assert.ok(p.limit >= best + 1 && p.limit <= best + 2);
      if (!p.tap) assert.deepEqual([p.start[2], p.target * 2], [p.caps[2], p.caps[2]]);
      assert.ok(!p.start.includes(p.target) && !p.caps.slice(0, -1).includes(p.target));
    }
    // The no-tap missions (challenge 6 to 8) are a new kind of puzzle, so their count starts again.
    last = tier && round === 4 ? 0 : Math.min(...Array.from({ length: 20 }, (_, s) => makeJugs(tier, round, mulberry32(s + 1)).best));
  }
}
console.log(`jugs ok, slowest ${worst.toFixed(1)} ms`);
