import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { hint, makeGarden, pt, type Pt } from "../src/games/labs/coords";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.equal(pt([-1, 4]), "(−1, 4)");
/** Every signed whole number in a clue, in reading order. */
const numbers = (text: string): number[] => (text.match(/−?\d+/g) ?? []).map(s => Number(s.replace("−", "-")));
const signed = (text: string, plus: string, minus: string): number[] =>
  [...text.matchAll(new RegExp(`(\\d+) (${plus}|${minus})`, "g"))].map(m => Number(m[1]) * (m[2] === plus ? 1 : -1));

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 30; seed++) {
      const g = makeGarden(tier, round, mulberry32(seed * 89 + round * 17 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}`;
      assert.ok(g.max - g.min <= 8, "grid lines must stay far enough apart to tap");
      assert.ok(g.clues.length >= 1 && g.clues.length <= 5);
      assert.equal(new Set(g.clues.map(c => pt(c.answer))).size, g.clues.length, `${where}: no two seeds share a spot`);
      for (const c of g.clues) {
        const at = `${where}: ${c.text}`;
        for (const p of [c.answer, ...c.marks]) assert.ok(p.every(v => Number.isInteger(v) && v >= g.min && v <= g.max), `${at}: ${pt(p)} on the grid`);
        assert.ok(c.marks.every(m => pt(m) !== pt(c.answer)), `${at}: the answer is not already marked`);
        const n = numbers(c.text), [x, y] = c.answer;
        // Work each answer out again from the words alone.
        if (c.kind === "plain") assert.deepEqual([x, y], n, at);
        if (c.kind === "move" || c.kind === "journey") {
          const start = c.marks[0];
          assert.ok(c.text.includes(pt(start)), at);
          const dx = signed(c.text, "right", "left").reduce((a, b) => a + b, 0), dy = signed(c.text, "up", "down").reduce((a, b) => a + b, 0);
          assert.deepEqual([x, y], [start[0] + dx, start[1] + dy], at);
        }
        if (c.kind === "rect") {
          const all: Pt[] = [c.answer, ...c.marks];
          const xs = new Set(all.map(p => p[0])), ys = new Set(all.map(p => p[1]));
          assert.ok(xs.size === 2 && ys.size === 2 && new Set(all.map(pt)).size === 4, `${at}: four corners of one rectangle`);
        }
        if (c.kind === "mid") assert.deepEqual([2 * x, 2 * y], [n[0] + n[2], n[1] + n[3]], at);
        if (c.kind === "flip") assert.deepEqual([x, y], c.text.includes("x-axis") ? [n[0], -n[1]] : [-n[0], n[1]], at);
        assert.ok(hint([x === g.max ? x - 1 : x + 1, y], c).length > 20);
      }
      if (tier === 0) assert.ok(g.min === 0 && g.clues.every(c => c.kind === "plain"));
      if (tier === 1 && round === 0) assert.ok(g.clues.filter(c => c.answer[0] < 0 || c.answer[1] < 0).length >= 2, `${where}: leaves the first quadrant`);
      if (tier === 1 && round >= 2) assert.ok(g.clues.some(c => c.kind !== "plain"));
    }
  }
}
console.log("lab-coords ok");
