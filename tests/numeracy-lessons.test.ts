import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { clockTime, clockRound } from "../src/games/rounds/clock";
import { fractionRound } from "../src/games/rounds/fractions";
import { supplyMission } from "../src/games/rounds/mathWords";
import { operatorRound } from "../src/games/rounds/operator";
import { shapeRound, SOLIDS } from "../src/games/rounds/shapes";

const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
const time = (s: string) => {
  const [hour, minute] = numbers(s);
  return (hour % 12) * 60 + minute;
};
const frac = (s: string) => {
  const [a, b] = numbers(s);
  return a / b;
};
function evaluate(expression: string) {
  assert.match(expression, /^[0-9 +−×÷()]+$/);
  return Function(`return (${expression.replaceAll("−", "-").replaceAll("×", "*").replaceAll("÷", "/")})`)();
}

assert.equal(clockTime(735), "12:15");
assert.equal(clockTime(-5), "11:55");
for (const tier of [0, 1] as const) {
  for (let seed = 1; seed <= 150; seed++) {
    const rng = mulberry32(seed);
    for (let round = 1; round <= 15; round++) {
      const c = clockRound(tier, round, rng);
      assert.equal(new Set(c.options).size, 4);
      let expected = clockTime(c.start);
      if (c.prompt.includes("How long")) {
        const finish = time(c.model.split("\n")[1]);
        expected = `${(finish - c.start + 720) % 720} min`;
      } else if (round > 5) {
        const minutes = numbers(c.model)[0];
        expected = clockTime(c.start + (c.prompt.includes("start") ? -minutes : minutes));
      }
      assert.equal(c.options[c.correct], expected);

      const f = fractionRound(tier, rng, round);
      assert.ok([2, 4].includes(new Set(f.options).size));
      if (f.options.every(s => s.includes("/"))) {
        const answer = frac(f.options[f.correct]);
        assert.equal(f.options.filter(s => frac(s) === answer).length, 1, f.prompt);
        if (round > 10 && f.bars) {
          assert.ok(Math.abs(answer - f.bars.reduce((sum, b) => sum + b.filled / b.total, 0)) < 1e-8);
        } else if (round > 10 && f.visual?.kind === "pizza") {
          const { k, n } = f.visual;
          assert.equal(answer, ((f.prompt.includes("left") ? n : n / 2) - k) / n);
        }
      }

      const o = operatorRound(tier, rng, round);
      if (o.balance) {
        const [left, right] = o.balance;
        const valid = o.options.filter(sign => evaluate(left.replace("□", sign)) === evaluate(right.replace("□", sign)));
        assert.deepEqual(valid, [o.options[o.correct]]);
      }
      if (o.prompt.startsWith("Pick both") && o.visual?.kind === "text") {
        const [left, right] = o.visual.text.split("=");
        const valid = o.options.filter(pair => {
          const [a, b] = pair.split(" ");
          return evaluate(left.replace("□", a).replace("□", b)) === Number(right);
        });
        assert.deepEqual(valid, [o.options[o.correct]]);
      }

      const s = shapeRound(tier, rng, round);
      const { grid, name } = s.drawing;
      if (grid) {
        const w = grid.columns * grid.side, h = grid.rows * grid.side;
        const expected = grid.missingSide ? h : s.prompt.includes("outside") ? 2 * (w + h) : w * h;
        assert.equal(Number(s.options[s.correct]), expected);
        assert.equal(s.options.length, 4);
      } else if (s.prompt.includes("edges") || s.prompt.includes("vertices")) {
        assert.equal(Number(s.options[s.correct]), SOLIDS[name][s.prompt.includes("edges") ? "edges" : "vertices"]);
      }
    }
    for (let stop = 1; stop <= 5; stop++) {
      const q = supplyMission(stop, tier, rng);
      const [a, b, c] = q.model!.map(label => numbers(label)[0]);
      const expected = [a * b + c, a / b, a - b * c, a * b + c, 2 * (a + b)][stop - 1];
      assert.equal(q.answer, expected, q.text);
    }
  }
}
console.log("PASS  Both numeracy routes give unique answers and match their clock, pizza, balance, grid and supply models.");
