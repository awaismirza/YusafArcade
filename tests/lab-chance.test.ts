import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { allBags, BAG_MAX, chanceText, makeChance, MARBLES } from "../src/games/labs/chance";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.equal(chanceText(3, 12), "3 out of 12 (1/4)");
assert.equal(chanceText(2, 5), "2 out of 5");
assert.equal(allBags(2).length, 91);

type Rule = (bag: number[], total: number) => boolean;
const at = (name: string) => { const i = MARBLES.findIndex(m => m.name === name.toLowerCase()); assert.ok(i >= 0, name); return i; };
const TIMES: Record<string, number> = { twice: 2, "three times": 3, "four times": 4 };

/** Reads the clue the way a player would and rebuilds the rule from the words alone. Returns [rules, wantsFewest]. */
function rulesOf(clue: string, colours: number): [Rule[], boolean] {
  const rules: Rule[] = [];
  let m: RegExpMatchArray | null;
  const on = (pattern: RegExp, add: (m: RegExpMatchArray) => Rule | Rule[]) => { if ((m = clue.match(pattern))) rules.push(...[add(m)].flat()); };
  on(/picking (\w+) CERTAIN/, m => { const x = at(m[1]); return (b, t) => b[x] === t; });
  on(/picking (\w+) IMPOSSIBLE/, m => { const x = at(m[1]); return b => b[x] === 0; });
  on(/at least (\d+) marbles/, m => (_, t) => t >= Number(m[1]));
  on(/exactly (\d+) marbles/, m => (_, t) => t === Number(m[1]));
  on(/Make (\w+) and (\w+) EQUALLY LIKELY\. Both must be possible/, m => { const [x, y] = [at(m[1]), at(m[2])]; return b => b[x] === b[y] && b[x] > 0; });
  on(/Make (\d+) in every (\d+) marbles (\w+)/, m => { const x = at(m[3]); return (b, t) => b[x] * Number(m[2]) === Number(m[1]) * t; });
  on(/Make (\w+) MORE LIKELY than (\w+), but keep \2 possible/, m => { const [x, y] = [at(m[1]), at(m[2])]; return b => b[x] > b[y] && b[y] > 0; });
  on(/(\w+) is the most likely colour and (\w+) is the least likely, but every colour is possible/, m => {
    const [x, z] = [at(m[1]), at(m[2])];
    return b => b.every((c, i) => c > 0 && (i === x || c < b[x]) && (i === z || c > b[z]));
  });
  on(/Give (\w+) an EVEN CHANCE \(1\/2\)\. Make (\w+) more likely than (\w+), but keep \3 possible/, m => {
    const [x, y, z] = [at(m[1]), at(m[2]), at(m[3])];
    return (b, t) => b[x] * 2 === t && b[y] > b[z] && b[z] > 0;
  });
  for (const f of clue.matchAll(/the chance of (\w+) (\d+)\/(\d+)/g)) { const x = at(f[1]); rules.push((b, t) => b[x] * Number(f[3]) === Number(f[2]) * t); }
  on(/The rest are (\w+)/, m => { at(m[1]); return () => true; });
  on(/Make (\w+) (twice|three times) as likely as (\w+), with (\w+) impossible\. (\w+) must be possible/, m => {
    const [y, x, z] = [at(m[1]), at(m[3]), at(m[4])];
    assert.equal(at(m[5]), x);
    return b => b[y] === TIMES[m[2]] * b[x] && b[z] === 0 && b[x] > 0;
  });
  on(/Make (\w+) more likely than not, but not certain/, m => { const x = at(m[1]); return (b, t) => b[x] * 2 > t && b[x] < t; });
  on(/Make (\w+) possible, but less likely than not/, m => { const x = at(m[1]); return (b, t) => b[x] > 0 && b[x] * 2 < t; });
  on(/Every colour must be possible, and (\w+) must be more likely than not/, m => { const x = at(m[1]); return (b, t) => b.every(c => c > 0) && b[x] * 2 > t; });
  on(/Make (\w+) (twice|three times|four times) as likely as (\w+), and \3 and (\w+) equally likely/, m => {
    const [x, y, z] = [at(m[1]), at(m[3]), at(m[4])];
    return b => b[x] === TIMES[m[2]] * b[y] && b[y] === b[z] && b[y] > 0;
  });
  on(/chance of NOT picking (\w+) (\d+)\/(\d+)\. Make (\w+) twice as likely as (\w+)/, m => {
    const [x, z, y] = [at(m[1]), at(m[4]), at(m[5])];
    return (b, t) => (t - b[x]) * Number(m[3]) === Number(m[2]) * t && b[z] === 2 * b[y] && b[y] > 0;
  });
  const spins = [...clue.matchAll(/Spinner (\w) lands on red (\d+) times? out of (\d+)/g)].map(s => Number(s[2]) / Number(s[3]));
  on(/same chance as on the spinner where red is (MORE|LESS) likely/, m => {
    const want = m[1] === "MORE" ? Math.max(...spins) : Math.min(...spins);
    return (b, t) => Math.abs(b[0] / t - want) < 1e-9;
  });
  on(/red is MORE likely than on spinner A but LESS likely than on spinner B/, () => (b, t) => b[0] / t > spins[0] + 1e-9 && b[0] / t < spins[1] - 1e-9);
  assert.ok(colours >= 2);
  return [rules, clue.includes("FEWEST")];
}

let checked = 0, fewestAnswers = 0;
for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 40; seed++) {
      const mission = makeChance(tier, round, mulberry32(seed * 389 + round * 23 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}: ${mission.clue}`;
      assert.ok(mission.colours === 2 || mission.colours === 3, where);
      assert.ok(mission.clue.length < 230, `clue must fit its panel: ${where}`);
      const [rules, fewest] = rulesOf(mission.clue, mission.colours);
      assert.ok(rules.length >= 1, `unrecognised clue: ${where}`);
      assert.equal(Boolean(mission.spinners), mission.clue.includes("Spinner"));
      for (const s of mission.spinners ?? []) assert.ok(s.red > 0 && s.red < s.of && s.of <= 10, where);

      const bags = allBags(mission.colours).filter(bag => bag.some(c => c > 0));
      let expected = bags.filter(bag => rules.every(rule => rule(bag, bag.reduce((s, c) => s + c, 0))));
      if (fewest) {
        const least = Math.min(...expected.map(bag => bag.reduce((s, c) => s + c, 0)));
        expected = expected.filter(bag => bag.reduce((s, c) => s + c, 0) === least);
        fewestAnswers++;
      }
      const accepted = bags.filter(bag => mission.check(bag).ok);
      // The checker accepts exactly the bags that fit the words of the clue: solvable, and nothing wrong slips through.
      assert.ok(expected.length >= 1, `no bag of up to ${BAG_MAX} marbles fits: ${where}`);
      assert.deepEqual(accepted, expected, where);
      assert.ok(accepted.length < bags.length);
      for (const bag of bags) assert.ok(mission.check(bag).msg.length > 15);
      assert.equal(mission.check(mission.colours === 2 ? [0, 0] : [0, 0, 0]).ok, false);
      checked++;
    }
  }
}
assert.ok(fewestAnswers >= 30);
console.log(`Chance Spinner: ${checked} missions checked against every possible bag.`);
