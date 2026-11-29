import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { makeSlideBoard } from "../src/games/puzzles/slide";
import { sudokuBoard, candidates } from "../src/games/puzzles/sudoku";
import { echoMission } from "../src/games/puzzles/echo";
import { patternMission } from "../src/games/rounds/pattern";
import { oddMission } from "../src/games/rounds/odd";

for (const n of [3, 4] as const) {
  const goals = new Set<string>();
  for (let stage = 1; stage <= 6; stage++) {
    for (let seed = 1; seed <= 20; seed++) {
      const { tiles, goal, trail } = makeSlideBoard(n, stage, mulberry32(seed));
      assert.notDeepEqual(tiles, goal);
      goals.add(goal.join());
      for (const v of [...trail].reverse()) {
        const a = tiles.indexOf(0), b = tiles.indexOf(v);
        assert.equal(Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n)), 1);
        [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
      }
      assert.deepEqual(tiles, goal);
    }
  }
  assert.equal(goals.size, 3);
}

for (const n of [4, 6] as const) {
  for (let stage = 1; stage <= 6; stage++) {
    for (let seed = 1; seed <= 20; seed++) {
      const grid = sudokuBoard(n, stage, mulberry32(seed));
      let holes = grid.flat().filter(v => v === 0).length;
      assert.ok(holes >= (n === 4 ? 4 : 10) + stage - 1);
      while (holes > 0) {
        const before = holes;
        for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
          if (grid[row][col]) continue;
          const opts = candidates(grid, row, col);
          if (opts.length === 1) { grid[row][col] = opts[0]; holes--; }
        }
        assert.ok(holes < before, "board is solvable by forced choices");
      }
    }
  }
}

const lights = [0, 1, 3, 2];
assert.deepEqual(echoMission(1, lights).answer, [0, 1, 3, 2]);
assert.deepEqual(echoMission(5, lights).answer, [2, 3, 1, 0]);
assert.deepEqual(echoMission(9, lights).answer, [1, 0, 2, 3]);
for (const tier of [0, 1] as const) {
  const formats = new Set<string>(), cases = new Set<string>();
  for (let seed = 0; seed < 32; seed++) {
    for (let round = 1; round <= 15; round++) {
      const p = patternMission(tier, round, mulberry32(seed));
      assert.equal(new Set(p.options).size, 4);
      assert.ok(p.options.includes(p.answer));
      assert.equal(p.tiles.filter(t => t === "?").length, p.kind === "repair" ? 0 : 1);
      formats.add(p.kind);
      const o = oddMission(tier, round, mulberry32(seed));
      assert.equal(new Set(o.options).size, 4);
      assert.ok(o.correct >= 0 && o.correct < 4);
      cases.add(o.kind);
    }
  }
  assert.equal(formats.size, 3);
  assert.equal(cases.size, 3);
}
console.log("Slide routes, forced Sudoku solutions, echo transforms and both mission decks passed.");
