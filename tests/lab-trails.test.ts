import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { BANK, countTrails, makeTrails, neighbours, trailsSolved } from "../src/games/labs/trails";


let worst = 0;
for (const tier of [0, 1] as const) {
  for (let round = 0; round < 8; round++) {
    for (let seed = 1; seed <= 20; seed++) {
      const t0 = performance.now();
      const p = makeTrails(tier, round, mulberry32(seed * 17 + round * 3 + tier * 1000));
      worst = Math.max(worst, performance.now() - t0);
      assert.ok(tier ? p.size >= 6 && p.ends.length >= 5 && p.ends.length <= 7 : p.size === 5 && p.ends.length >= 3 && p.ends.length <= 4);
      if (tier) assert.equal(p.size, round < 4 ? 6 : 7);
      assert.ok(trailsSolved(p, p.paths), `answer covers the board t${tier} r${round} s${seed}`);
      assert.equal(countTrails(p.size, p.ends), 1, `unique t${tier} r${round} s${seed}`);
      p.ends.forEach(([a, b]) => assert.ok(!neighbours(a, p.size).includes(b), "twins never start side by side"));
      assert.ok(!trailsSolved(p, p.paths.slice(1)));
    }
  }
}
for (const [name, paths] of Object.entries(BANK)) {
  const size = Number(name[0]);
  assert.equal(countTrails(size, paths.map(path => [path[0], path[path.length - 1]])), 1, `bank ${name}`);
}
console.log(`trails ok, slowest ${worst.toFixed(1)} ms`);
