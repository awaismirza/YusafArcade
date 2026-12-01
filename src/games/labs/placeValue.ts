import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

/** A vault number shown on digit dials. `answer` holds one digit per dial, left to right; the last `decimals` dials sit after the point. */
export interface Vault {
  clue: string;
  decimals: number;
  answer: number[];
  why: string;
}

const NAMES = ["ten thousands", "thousands", "hundreds", "tens", "ones", "tenths", "hundredths"];
const UNIT = ["ten thousand", "thousand", "hundred", "ten", "one", "tenth", "hundredth"];

/** Name of the place a dial stands for ("hundreds", "tenths"...). */
export const placeName = (vault: Pick<Vault, "answer" | "decimals">, dial: number): string =>
  NAMES[4 - (vault.answer.length - vault.decimals - 1 - dial)];

/** Writes a whole number of smallest units as a number: fmt(4315) = "4,315", fmt(234, 2) = "2.34". */
export function fmt(units: number, decimals = 0): string {
  const s = String(units).padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals).replace(/\B(?=(\d{3})+$)/g, ",");
  return decimals ? `${whole}.${s.slice(-decimals)}` : whole;
}

export const dialValue = (digits: readonly number[]): number => digits.reduce((sum, d) => sum * 10 + d, 0);

export function checkVault(vault: Vault, digits: readonly number[]): { ok: boolean; hint: string } {
  const wrong = vault.answer.findIndex((d, i) => d !== digits[i]);
  if (wrong < 0) return { ok: true, hint: "" };
  const others = vault.answer.filter((d, i) => i > wrong && d !== digits[i]).length;
  return {
    ok: false,
    hint: `The ${placeName(vault, wrong)} dial is too ${digits[wrong] > vault.answer[wrong] ? "high" : "low"}.${others ? " Then check the dials to its right." : ""}`,
  };
}

function vault(clue: string, units: number, dials: number, decimals: number, why: string): Vault {
  return { clue, decimals, why, answer: String(units).padStart(dials, "0").split("").map(Number) };
}

/** "4 hundreds, 2 tens and 7 ones" from [count, place] pairs (place indexes NAMES). */
function parts(list: [number, number][]): string {
  const words = list.map(([count, place]) => `${count} ${count === 1 ? UNIT[place] : NAMES[place]}`);
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
}

/** Digits for the places `from`..4 (ones); `zero` is one place forced to 0. */
function places(rng: Rng, from: number, to = 4, zero = -1): [number, number][] {
  const list: [number, number][] = [];
  for (let place = from; place <= to; place++) list.push([place === zero ? 0 : int(rng, 1, 9), place]);
  return list;
}

const total = (list: [number, number][], decimals = 0): number => list.reduce((sum, [count, place]) => sum + count * 10 ** (4 + decimals - place), 0);

function permutations(xs: number[]): number[][] {
  if (xs.length < 2) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(rest => [x, ...rest]));
}

/** Every 4-digit number that uses each digit once (no leading zero). */
export const arrangements = (digits: number[]): number[] => permutations(digits).filter(p => p[0] !== 0).map(dialValue);

function digitPuzzle(rng: Rng, bounded: boolean): Vault {
  for (;;) {
    const digits = shuffled(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4);
    const largest = rng() < 0.5, even = rng() < 0.5;
    const bound = int(rng, 2, 8) * 1000;
    const below = rng() < 0.5;
    const fits = (n: number) => (n % 2 === 0) === even && (!bounded || (below ? n < bound : n > bound));
    const all = arrangements(digits);
    const good = all.filter(fits);
    const best = (list: number[]) => (largest ? Math.max(...list) : Math.min(...list));
    if (!good.length) continue;
    // The bound has to matter, or it is only noise.
    if (bounded && best(good) === best(all.filter(n => (n % 2 === 0) === even))) continue;
    const answer = best(good);
    const limit = bounded ? ` that is ${below ? "less" : "greater"} than ${fmt(bound)}` : "";
    return vault(
      `Use each of the digits ${digits.join(", ")} once. Make the ${largest ? "largest" : "smallest"} ${even ? "even" : "odd"} number${limit}.`,
      answer, 4, 0,
      `${even ? "Even" : "Odd"} numbers end in ${even ? "0, 2, 4, 6 or 8" : "1, 3, 5, 7 or 9"}; then the ${largest ? "biggest" : "smallest"} digits go in the biggest places.`,
    );
  }
}

function easy(round: number, rng: Rng): Vault {
  switch (round) {
    case 0: {
      const list = places(rng, 2);
      return vault(`The vault number has ${parts(list)}.`, total(list), 3, 0, "Each digit sits in its own place: hundreds, tens, ones.");
    }
    case 1: {
      const zero = int(rng, 3, 4);
      const list = places(rng, 2, 4, zero);
      return vault(`The vault number has ${parts(shuffled(rng, list.filter(p => p[0])))}.`, total(list), 3, 0, `No ${NAMES[zero]} were named, so that dial stays at 0.`);
    }
    case 2: {
      const list = places(rng, 2);
      return vault(`${list.map(([c, p]) => fmt(c * 10 ** (4 - p))).join(" + ")} = ?`, total(list), 3, 0, "Adding the parts puts each digit in its place.");
    }
    case 3: {
      const zero = int(rng, 2, 3);
      const list = places(rng, 1, 4, zero);
      return vault(`${shuffled(rng, list.filter(p => p[0])).map(([c, p]) => fmt(c * 10 ** (4 - p))).join(" + ")} = ?`, total(list), 4, 0, `There are no ${NAMES[zero]}, so a 0 holds that place.`);
    }
    case 4: {
      const n = int(rng, 1, 8) * 100 + pickOf(rng, [9, 9, int(rng, 3, 8)]) * 10 + int(rng, 1, 9);
      return vault(`The vault number is 10 more than ${n}.`, n + 10, 3, 0, n % 100 >= 90 ? "10 more than 9 tens makes a new hundred." : "10 more adds 1 to the tens digit.");
    }
    case 5: {
      const n = int(rng, 2, 9) * 1000 + pickOf(rng, [0, 0, int(rng, 1, 9)]) * 100 + int(rng, 10, 99);
      return vault(`The vault number is 100 less than ${fmt(n)}.`, n - 100, 4, 0, n % 1000 < 100 ? "With 0 hundreds, you must break up a thousand: 10 hundreds, take away 1." : "100 less takes 1 from the hundreds digit.");
    }
    case 6: {
      const zero = int(rng, 2, 4);
      const list = places(rng, 1, 4, zero);
      return vault(`The vault number has ${parts(shuffled(rng, list.filter(p => p[0])))}.`, total(list), 4, 0, `No ${NAMES[zero]} were named, so that dial stays at 0.`);
    }
    default: {
      if (rng() < 0.5) {
        const n = int(rng, 1, 9) * 1000 + int(rng, 1, 9) * 100 + int(rng, 1, 9);
        return vault(`The vault number is 10 less than ${fmt(n)}.`, n - 10, 4, 0, "With 0 tens, you must break up a hundred: 10 tens, take away 1.");
      }
      const n = int(rng, 1, 8) * 1000 + 900 + int(rng, 10, 99);
      return vault(`The vault number is 100 more than ${fmt(n)}.`, n + 100, 4, 0, "9 hundreds and 1 more hundred make a new thousand.");
    }
  }
}

function challenge(round: number, rng: Rng): Vault {
  switch (round) {
    case 0: {
      const th = int(rng, 1, 8), tens = int(rng, 11, 29), ones = int(rng, 1, 9);
      return vault(`The vault number has ${parts([[th, 1], [tens, 3], [ones, 4]])}.`, th * 1000 + tens * 10 + ones, 4, 0, `${tens} tens = ${tens * 10}: that is ${Math.floor(tens / 10)} hundred${tens >= 20 ? "s" : ""} and ${tens % 10} tens.`);
    }
    case 1: {
      const size = pickOf(rng, [10, 100]);
      const n = int(rng, 1100, 9899);
      const rounded = Math.round(n / size) * size;
      return vault(`Round ${fmt(n)} to the nearest ${size}.`, rounded, 4, 0, `${fmt(n)} lies between ${fmt(Math.floor(n / size) * size)} and ${fmt(Math.floor(n / size) * size + size)}, and is ${n % size === size / 2 ? "exactly halfway, so it rounds up" : `nearer ${fmt(rounded)}`}.`);
    }
    case 2: {
      const zero = int(rng, 4, 5);
      const list: [number, number][] = [[int(rng, 1, 9), 3], [zero === 4 ? 0 : int(rng, 1, 9), 4], [zero === 5 ? 0 : int(rng, 1, 9), 5], [int(rng, 1, 9), 6]];
      return vault(`The vault number has ${parts(shuffled(rng, list.filter(p => p[0])))}.`, total(list, 2), 4, 2, `Tenths and hundredths come after the decimal point, and 0 holds the empty ${NAMES[zero]} place.`);
    }
    case 3: return digitPuzzle(rng, false);
    case 4: {
      const th = int(rng, 1, 5), hundreds = int(rng, 11, 39), ones = int(rng, 11, 99);
      return vault(`The vault number has ${parts([[th, 1], [hundreds, 2], [ones, 4]])}.`, th * 1000 + hundreds * 100 + ones, 4, 0, `${hundreds} hundreds = ${fmt(hundreds * 100)} and ${ones} ones = ${Math.floor(ones / 10)} tens ${ones % 10} ones. Regroup, then add.`);
    }
    case 5: {
      const n = int(rng, 1, 8) * 10000 + 9000 + int(rng, 500, 999);
      return vault(`Round ${fmt(n)} to the nearest 1,000.`, Math.round(n / 1000) * 1000, 5, 0, `It is past the halfway point ${fmt(Math.floor(n / 1000) * 1000 + 500)}, so it rounds up and makes a new ten thousand.`);
    }
    case 6: {
      const kind = int(rng, 0, 2);
      if (kind === 0) {
        const tenths = int(rng, 11, 89), hundredths = int(rng, 1, 9);
        return vault(`The vault number has ${parts([[tenths, 5], [hundredths, 6]])}.`, tenths * 10 + hundredths, 3, 2, `${tenths} tenths = ${Math.floor(tenths / 10)} ones and ${tenths % 10} tenths, because 10 tenths make 1.`);
      }
      if (kind === 1) {
        const n = int(rng, 1, 8) * 100 + 90 + int(rng, 1, 9);
        return vault(`The vault number is 0.1 more than ${fmt(n, 2)}.`, n + 10, 3, 2, "9 tenths and 1 more tenth make a whole one.");
      }
      const n = int(rng, 1, 9) * 100 + int(rng, 1, 9) * 10;
      return vault(`The vault number is 0.01 less than ${fmt(n, 2)}.`, n - 1, 3, 2, `${fmt(n, 2)} has 0 hundredths, so break up a tenth: 10 hundredths, take away 1.`);
    }
    default: return digitPuzzle(rng, true);
  }
}

export const makeVault = (tier: Tier, round: number, rng: Rng): Vault => (tier ? challenge(round, rng) : easy(round, rng));
