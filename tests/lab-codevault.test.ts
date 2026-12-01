import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { allCodes, makeVault, possibleCodes, score } from "../src/games/labs/codevault";

assert.deepEqual(score([0, 1, 2, 3], [0, 1, 2, 3]), [4, 0]);
assert.deepEqual(score([0, 1, 2, 3], [3, 2, 1, 0]), [0, 4]);
assert.deepEqual(score([0, 0, 1, 1], [0, 1, 0, 2]), [1, 2]);
assert.deepEqual(score([0, 0, 0, 1], [1, 1, 1, 1]), [1, 0]);
assert.equal(allCodes({ slots: 3, colours: 4, repeats: false }).length, 24);
assert.equal(allCodes({ slots: 4, colours: 6, repeats: true }).length, 1296);

let worst = 0, fallbacks = 0;
for (const tier of [0, 1] as const) {
  for (let round = 0; round < 8; round++) {
    // The constant source repeats one failing board, so it exercises the fixed-seed fallback.
    for (const rng of [...Array.from({ length: 20 }, (_, seed) => mulberry32(seed * 37 + round + tier * 900 + 1)), () => 0.999]) {
      const t0 = performance.now();
      const v = makeVault(tier, round, rng);
      worst = Math.max(worst, performance.now() - t0);
      assert.equal(v.slots, tier ? 4 : 3);
      assert.equal(v.repeats, tier === 1);
      assert.equal(v.secret.length, v.slots);
      assert.ok(v.secret.every(gem => gem >= 0 && gem < v.colours));
      if (!v.repeats) assert.equal(new Set(v.secret).size, v.slots);
      assert.equal(v.clues.length > 0, round >= 5);
      if (round < 5) {
        assert.ok(v.guesses >= 6 && v.guesses <= 8);
        continue;
      }
      assert.ok(v.clues.length >= 2 && v.clues.length <= 3 && v.guesses >= 1 && v.guesses <= 3);
      const left = possibleCodes(v);
      assert.deepEqual(left, [v.secret], `clues leave one code t${tier} r${round}`);
      for (const clue of v.clues) {
        assert.ok(score(v.secret, clue)[0] < v.slots - 1, "no giveaway clues");
        assert.ok(possibleCodes({ ...v, clues: v.clues.filter(c => c !== clue) }).length > 1, "every clue is needed");
      }
      if (rng() === 0.999) fallbacks++;
    }
  }
}
console.log(`codevault ok, slowest ${worst.toFixed(1)} ms (${fallbacks} fallback boards checked)`);
