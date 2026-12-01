import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { explain, makeLine, show, tickText } from "../src/games/labs/numberLine";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.equal(show(5, 2, "mixed"), "2 1/2");
assert.equal(show(6, 4, "mixed"), "1 1/2");
assert.equal(show(7, 5, "improper"), "7/5");
assert.equal(show(-3, 4, "decimal"), "−0.75");
assert.equal(show(4, 2, "mixed"), "2");

/** Reads a label back into a number, so the test does not trust the generator's own arithmetic. */
function parse(text: string): number {
  const sign = text.startsWith("−") ? -1 : 1;
  const parts = text.replace("−", "").split(" ");
  return sign * parts.reduce((sum, part) => { const [a, b] = part.split("/").map(Number); return sum + (b ? a / b : a); }, 0);
}

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 30; seed++) {
      const t = makeLine(tier, round, mulberry32(seed * 97 + round * 7 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}`;
      assert.ok(t.count >= 8 && t.count <= 16, `${where}: ticks must stay tappable`);
      assert.ok(t.labelled.length >= 2, `${where}: two labels are needed to work out the scale`);
      assert.ok(t.labelled.every(i => i >= 0 && i <= t.count));
      assert.ok(t.target >= 0 && t.target <= t.count && !t.labelled.includes(t.target), `${where}: the answer must not be printed`);
      const texts = Array.from({ length: t.count + 1 }, (_, i) => tickText(t, i));
      assert.equal(new Set(texts).size, texts.length, `${where}: every tick has its own value, so the answer is unique`);
      texts.forEach((text, i) => assert.ok(Math.abs(parse(text) - (t.start + i * t.step) / t.den) < 1e-9, `${where}: ${text}`));
      assert.ok(explain(t).includes(texts[t.target]));
      if (tier === 1 && [2, 4, 7].includes(round)) assert.ok(parse(texts[t.target]) < 0, `${where}: negative target`);
    }
  }
}
console.log("lab-numberline ok");
