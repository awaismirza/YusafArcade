import assert from "node:assert/strict";
import { BOARDS, readBoard, trace, pointsFor } from "../src/arena/prism/rules";

for (const level of BOARDS) {
  const board = readBoard(level);
  assert.ok(level.rows.every(row => row.length === board.width), level.name);
  assert.equal(trace(board, 0).won, false, level.name);
  let minimum = Infinity;
  for (let turns = 1; turns < 2 ** board.mirrors.length; turns++) {
    if (trace(board, turns).won) {
      const changes = turns.toString(2).replaceAll("0", "").length;
      minimum = Math.min(minimum, changes);
    }
  }
  assert.equal(minimum, level.par, level.name);
}
const blocked = readBoard({ rows: ["S#G"], name: "wall", par: 0 });
assert.equal(trace(blocked, 0).won, false);
const unlit = readBoard({ rows: ["S.G", ".*."], name: "crystal", par: 0 });
assert.equal(trace(unlit, 0).won, false);
assert.ok(pointsFor(2, 2) > pointsFor(4, 2));
console.log("Every foundry has a verified minimum-turn solution and requires all crystals.");
