import assert from "node:assert/strict";
import {
  CHAPTERS, applyMove, isEdgeOpen, legalMoves, solve, startGame,
  type Chapter, type Difficulty,
} from "../src/games/babytula/rules";

const cove: Chapter = {
  name: "Test cove", intro: "", home: 0,
  nodes: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 1, y: 0 }],
  edges: [{ a: 0, b: 1, phase: 1 }, { a: 1, b: 2 }],
  hatchlings: [1, 2], lanterns: [2], budgets: { easy: 12, challenge: 8 },
};
const start = startGame(cove, "challenge");
assert.equal(isEdgeOpen(cove.edges[0], 0), false);
assert.deepEqual(legalMoves(cove, start), ["wait"]);
assert.equal(applyMove(cove, start, 1), start);
assert.equal(applyMove(cove, start, 2), start);
const waiting = applyMove(cove, start, "wait");
assert.equal(waiting.turn, 1);
assert.equal(waiting.remaining, 7);
const first = applyMove(cove, waiting, 1);
assert.equal(first.carrying, 1);
const light = applyMove(cove, first, 2);
assert.equal(light.carrying, 1);
assert.deepEqual(light.rescued, []);
assert.deepEqual(light.lit, [2]);
assert.equal(light.remaining, 7);
const again = applyMove(cove, applyMove(cove, light, 1), 2);
assert.deepEqual(again.lit, [2]);
assert.equal(again.remaining, 5);
const finalStep = { ...waiting, turn: 5, remaining: 1, position: 1, carrying: 1, rescued: [2] };
const won = applyMove(cove, finalStep, 0);
assert.equal(won.remaining, 0);
assert.equal(won.carrying, null);
assert.deepEqual(won.rescued, [2, 1]);
assert.equal(won.status, "won");
assert.deepEqual(solve(cove, won), []);
assert.deepEqual(legalMoves(cove, won), []);
const lost = applyMove(cove, finalStep, "wait");
assert.equal(lost.status, "lost");
assert.equal(solve(cove, lost), null);
assert.equal(applyMove(cove, lost, 0), lost);
assert.equal(solve(cove, { ...start, remaining: 1 }), null);
assert.equal(applyMove(cove, { ...first, remaining: 1 }, 2).remaining, 2);
assert.deepEqual(start, startGame(cove, "challenge"));

const minimumTurns = [4, 8, 10, 12, 15, 24];
assert.equal(CHAPTERS.length, minimumTurns.length);
for (const [index, chapter] of CHAPTERS.entries()) {
  const minimum = minimumTurns[index];
  for (const difficulty of ["easy", "challenge"] satisfies Difficulty[]) {
    const opening = startGame(chapter, difficulty);
    const path = solve(chapter, opening);
    assert.ok(path?.length, `${chapter.name} / ${difficulty}`);
    assert.equal(path.length, minimum, `${chapter.name} / ${difficulty}`);
    let state = opening;
    for (const move of path) {
      assert.ok(legalMoves(chapter, state).includes(move));
      state = applyMove(chapter, state, move);
    }
    assert.equal(state.position, chapter.home);
    assert.equal(state.status, "won");
    assert.deepEqual(new Set(state.rescued), new Set(chapter.hatchlings));
  }
  assert.ok(chapter.budgets.easy > chapter.budgets.challenge);
  console.log(`${chapter.name} · shortest rescue in ${minimum} turns`);
}
