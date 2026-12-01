import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { checkBrew, INKS, makePotion, MAX_DROPS } from "../src/games/labs/ratio";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

type Rule = (c: number[]) => boolean;
const FRACTION: Record<string, [number, number]> = {
  half: [1, 2], "one third": [1, 3], "one quarter": [1, 4], "one fifth": [1, 5], "one sixth": [1, 6],
  "three quarters": [3, 4], "two thirds": [2, 3], "two fifths": [2, 5],
};
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** Reads the recipe the way a player would, and turns every statement in it into a rule. */
function rulesOf(clue: string, names: string[]): Rule[] {
  const rules: Rule[] = [];
  const at = (name: string) => { const i = names.indexOf(name); assert.ok(i >= 0, `${name} in ${clue}`); return i; };
  let m: RegExpMatchArray | null;
  if ((m = clue.match(/(\d+) (\w+) for every (\d+) (\w+)/))) { const [a, x, b, y] = [Number(m[1]), at(m[2]), Number(m[3]), at(m[4])]; rules.push(c => c[x] * b === c[y] * a); }
  if ((m = clue.match(/ratio of ([\w ]+) is ([\d: ]+)\./))) {
    const order = m[1].split(" to ").map(at), parts = m[2].split(" : ").map(Number);
    assert.equal(order.length, parts.length);
    rules.push(c => order.every((ink, i) => c[ink] * parts[0] === c[order[0]] * parts[i]));
  }
  if ((m = clue.match(/One batch is (\d+) (\w+) and (\d+) (\w+)\. (.*)/))) {
    const [a, x, b, y] = [Number(m[1]), at(m[2]), Number(m[3]), at(m[4])];
    const k = m[5].includes("DOUBLE") ? 2 : m[5].includes("THREE") ? 3 : m[5].includes("HALF") ? 0.5 : 0;
    if (k) rules.push(c => c[x] === a * k && c[y] === b * k, () => true);
    else { assert.ok(m[5].includes("same strength")); rules.push(c => c[x] * b === c[y] * a); }
  }
  if ((m = clue.match(/Brew (?:only )?(\d+) drops altogether/))) { const total = Number(m[1]); rules.push(c => sum(c) === total); }
  if ((m = clue.match(/se exactly (\d+) (\w+)/))) { const [n, x] = [Number(m[1]), at(m[2])]; rules.push(c => c[x] === n); }
  if ((m = clue.match(/exactly (\d+) more (\w+) drops than (\w+)/))) { const [n, x, y] = [Number(m[1]), at(m[2]), at(m[3])]; rules.push(c => c[x] - c[y] === n); }
  if ((m = clue.match(/(\d+)% of the potion must be (\w+)\. The rest is (\w+)/))) { const [p, x] = [Number(m[1]), at(m[2])]; at(m[3]); rules.push(c => c[x] * 100 === p * sum(c)); }
  for (const f of clue.matchAll(/(half|one third|one quarter|one fifth|one sixth|three quarters|two thirds|two fifths) (?:of the potion )?(?:is|must be) (\w+)/gi)) {
    const [n, d] = FRACTION[f[1].toLowerCase()], x = at(f[2]);
    rules.push(c => c[x] * d === n * sum(c));
  }
  return rules;
}

let checked = 0;
for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 40; seed++) {
      const potion = makePotion(tier, round, mulberry32(seed * 733 + round * 19 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}: ${potion.clue}`;
      const n = potion.inks.length;
      assert.ok(n === 2 || n === 3, where);
      assert.equal(new Set(potion.inks).size, n);
      assert.equal(potion.target.length, n);
      assert.ok(potion.target.every(t => Number.isInteger(t) && t >= 1 && t <= 20), where);
      assert.ok(sum(potion.target) <= 24, `too many taps: ${where}`);
      if (tier === 0) assert.equal(n, 2);

      // The recipe text alone must pin down exactly one mix, and it must be the stored answer.
      const rules = rulesOf(potion.clue, potion.inks.map(i => INKS[i].name));
      assert.ok(rules.length >= 2, `a recipe needs a strength and a size: ${where}`);
      const fits: number[][] = [];
      const walk = (c: number[]) => {
        if (c.length === n) { if (sum(c) > 0 && rules.every(rule => rule(c))) fits.push(c); return; }
        for (let k = 0; k <= MAX_DROPS; k++) walk([...c, k]);
      };
      walk([]);
      assert.deepEqual(fits, [potion.target], where);

      assert.equal(checkBrew(potion, potion.target).ok, true);
      assert.equal(checkBrew(potion, potion.target.map(() => 0)).ok, false);
      // Same strength, wrong size.
      const scaled = checkBrew(potion, potion.target.map(t => t * 2));
      assert.equal(scaled.ok, false);
      assert.ok(scaled.msg.startsWith("Right strength"), scaled.msg);
      // Wrong strength: the hint names the colour there is too much of.
      const off = [...potion.target];
      off[0] += 1;
      const wrong = checkBrew(potion, off);
      assert.equal(wrong.ok, false);
      assert.ok(wrong.msg.includes(`too much ${INKS[potion.inks[0]].name}`), wrong.msg);
      checked++;
    }
  }
}
console.log(`Potion Ratios: ${checked} missions checked; every recipe has exactly one answer.`);
