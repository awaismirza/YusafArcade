import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { arrangements, checkVault, dialValue, fmt, makeVault, placeName } from "../src/games/labs/placeValue";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.equal(fmt(4315), "4,315");
assert.equal(fmt(234, 2), "2.34");
assert.equal(fmt(5, 2), "0.05");
assert.equal(placeName({ answer: [1, 2, 3, 4], decimals: 2 }, 0), "tens");
assert.equal(placeName({ answer: [1, 2, 3, 4, 5], decimals: 0 }, 0), "ten thousands");

const num = (text: string) => Number(text.replace(/,/g, ""));
const PLACE: Record<string, number> = { thousand: 1000, hundred: 100, ten: 10, one: 1, tenth: 0.1, hundredth: 0.01 };
let checked = 0;

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 40; seed++) {
      const vault = makeVault(tier, round, mulberry32(seed * 131 + round * 7 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}: ${vault.clue}`;
      assert.ok(vault.answer.length >= 3 && vault.answer.length <= 5, where);
      assert.ok(vault.answer.every(d => Number.isInteger(d) && d >= 0 && d <= 9), where);
      assert.ok(vault.answer.some(d => d > 0), "dials start at zero, so zero must not be the answer");
      assert.ok(vault.clue.length > 8 && vault.why.length > 8);
      assert.equal(checkVault(vault, vault.answer).ok, true, where);
      const value = dialValue(vault.answer) / 10 ** vault.decimals;

      // Work each clue out again, independently of the generator.
      const c = vault.clue;
      let expected: number | undefined;
      let m: RegExpMatchArray | null;
      if ((m = c.match(/is ([\d.]+) (more|less) than ([\d,.]+)\.$/))) expected = num(m[3]) + (m[2] === "more" ? 1 : -1) * Number(m[1]);
      else if ((m = c.match(/^Round ([\d,]+) to the nearest ([\d,]+)/))) expected = Math.round(num(m[1]) / num(m[2])) * num(m[2]);
      else if (c.includes(" = ?")) expected = c.replace(" = ?", "").split(" + ").reduce((s, p) => s + num(p), 0);
      else if (c.startsWith("The vault number has")) {
        expected = [...c.matchAll(/(\d+) (ten thousand|thousand|hundredth|hundred|tenth|ten|one)s?/g)].reduce((s, p) => s + Number(p[1]) * PLACE[p[2]], 0);
      } else if ((m = c.match(/digits ([\d, ]+) once\. Make the (largest|smallest) (even|odd) number(?: that is (less|greater) than ([\d,]+))?/))) {
        const pool = arrangements(m[1].split(", ").map(Number))
          .filter(n => (n % 2 === 0) === (m![3] === "even"))
          .filter(n => !m![4] || (m![4] === "less" ? n < num(m![5]) : n > num(m![5])));
        expected = m[2] === "largest" ? Math.max(...pool) : Math.min(...pool);
      }
      assert.notEqual(expected, undefined, `unrecognised clue: ${where}`);
      assert.ok(Math.abs(expected! - value) < 1e-9, `${where} -> expected ${expected}, vault holds ${value}`);

      // A wrong dial is rejected and the hint names the right place and direction.
      for (let dial = 0; dial < vault.answer.length; dial++) {
        const wrong = [...vault.answer];
        const up = wrong[dial] < 9;
        wrong[dial] += up ? 1 : -1;
        const result = checkVault(vault, wrong);
        assert.equal(result.ok, false);
        assert.ok(result.hint.includes(`${placeName(vault, dial)} dial is too ${up ? "high" : "low"}`), result.hint);
      }
      checked++;
    }
  }
}
console.log(`Place Value Vault: ${checked} missions checked.`);
