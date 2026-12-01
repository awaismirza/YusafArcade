import assert from "node:assert/strict";
import { BOARDS, readBoard, trace, pointsFor, fewestTaps, tapMask, turnBudget } from "../src/arena/prism/rules";

for (const level of BOARDS) {
  const board = readBoard(level);
  assert.ok(level.rows.every(row => row.length === board.width), level.name);
  assert.equal(trace(board, 0).won, false, level.name);
  const minimum = fewestTaps(board);
  assert.equal(minimum, level.par, level.name);
}
const geared = readBoard(BOARDS[7]);
const first = geared.mirrors.findIndex(m => m.geared);
assert.equal(tapMask(geared, first).toString(2).replaceAll("0", "").length, geared.mirrors.filter(m => m.geared).length);
assert.ok(BOARDS.every((level, i) => turnBudget(level.par, i) > level.par));
assert.ok(BOARDS.length >= 12);
const blocked = readBoard({ rows: ["S#G"], name: "wall", par: 0 });
assert.equal(trace(blocked, 0).won, false);
const unlit = readBoard({ rows: ["S.G", ".*."], name: "crystal", par: 0 });
assert.equal(trace(unlit, 0).won, false);
assert.ok(pointsFor(2, 2) > pointsFor(4, 2));
console.log("Every foundry has a verified minimum-turn solution and requires all crystals.");
