import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { hits, makeAngle, offBy } from "../src/games/labs/angles";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

const sample = makeAngle(1, 2, mulberry32(5));
assert.equal(offBy(sample.target, sample), 0);
assert.equal(offBy((sample.target + 10) % 360, sample), 10);
assert.equal(offBy({ ...sample, target: 350 }.target - 345, { ...sample, target: 350 }), 15, "5° is 15° past 350°");

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 30; seed++) {
      const t = makeAngle(tier, round, mulberry32(seed * 53 + round * 5 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}: ${t.prompt}`;
      assert.ok(Number.isInteger(t.target) && t.target >= 15 && t.target <= 345, `${where}: target ${t.target} must be a whole angle the dial can reach`);
      assert.equal(t.tolerance, tier ? 4 : 8);
      assert.ok(hits(t.target, t) && hits(t.target + t.tolerance, t) && !hits(t.target + t.tolerance + 1, t) && !hits(t.target - t.tolerance - 1, t), where);
      assert.ok(t.why.includes(`${t.target}°`), `${where}: the explanation must state the answer (${t.why})`);
      // Sum puzzles: recompute the answer from the numbers in the question.
      const given = (t.prompt.match(/\d+(?=°)/g) ?? []).map(Number);
      const total = given.reduce((a, b) => a + b, 0);
      if (/missing angle/.test(t.prompt)) assert.equal(t.target, 180 - total, where);
      if (/third\.|fourth\./.test(t.prompt)) assert.equal(t.target, 360 - total, where);
      if (/equal angles/.test(t.prompt)) assert.equal(t.target * 2 + given[0], 180, where);
      if (/OUTSIDE/.test(t.prompt)) assert.equal(t.target, 180 - (180 - total), where);
      if (/REFLEX/.test(t.prompt)) assert.equal(t.target, 360 - (180 - total), where);
      if (/Make an angle of/.test(t.prompt)) assert.equal(t.target, given[0], where);
      const turn = t.prompt.match(/(\d+)\/(\d+) of a full turn/);
      if (turn) assert.equal(t.target, 360 * Number(turn[1]) / Number(turn[2]), where);
      if (tier === 0) assert.ok(t.guide > 0 && t.target % 5 === 0, `${where}: easy angles are round numbers with guide ticks`);
      if (tier === 1 && round > 0) assert.equal(t.guide, 0);
    }
  }
}
console.log("lab-angles ok");
