import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { makeLanterns, solveLanterns, tapLantern } from "../src/games/labs/lanterns";

// Brute force on 3x3 agrees with the linear solver.
for (let mask = 0; mask < 512; mask++) {
  const lit = Array.from({ length: 9 }, (_, i) => !((mask >> i) & 1));
  let fewest = 99;
  for (let taps = 0; taps < 512; taps++) {
    const copy = [...lit];
    let count = 0;
    for (let i = 0; i < 9; i++) if ((taps >> i) & 1) { tapLantern(copy, 3, i); count++; }
    if (copy.every(Boolean)) fewest = Math.min(fewest, count);
  }
  assert.equal(solveLanterns(lit, Array(9).fill(false), 3)!.length, fewest);
}

for (const tier of [0, 1] as const) {
  let previous = 0;
  for (let round = 0; round < 8; round++) {
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const board = makeLanterns(tier, round, mulberry32(seed * 31 + round));
      assert.equal(board.n, tier ? 5 : round < 3 ? 3 : 4);
      assert.ok(board.lit.some(on => !on), "starts unsolved");
      const answer = solveLanterns(board.lit, board.broken, board.n);
      assert.ok(answer, "solvable");
      assert.equal(answer.length, board.best);
      assert.ok(board.best >= 2);
      assert.ok(answer.every(i => !board.broken[i]), "never needs a broken lantern");
      const lit = [...board.lit];
      answer.forEach(i => tapLantern(lit, board.n, i));
      assert.ok(lit.every(Boolean), "the answer lights everything");
      assert.equal(board.limit > 0, tier === 1 && round >= 3);
      if (board.limit) assert.ok(board.limit > board.best && board.limit <= board.best + 3);
      assert.equal(board.broken.filter(Boolean).length, tier && round >= 4 ? (round >= 6 ? 3 : 2) : 0);
      total += board.best;
    }
    if (round !== 3 || tier) assert.ok(total >= previous, `tier ${tier} round ${round} is no easier than the one before`);
    previous = total;
  }
}
console.log("lanterns ok");
