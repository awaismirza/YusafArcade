import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export const MARBLES = [
  { name: "red", hex: 0xe5484d },
  { name: "blue", hex: 0x3b82f6 },
  { name: "green", hex: 0x34b565 },
] as const;

/** Most marbles the bag can hold. */
export const BAG_MAX = 12;

/** A spinner that lands on red `red` times out of `of`. */
export interface Spinner { label: string; red: number; of: number }

export interface ChanceMission {
  clue: string;
  /** How many marble colours are offered (the first `colours` of MARBLES). */
  colours: number;
  spinners?: Spinner[];
  /** Validates the rule itself, so every bag that fits the clue is accepted. */
  check(bag: readonly number[]): { ok: boolean; msg: string };
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const size = (bag: readonly number[]) => bag.reduce((s, x) => s + x, 0);
const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const NAME = MARBLES.map(m => m.name);

/** "3 out of 12 (1/4)": a count as a chance, with the simplest fraction when that is different. */
export function chanceText(count: number, total: number): string {
  const g = gcd(count, total) || 1;
  return `${count} out of ${total}${g > 1 && count > 0 && count < total ? ` (${count / g}/${total / g})` : ""}`;
}

/** Every bag of up to BAG_MAX marbles in `colours` colours. */
export function allBags(colours: number): number[][] {
  const out: number[][] = [];
  const walk = (bag: number[], left: number) => {
    if (bag.length === colours) { out.push(bag); return; }
    for (let k = 0; k <= left; k++) walk([...bag, k], left - k);
  };
  walk([], BAG_MAX);
  return out;
}

/** One requirement of a clue: the test, and what to tell the player when it fails. */
type Cond = [test: (bag: readonly number[], total: number) => boolean, fail: (bag: readonly number[], total: number) => string];

const atLeast = (n: number): Cond => [(_, t) => t >= n, (_, t) => `That is only ${t} marble${t === 1 ? "" : "s"}. Use at least ${n}.`];
const exactly = (n: number): Cond => [(_, t) => t === n, (_, t) => `The bag holds ${t} marbles, but it must hold exactly ${n}.`];
const none = (x: number): Cond => [b => b[x] === 0, () => `There is a ${NAME[x]} marble in the bag, so ${NAME[x]} can still be picked.`];
const some = (x: number): Cond => [b => b[x] > 0, () => `${cap(NAME[x])} must be possible: the bag needs at least one ${NAME[x]} marble.`];
const only = (x: number): Cond => [(b, t) => b[x] === t, () => `Another colour is in the bag, so ${NAME[x]} is not certain.`];
const notOnly = (x: number): Cond => [(b, t) => b[x] < t, () => `Every marble is ${NAME[x]}, which makes ${NAME[x]} certain.`];
const equal = (x: number, y: number): Cond => [b => b[x] === b[y], b => `${cap(NAME[x])} has ${b[x]} and ${NAME[y]} has ${b[y]}. Equally likely means the same number of each.`];
const more = (x: number, y: number): Cond => [b => b[x] > b[y], b => `${cap(NAME[x])} has ${b[x]} and ${NAME[y]} has ${b[y]}. More likely means more marbles of that colour.`];
const timesAs = (y: number, k: number, x: number): Cond => [b => b[y] === k * b[x], b => `${cap(NAME[y])} has ${b[y]} and ${NAME[x]} has ${b[x]}. You need ${k} ${NAME[y]} for every 1 ${NAME[x]}.`];
const share = (x: number, n: number, d: number, words = `${n}/${d}`): Cond => [
  (b, t) => b[x] * d === n * t,
  (b, t) => `${cap(NAME[x])} is ${chanceText(b[x], t)}. That is ${b[x] * d > n * t ? "more" : "less"} than ${words}.`,
];
const above = (x: number, n: number, d: number, what: string): Cond => [(b, t) => b[x] * d > n * t, (b, t) => `${cap(NAME[x])} is ${chanceText(b[x], t)}. That is not more than ${what}.`];
const below = (x: number, n: number, d: number, what: string): Cond => [(b, t) => b[x] * d < n * t, (b, t) => `${cap(NAME[x])} is ${chanceText(b[x], t)}. That is not less than ${what}.`];

function mission(clue: string, colours: number, conds: Cond[], extra: Partial<ChanceMission> & { fewest?: boolean } = {}): ChanceMission {
  const passes = (bag: readonly number[]) => size(bag) > 0 && conds.every(c => c[0](bag, size(bag)));
  const least = extra.fewest ? Math.min(...allBags(colours).filter(passes).map(size)) : 0;
  return {
    clue, colours, spinners: extra.spinners,
    check(bag) {
      const total = size(bag);
      if (!total) return { ok: false, msg: "The bag is empty. Drop some marbles in first." };
      const failed = conds.find(c => !c[0](bag, total));
      if (failed) return { ok: false, msg: failed[1](bag, total) };
      if (least && total > least) return { ok: false, msg: `The rule works, but with ${total} marbles. It can be done with fewer.` };
      const chances = bag.map((count, i) => `${NAME[i]} ${chanceText(count, total)}`).slice(0, colours);
      return { ok: true, msg: `It works! ${cap(chances.join(", "))}.` };
    },
  };
}

const TIMES = ["", "", "twice", "three times", "four times"];
const PAIRS: [number, number, number, number][] = [[2, 3, 3, 5], [3, 4, 5, 8], [1, 2, 3, 7], [2, 5, 1, 3], [3, 8, 1, 4], [5, 6, 3, 4], [1, 3, 3, 10], [3, 5, 4, 7]];
const BETWEEN: [number, number, number, number][] = [[1, 2, 2, 3], [1, 3, 1, 2], [1, 4, 1, 3], [2, 3, 3, 4], [1, 2, 3, 5]];
const spin = (a: number, b: number, c: number, d: number): Spinner[] => [{ label: "A", red: a, of: b }, { label: "B", red: c, of: d }];
const spinText = (s: Spinner[]) => s.map(p => `Spinner ${p.label} lands on red ${p.red} time${p.red === 1 ? "" : "s"} out of ${p.of}.`).join(" ");

export function makeChance(tier: Tier, round: number, rng: Rng): ChanceMission {
  const two = shuffled(rng, [0, 1]);
  const [x, y, z] = shuffled(rng, [0, 1, 2]);
  const [X, Y, Z] = [NAME[x], NAME[y], NAME[z]];

  if (!tier) {
    switch (round) {
      case 0: return mission(`Make picking ${NAME[two[0]]} CERTAIN. Use at least 3 marbles.`, 2, [atLeast(3), only(two[0])]);
      case 1: return mission(`Make picking ${NAME[two[0]]} IMPOSSIBLE. Use at least 3 marbles.`, 2, [none(two[0]), atLeast(3)]);
      case 2: return mission(`Make ${X} and ${Y} EQUALLY LIKELY. Both must be possible.`, 3, [some(x), some(y), equal(x, y)]);
      case 3: case 5: {
        const [n, d] = pickOf(rng, round === 3 ? [[1, 2], [1, 3], [1, 4]] : [[2, 3], [3, 4], [2, 5], [3, 5]]);
        return mission(`Make ${n} in every ${d} marbles ${X}.`, 3, [share(x, n, d, `${n} in ${d}`)]);
      }
      case 4: return mission(`Make ${X} MORE LIKELY than ${Y}, but keep ${Y} possible.`, 3, [some(y), more(x, y)]);
      case 6: {
        const n = int(rng, 6, 9);
        return mission(`Use exactly ${n} marbles. ${cap(X)} is the most likely colour and ${Z} is the least likely, but every colour is possible.`, 3, [some(z), more(x, y), more(y, z), exactly(n)]);
      }
      default: return mission(`Give ${X} an EVEN CHANCE (1/2). Make ${Y} more likely than ${Z}, but keep ${Z} possible.`, 3, [some(z), more(y, z), share(x, 1, 2, "an even chance (1/2)")]);
    }
  }

  switch (round) {
    case 0: {
      const [n, d, total] = pickOf(rng, [[2, 5, 10], [3, 5, 10], [1, 5, 10], [3, 10, 10], [2, 3, 12], [1, 3, 12], [3, 4, 12], [1, 4, 12], [5, 6, 12], [1, 6, 12]].filter(p => p[1] !== p[2]));
      return mission(`Make the chance of ${X} ${n}/${d}, using exactly ${total} marbles.`, 3, [exactly(total), share(x, n, d)]);
    }
    case 1: {
      const k = int(rng, 2, 3);
      return mission(`Make ${Y} ${TIMES[k]} as likely as ${X}, with ${Z} impossible. ${cap(X)} must be possible.`, 3, [none(z), some(x), timesAs(y, k, x)]);
    }
    case 2: {
      const kind = int(rng, 0, 2);
      if (kind === 0) return mission(`Make ${X} more likely than not, but not certain. Use the FEWEST marbles you can.`, 3, [above(x, 1, 2, "half"), notOnly(x)], { fewest: true });
      if (kind === 1) return mission(`Make ${X} possible, but less likely than not. Use the FEWEST marbles you can.`, 3, [some(x), below(x, 1, 2, "half")], { fewest: true });
      return mission(`Every colour must be possible, and ${X} must be more likely than not. Use the FEWEST marbles you can.`, 3, [some(y), some(z), above(x, 1, 2, "half")], { fewest: true });
    }
    case 3: {
      const [a, b, c, d] = pickOf(rng, PAIRS);
      const spinners = rng() < 0.5 ? spin(a, b, c, d) : spin(c, d, a, b);
      const wantMore = rng() < 0.5;
      const [n, of] = (a * d > c * b) === wantMore ? [a, b] : [c, d];
      return mission(`${spinText(spinners)} Fill the bag so red has the same chance as on the spinner where red is ${wantMore ? "MORE" : "LESS"} likely.`, 2, [share(0, n, of)], { spinners });
    }
    case 4: {
      const [n1, d1, n2, d2] = pickOf(rng, [[1, 2, 1, 3], [1, 2, 1, 4], [1, 3, 1, 4], [2, 3, 1, 4], [1, 4, 1, 6], [1, 3, 1, 2], [1, 6, 2, 3]]);
      return mission(`Make the chance of ${X} ${n1}/${d1} and the chance of ${Y} ${n2}/${d2}. The rest are ${Z}.`, 3, [share(x, n1, d1), share(y, n2, d2)]);
    }
    case 5: {
      const [k, total] = pickOf(rng, [[3, 10], [2, 8], [2, 12], [4, 12], [4, 6], [3, 5]]);
      return mission(`Make ${X} ${TIMES[k]} as likely as ${Y}, and ${Y} and ${Z} equally likely. Use exactly ${total} marbles.`, 3, [some(y), timesAs(x, k, y), equal(y, z), exactly(total)]);
    }
    case 6: {
      const [n, d] = pickOf(rng, [[3, 4], [2, 3], [1, 2], [3, 5]]);
      return mission(`Make the chance of NOT picking ${X} ${n}/${d}. Make ${Z} twice as likely as ${Y}.`, 3, [share(x, d - n, d, `${d - n}/${d} (because NOT ${X} is ${n}/${d})`), some(y), timesAs(z, 2, y)]);
    }
    default: {
      const [a, b, c, d] = pickOf(rng, BETWEEN);
      const spinners = spin(a, b, c, d);
      return mission(`${spinText(spinners)} Fill the bag so red is MORE likely than on spinner A but LESS likely than on spinner B.`, 2, [above(0, a, b, `spinner A's ${a}/${b}`), below(0, c, d, `spinner B's ${c}/${d}`)], { spinners });
    }
  }
}
