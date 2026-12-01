import { int } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export interface Vault {
  slots: number;
  colours: number;
  repeats: boolean;
  /** Guesses the player gets. */
  guesses: number;
  secret: number[];
  /** Guesses already on the board. In clue missions they leave exactly one possible code. */
  clues: number[][];
}

/** [right colour in the right place, right colour in the wrong place]. */
export function score(secret: readonly number[], guess: readonly number[]): [number, number] {
  let exact = 0, shared = 0;
  const left: number[] = [], want: number[] = [];
  secret.forEach((gem, i) => {
    if (guess[i] === gem) exact++;
    else {
      left[gem] = (left[gem] ?? 0) + 1;
      want[guess[i]] = (want[guess[i]] ?? 0) + 1;
    }
  });
  want.forEach((n, gem) => { shared += Math.min(n ?? 0, left[gem] ?? 0); });
  return [exact, shared];
}

export function allCodes(v: Pick<Vault, "slots" | "colours" | "repeats">): number[][] {
  let codes: number[][] = [[]];
  for (let slot = 0; slot < v.slots; slot++) {
    codes = codes.flatMap(code => [...Array(v.colours).keys()].filter(gem => v.repeats || !code.includes(gem)).map(gem => [...code, gem]));
  }
  return codes;
}

/** Every code that would have given each clue the feedback it got. */
export function possibleCodes(v: Pick<Vault, "slots" | "colours" | "repeats" | "secret" | "clues">): number[][] {
  const marks = v.clues.map(clue => score(v.secret, clue).join());
  return allCodes(v).filter(code => v.clues.every((clue, i) => score(code, clue).join() === marks[i]));
}

// [slots, colours, repeats (0/1), guesses, clues] per round. Rounds with clues are pure deduction.
const PLAN: number[][][] = [
  [[3, 4, 0, 7, 0], [3, 4, 0, 7, 0], [3, 4, 0, 6, 0], [3, 5, 0, 7, 0], [3, 5, 0, 6, 0], [3, 4, 0, 2, 2], [3, 5, 0, 2, 3], [3, 5, 0, 1, 3]],
  [[4, 5, 1, 8, 0], [4, 5, 1, 8, 0], [4, 6, 1, 8, 0], [4, 6, 1, 8, 0], [4, 6, 1, 7, 0], [4, 5, 1, 3, 3], [4, 6, 1, 2, 3], [4, 6, 1, 1, 3]],
];

const mark = (secret: readonly number[], guess: readonly number[]): number => { const [a, b] = score(secret, guess); return a * 8 + b; };

export function makeVault(tier: 0 | 1, round: number, rng: Rng): Vault {
  const [slots, colours, repeats, guesses, clueCount] = PLAN[tier][Math.min(round, 7)];
  const base = { slots, colours, repeats: !!repeats, guesses };
  const codes = allCodes(base);
  for (let tries = 0; tries < 12; tries++) {
    const secret = codes[int(rng, 0, codes.length - 1)];
    if (!clueCount) return { ...base, secret, clues: [] };
    // Greedy: each clue is the sampled guess that rules out the most codes, until only the secret fits.
    let left = codes;
    const clues: number[][] = [];
    while (clues.length < clueCount) {
      let best: number[] | undefined, bestLeft = left;
      for (let sample = 0; sample < 30; sample++) {
        const guess = codes[int(rng, 0, codes.length - 1)], got = mark(secret, guess);
        // Skip giveaways: the code itself, or a guess with every gem in place bar one.
        if (got >= (slots - 1) * 8) continue;
        const after = left.filter(code => mark(code, guess) === got);
        // Keep at least two codes alive until the last clue so every clue is needed.
        if (after.length === 1 && clues.length < clueCount - 1) continue;
        if (!best || after.length < bestLeft.length) { best = guess; bestLeft = after; }
      }
      if (!best) break;
      clues.push(best);
      left = bestLeft;
    }
    if (left.length !== 1 || clues.length !== clueCount) continue;
    // Every clue must be needed: dropping any one has to let a second code through.
    const got = clues.map(clue => mark(secret, clue));
    if (clues.every((_, skip) => codes.filter(code => clues.every((clue, i) => i === skip || mark(code, clue) === got[i])).length > 1)) {
      return { ...base, secret, clues };
    }
  }
  // Known-good board: the same search from a fixed seed (the test proves every clue round finds one).
  let seed = 11 + tier * 100 + round;
  return makeVault(tier, round, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
}
