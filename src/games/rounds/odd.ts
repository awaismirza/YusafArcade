import { ODD_EMOJI_POOLS, ODD_NUMBER_POOLS, ODD_WORD_POOLS } from "../../data/oddPools";
import { pickOf, shuffled, withCorrect } from "./rng";
import type { Rng } from "./types";

const prime = (n: number): boolean => {
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return n >= 2;
};

const numericRules: Record<string, (n: number) => boolean> = {
  "even numbers": n => n % 2 === 0,
  "odd numbers": n => n % 2 === 1,
  "prime numbers": prime,
  "numbers that are not prime": n => !prime(n),
  "multiples of 3": n => n % 3 === 0,
  "multiples of 5": n => n % 5 === 0,
  "multiples of 10": n => n % 10 === 0,
  "square numbers": n => Number.isInteger(Math.sqrt(n)),
};

/** Each case changes the detective's job: find an intruder, name a group, or complete one. */
export function oddMission(tier: 0 | 1, round: number, rng: Rng) {
  const kind = round <= 5 ? "intruder" : round <= 10 ? "label" : "recruit";
  const numbers = tier === 1 && round % 3 === 0;
  const pools = tier === 0 ? ODD_EMOJI_POOLS : numbers ? ODD_NUMBER_POOLS : ODD_WORD_POOLS;
  const [main, ...others] = shuffled(rng, pools);
  const [a, b, c, fourth] = shuffled(rng, main.items);
  // Numeric properties overlap; always exclude every member of the defining rule.
  const outside = numbers
    ? Array.from({ length: 29 }, (_, i) => String(i + 2)).filter(v => !numericRules[main.name](Number(v)))
    : others.map(p => pickOf(rng, p.items));
  let prompt: string, explain: string, answer: string, wrong: string[];
  if (kind === "intruder") {
    prompt = `Which one is outside the group of ${main.name}?`;
    answer = pickOf(rng, outside);
    wrong = [a, b, c];
    explain = `${a}, ${b} and ${c} are ${main.name}.`;
  } else if (kind === "label") {
    prompt = `Which label fits ${a}, ${b} and ${c}?`;
    answer = main.name;
    wrong = others.map(p => p.name);
    if (numbers) wrong = wrong.filter(name => [a, b, c].some(v => !numericRules[name](Number(v))));
    explain = `All three are ${main.name}.`;
  } else {
    prompt = `Add one more to the ${main.name}: ${a}, ${b}, ${c}`;
    answer = fourth;
    wrong = shuffled(rng, outside);
    explain = `${fourth} belongs with the ${main.name}.`;
  }
  const emoji = tier === 0 && kind !== "label";
  return { kind, prompt, explain, ...withCorrect(rng, answer, wrong), cols: emoji ? 4 : 2, w: emoji ? 190 : 380, fontSize: emoji ? 54 : 29 };
}
