import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { expected, judge, makeMirror, reflect, side, type Axis } from "../src/games/labs/symmetry";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.equal(reflect(0, 4, "v"), 3);
assert.equal(reflect(0, 4, "h"), 12);
assert.equal(reflect(1, 4, "d"), 4, "row 0 col 1 swaps to row 1 col 0");
assert.equal(reflect(0, 4, "a"), 15);
for (const axis of ["v", "h", "d", "a"] as Axis[]) {
  for (let i = 0; i < 36; i++) {
    assert.equal(reflect(reflect(i, 6, axis), 6, axis), i, "reflecting twice comes home");
    assert.equal(side(reflect(i, 6, axis), { n: 6, axis, flip: false }), -side(i, { n: 6, axis, flip: false }) || 0);
  }
}

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 30; seed++) {
      const t = makeMirror(tier, round, mulberry32(seed * 71 + round * 13 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}`;
      assert.equal(t.given.length, t.n * t.n);
      assert.ok(t.n <= 8, "cells must stay big enough to tap");
      const tiles = t.given.filter(Boolean).length;
      assert.ok(tiles >= 3, where);
      t.given.forEach((v, i) => { if (v) assert.equal(side(i, t), -1, `${where}: pattern only on its own side`); });
      assert.ok(t.given.every(v => v >= 0 && v <= t.colours));
      if (t.colours === 2) assert.ok(t.given.includes(1) && t.given.includes(2), `${where}: both colours used`);
      const want = expected(t);
      assert.equal(want.filter(Boolean).length, tiles * 2, `${where}: every tile has exactly one twin`);
      want.forEach((v, i) => assert.equal(v, want[reflect(i, t.n, t.axis)], `${where}: the finished mosaic is symmetric`));
      assert.deepEqual(judge(want, t), { wrong: [], missing: 0 });
      assert.equal(judge(t.given, t).missing, tiles, `${where}: starts unfinished`);
      // Painting one extra tile, or the wrong colour, must be caught.
      const spare = want.findIndex((v, i) => !v && side(i, t) === 1);
      if (spare >= 0) assert.deepEqual(judge(want.map((v, i) => (i === spare ? 1 : v)), t).wrong, [spare]);
      if (tier === 0) assert.ok(t.axis === "v" && t.colours === 1 && !t.flip);
    }
  }
}
console.log("lab-symmetry ok");
