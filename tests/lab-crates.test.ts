import assert from "node:assert/strict";
import { cratesDone, makeCrates, moveKeeper, PLANS, solveCrates, type Dir } from "../src/games/labs/crates";

for (const tier of [0, 1] as const) {
  assert.ok(PLANS[tier].length >= 8);
  let previous = 0;
  for (let round = 0; round < 8; round++) {
    const level = makeCrates(tier, round);
    assert.ok(level.w <= 9 && level.h <= 8, "fits the board");
    assert.ok(level.keeper >= 0);
    assert.equal(level.crates.length, level.pads.filter(Boolean).length, "a pad for every crate");
    if (tier) assert.ok(level.crates.length >= 3 && level.crates.length <= 4);
    assert.ok(!cratesDone(level, level.crates));
    const answer = solveCrates(level);
    assert.ok(answer, `tier ${tier} level ${round} is solvable`);
    assert.equal(answer.pushes, level.best, `tier ${tier} level ${round}: fewest pushes is ${answer.pushes}`);
    // Replay the answer through the same move rule the game uses.
    let crates = level.crates, keeper = level.keeper, pushes = 0;
    for (const step of answer.moves) {
      const moved = moveKeeper(level, crates, keeper, step as Dir);
      assert.ok(moved, "every step is legal");
      ({ crates, keeper } = moved);
      if (moved.pushed) pushes++;
    }
    assert.ok(cratesDone(level, crates));
    assert.equal(pushes, level.best);
    if (round !== 3 || tier) assert.ok(level.best >= previous, "difficulty rises");
    previous = level.best;
  }
}
console.log("crates ok");
