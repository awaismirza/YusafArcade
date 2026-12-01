import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { colOf, lineSolve, makeNonogram, PICTURES, rowOf, runs, toNonogram } from "../src/games/labs/nonogram";

assert.deepEqual(runs([true, true, false, true]), [2, 1]);
assert.deepEqual(runs([false, false]), [0]);

PICTURES.forEach((bank, size) => {
  assert.ok(bank.length >= 10, "a decent bank");
  for (const picture of bank) {
    for (const mirror of [false, true]) {
      const p = toNonogram(picture, mirror);
      assert.equal(p.n, [5, 7, 8][size]);
      assert.equal(p.cells.length, p.n * p.n, `${picture[0]} is square`);
      const solved = lineSolve(p);
      assert.ok(solved.sweeps > 0, `${picture[0]} (${p.n}x${p.n}) is solvable by line logic`);
      assert.deepEqual(solved.cells.map(Boolean), p.cells, "and the answer is the picture");
    }
  }
});

for (const tier of [0, 1] as const) {
  for (let round = 0; round < 8; round++) {
    const names = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const p = makeNonogram(tier, round, mulberry32(seed * 13 + round));
      assert.equal(p.n, tier ? (round < 4 ? 7 : 8) : 5);
      for (let k = 0; k < p.n; k++) {
        assert.deepEqual(p.rows[k], runs(rowOf(p.cells, p.n, k)));
        assert.deepEqual(p.cols[k], runs(colOf(p.cells, p.n, k)));
      }
      assert.ok(lineSolve(p).sweeps > 0);
      names.add(p.name);
    }
    assert.ok(names.size >= 2, "runs vary");
  }
}
// No picture can come up twice in one run.
for (const tier of [0, 1] as const) {
  const seen = new Map<string, number>();
  for (let round = 0; round < 8; round++) for (let seed = 1; seed <= 40; seed++) {
    const p = makeNonogram(tier, round, mulberry32(seed));
    const id = `${p.n}${p.name}`;
    assert.equal(seen.get(id) ?? round, round);
    seen.set(id, round);
  }
}
console.log("nonogram ok");
