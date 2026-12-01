import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export const INKS = [
  { name: "red", hex: 0xe5484d },
  { name: "blue", hex: 0x3b82f6 },
  { name: "green", hex: 0x34b565 },
  { name: "yellow", hex: 0xf2c230 },
  { name: "purple", hex: 0xa55eea },
] as const;

/** Most drops one dropper can add. */
export const MAX_DROPS = 24;

export interface Potion {
  clue: string;
  /** Indexes into INKS, one per dropper. */
  inks: number[];
  /** The one mix that fits the recipe, one count per dropper. */
  target: number[];
  /** What fixes the size of the brew: "total", "gap" (first ink minus second), or the dropper whose amount is given. */
  pin: "total" | "gap" | number;
  why: string;
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const times = (xs: readonly number[], k: number) => xs.map(x => x * k);
const drops = (n: number) => `${n} drop${n === 1 ? "" : "s"}`;

export function checkBrew(potion: Potion, counts: readonly number[]): { ok: boolean; msg: string } {
  const { target, pin } = potion;
  const names = potion.inks.map(i => INKS[i].name);
  const total = sum(counts), goal = sum(target);
  if (!total) return { ok: false, msg: "The cauldron is empty. Squeeze in some drops first." };
  if (counts.every((c, i) => c === target[i])) return { ok: true, msg: potion.why };
  // Cross-multiplying compares the shares without fractions.
  const excess = counts.map((c, i) => c * goal - target[i] * total);
  if (excess.every(e => e === 0)) {
    const way = total < goal ? "Scale every colour up" : "Scale every colour down";
    if (pin === "total") return { ok: false, msg: `Right strength! But that is ${drops(total)} and the recipe needs ${goal}. ${way} together.` };
    if (pin === "gap") return { ok: false, msg: `Right strength! But ${names[0]} is ${counts[0] - counts[1]} ahead of ${names[1]}, and it must be ${target[0] - target[1]} ahead. ${way} together.` };
    return { ok: false, msg: `Right strength! But the recipe needs exactly ${target[pin]} ${names[pin]}, and you have ${counts[pin]}. ${way} together.` };
  }
  const over = excess.indexOf(Math.max(...excess)), under = excess.indexOf(Math.min(...excess));
  return { ok: false, msg: `Not the right strength: too much ${names[over]} and not enough ${names[under]} for this recipe.` };
}

const PAIRS_A = [[2, 1], [1, 2], [3, 1], [1, 3]];
const PAIRS_B = [[3, 2], [2, 3], [4, 1], [1, 4]];
const PAIRS_C = [[3, 5], [5, 3], [2, 5], [4, 3], [3, 4]];
const TRIPLES = [[1, 2, 3], [2, 1, 1], [1, 1, 2], [3, 2, 1], [2, 2, 1], [1, 3, 2], [2, 3, 1]];
const FRACTIONS: [number, number, string][] = [[1, 4, "One quarter"], [1, 3, "One third"], [1, 5, "One fifth"], [3, 4, "Three quarters"], [2, 3, "Two thirds"], [2, 5, "Two fifths"]];
/** Two named shares of a three-colour potion; the third colour gets the rest. */
const SHARES: [number, number, string, number, number, string, number[]][] = [
  [1, 2, "Half", 1, 3, "one third", [6, 12, 18]],
  [1, 2, "Half", 1, 4, "one quarter", [8, 12, 16, 20]],
  [1, 3, "One third", 1, 4, "one quarter", [12, 24]],
  [1, 2, "Half", 1, 5, "one fifth", [10, 20]],
  [1, 4, "One quarter", 1, 6, "one sixth", [12, 24]],
];

export function makePotion(tier: Tier, round: number, rng: Rng): Potion {
  const inks = shuffled(rng, [0, 1, 2, 3, 4]);
  const [A, B, C] = inks.map(i => INKS[i].name);
  const two = inks.slice(0, 2), three = inks.slice(0, 3);
  const forEvery = (a: number, b: number) => `${a} ${A} for every ${b} ${B}`;

  if (!tier) {
    if (round === 2 || round === 4 || round === 5) {
      let a = int(rng, 1, 4), b = int(rng, 1, 4);
      if (a === b) b = b % 4 + 1;
      if (round === 5) {
        a = int(rng, 1, 5);
        b = (a + int(rng, 1, 4) - 1) % 5 + 1;
        return { inks: two, target: [a, b], pin: "total", clue: `One batch is ${a * 2} ${A} and ${b * 2} ${B}. Brew HALF a batch.`, why: `Halving both colours keeps the strength: ${a * 2} and ${b * 2} become ${a} and ${b}.` };
      }
      const k = round === 2 ? 2 : 3;
      return { inks: two, target: [a * k, b * k], pin: "total", clue: `One batch is ${a} ${A} and ${b} ${B}. Brew ${k === 2 ? "a DOUBLE batch" : "THREE batches"}.`, why: `Multiply both colours by ${k}: ${a} and ${b} become ${a * k} and ${b * k}.` };
    }
    if (round === 6) {
      const [a, b] = pickOf(rng, [...PAIRS_B, [3, 4], [2, 5]]);
      const k = int(rng, 2, 3), pin = int(rng, 0, 1);
      return { inks: two, target: [a * k, b * k], pin, clue: `Recipe: ${forEvery(a, b)}. Use exactly ${[a, b][pin] * k} ${[A, B][pin]}.`, why: `${[a, b][pin] * k} ${[A, B][pin]} is ${k} lots of ${[a, b][pin]}, so the other colour needs ${k} lots too: ${[b, a][pin] * k}.` };
    }
    const [a, b] = pickOf(rng, round < 2 ? PAIRS_A : round === 3 ? PAIRS_B : PAIRS_C);
    const k = round === 0 ? int(rng, 2, 3) : round === 1 ? int(rng, 3, 4) : int(rng, 2, 3);
    return { inks: two, target: [a * k, b * k], pin: "total", clue: `Recipe: ${forEvery(a, b)}. Brew ${(a + b) * k} drops altogether.`, why: `One lot is ${a} + ${b} = ${a + b} drops. ${(a + b) * k} drops is ${k} lots: ${a * k} ${A} and ${b * k} ${B}.` };
  }

  switch (round) {
    case 0: {
      const r = pickOf(rng, TRIPLES), k = int(rng, 2, 3);
      return { inks: three, target: times(r, k), pin: "total", clue: `The ratio of ${A} to ${B} to ${C} is ${r.join(" : ")}. Brew ${sum(r) * k} drops altogether.`, why: `One lot is ${r.join(" + ")} = ${sum(r)} drops, and ${sum(r) * k} drops is ${k} lots.` };
    }
    case 1: {
      const [a, b] = pickOf(rng, [...PAIRS_B.slice(0, 2), [1, 2], [2, 1], [3, 4], [4, 3], [3, 1]]);
      const m = int(rng, 2, 4);
      const k = pickOf(rng, [2, 3, 4, 5].filter(x => x !== m && x % m !== 0 && (a + b) * x <= 24));
      return { inks: two, target: [a * k, b * k], pin: 1, clue: `One batch is ${a * m} ${A} and ${b * m} ${B}. Keep the same strength, but use exactly ${b * k} ${B}.`, why: `${a * m} : ${b * m} simplifies to ${a} : ${b}. ${b * k} ${B} is ${k} lots of ${b}, so ${A} is ${k} lots of ${a} = ${a * k}.` };
    }
    case 2: {
      const [a, b] = pickOf(rng, [...PAIRS_A, ...PAIRS_B.slice(0, 2), [3, 4], [4, 3]]);
      const m = int(rng, 3, 4), k = a + b < 5 ? 2 : int(rng, 1, 2);
      return { inks: two, target: [a * k, b * k], pin: "total", clue: `The ratio of ${A} to ${B} is ${a * m} : ${b * m}. Brew only ${(a + b) * k} drops altogether.`, why: `${a * m} : ${b * m} simplifies to ${a} : ${b} (divide both by ${m}). That is ${a + b} drops per lot, so ${k} lot${k > 1 ? "s" : ""}.` };
    }
    case 3: {
      const [n, d, words] = pickOf(rng, FRACTIONS);
      const total = d * int(rng, 2, Math.floor(24 / d) > 4 ? 4 : Math.floor(24 / d));
      const first = total / d * n;
      return { inks: two, target: [first, total - first], pin: "total", clue: `${words} of the potion must be ${A}. The rest is ${B}. Brew ${total} drops altogether.`, why: `${words} of ${total} is ${total} ÷ ${d}${n > 1 ? ` × ${n}` : ""} = ${first} ${A}. The other ${total - first} are ${B}.` };
    }
    case 4: {
      const percent = pickOf(rng, [10, 20, 25, 30, 40, 60, 75]);
      const total = percent % 10 ? pickOf(rng, [12, 16, 20, 24]) : pickOf(rng, [10, 20]);
      const first = total * percent / 100;
      return { inks: two, target: [first, total - first], pin: "total", clue: `${percent}% of the potion must be ${A}. The rest is ${B}. Brew ${total} drops altogether.`, why: `${percent}% of ${total} is ${first} ${A}, which leaves ${total - first} ${B}.` };
    }
    case 5: {
      const r = pickOf(rng, [...TRIPLES, [2, 3, 4], [3, 4, 1]]);
      const k = sum(r) * 3 <= 24 ? int(rng, 2, 3) : 2, pin = int(rng, 0, 2);
      return { inks: three, target: times(r, k), pin, clue: `The ratio of ${A} to ${B} to ${C} is ${r.join(" : ")}. Use exactly ${r[pin] * k} ${[A, B, C][pin]}.`, why: `${r[pin] * k} ${[A, B, C][pin]} is ${k} lots of ${r[pin]}, so every colour needs ${k} lots: ${times(r, k).join(", ")}.` };
    }
    case 6: {
      const [n1, d1, w1, n2, d2, w2, totals] = pickOf(rng, SHARES);
      const total = pickOf(rng, totals);
      const first = total * n1 / d1, second = total * n2 / d2;
      return { inks: three, target: [first, second, total - first - second], pin: "total", clue: `${w1} of the potion is ${A} and ${w2} is ${B}. The rest is ${C}. Brew ${total} drops altogether.`, why: `${w1} of ${total} is ${first} and ${w2} is ${second}. That leaves ${total - first - second} ${C}.` };
    }
    default: {
      const [a, b] = pickOf(rng, [[5, 3], [3, 1], [4, 1], [5, 2], [7, 4], [3, 2], [5, 4], [7, 5]]);
      const k = (a + b) * 3 <= 24 ? int(rng, 2, 3) : 2;
      return { inks: two, target: [a * k, b * k], pin: "gap", clue: `Recipe: ${forEvery(a, b)}. There must be exactly ${(a - b) * k} more ${A} drops than ${B} drops.`, why: `Each lot has ${a - b} more ${A} than ${B}. A gap of ${(a - b) * k} means ${k} lots: ${a * k} ${A} and ${b * k} ${B}.` };
    }
  }
}
