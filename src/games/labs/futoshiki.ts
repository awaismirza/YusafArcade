import { shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

/** Sign between two neighbours: 0 none, 1 first < second, 2 first > second. */
export interface Futoshiki {
  n: number;
  solution: number[];
  /** 0 = empty. */
  givens: number[];
  /** right[i]: sign between cell i and i + 1. */
  right: number[];
  /** down[i]: sign between cell i and i + n. */
  down: number[];
}

type Signs = Pick<Futoshiki, "n" | "right" | "down">;

const signOk = (sign: number, a: number, b: number): boolean => !sign || !a || !b || (sign === 1 ? a < b : a > b);

/** Counts solutions of a grid (0 = empty), stopping at `limit`. If the search outgrows `budget` steps it gives up and returns `limit`. */
export function countSolutions(p: Signs, start: number[], limit = 2, budget = Infinity): number {
  const { n, right, down } = p;
  const grid = Array<number>(n * n).fill(0);
  const rowUsed = Array<number>(n).fill(0), colUsed = Array<number>(n).fill(0);
  const fits = (i: number, v: number): boolean => {
    const x = i % n, y = (i - x) / n;
    if ((rowUsed[y] | colUsed[x]) & (1 << v)) return false;
    return (x === 0 || signOk(right[i - 1], grid[i - 1], v)) && (x === n - 1 || signOk(right[i], v, grid[i + 1]))
      && (y === 0 || signOk(down[i - n], grid[i - n], v)) && (y === n - 1 || signOk(down[i], v, grid[i + n]));
  };
  const put = (i: number, v: number, old: number): void => {
    const x = i % n, y = (i - x) / n;
    rowUsed[y] ^= (1 << v) | (1 << old);
    colUsed[x] ^= (1 << v) | (1 << old);
    grid[i] = v;
  };
  for (let i = 0; i < grid.length; i++) {
    if (!start[i]) continue;
    if (!fits(i, start[i])) return 0;
    put(i, start[i], 0);
  }
  let found = 0;
  const search = (): void => {
    if (--budget < 0) { found = limit; return; }
    // Most constrained empty cell first.
    let best = -1, bestOptions: number[] = [];
    for (let i = 0; i < grid.length; i++) {
      if (grid[i]) continue;
      const options: number[] = [];
      for (let v = 1; v <= n; v++) if (fits(i, v)) options.push(v);
      if (best < 0 || options.length < bestOptions.length) { best = i; bestOptions = options; }
      if (!options.length) return;
    }
    if (best < 0) { found++; return; }
    for (const v of bestOptions) {
      put(best, v, 0);
      search();
      put(best, 0, v);
      if (found >= limit) return;
    }
  };
  search();
  return found;
}

/** Cells that break a rule right now: repeats in a row or column, or either side of a broken sign. */
export function conflicts(p: Signs, grid: number[]): Set<number> {
  const { n, right, down } = p;
  const bad = new Set<number>();
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i]) continue;
    const x = i % n, y = (i - x) / n;
    for (let k = 0; k < n; k++) {
      if ((k !== x && grid[y * n + k] === grid[i]) || (k !== y && grid[k * n + x] === grid[i])) bad.add(i);
    }
    if (x < n - 1 && !signOk(right[i], grid[i], grid[i + 1])) bad.add(i).add(i + 1);
    if (y < n - 1 && !signOk(down[i], grid[i], grid[i + n])) bad.add(i).add(i + n);
  }
  return bad;
}

export const isSolved = (p: Signs, grid: number[]): boolean => grid.every(Boolean) && conflicts(p, grid).size === 0;

// [givens kept, signs kept] per round. Fewer of each makes the deduction chains longer.
const KEEP: [number, number][][] = [
  [[6, 12], [6, 11], [5, 10], [5, 10], [4, 9], [4, 9], [3, 8], [3, 8]],
  [[4, 18], [3, 17], [3, 16], [2, 15], [2, 14], [1, 13], [1, 12], [0, 12]],
];

/** Search steps allowed per uniqueness check while stripping clues: keeps the generator quick on an iPad. */
const BUDGET = 400;

export function makeFutoshiki(tier: 0 | 1, round: number, rng: Rng): Futoshiki {
  const n = tier ? 5 : 4;
  const [keepGivens, keepSigns] = KEEP[tier][Math.min(round, 7)];
  const rows = shuffled(rng, [...Array(n).keys()]), cols = shuffled(rng, [...Array(n).keys()]);
  const names = shuffled(rng, [...Array(n).keys()]);
  const solution = Array.from({ length: n * n }, (_, i) => names[(rows[Math.floor(i / n)] + cols[i % n]) % n] + 1);
  const givens = [...solution];
  const right = solution.map((v, i) => (i % n < n - 1 ? (v < solution[i + 1] ? 1 : 2) : 0));
  const down = solution.map((v, i) => (i < n * (n - 1) ? (v < solution[i + n] ? 1 : 2) : 0));
  const puzzle = { n, solution, givens, right, down };
  const strip = (list: number[], keep: number): void => {
    let left = list.filter(Boolean).length;
    for (const i of shuffled(rng, [...list.keys()])) {
      if (left <= keep) break;
      const old = list[i];
      if (!old) continue;
      list[i] = 0;
      if (countSolutions(puzzle, givens, 2, BUDGET) === 1) left--;
      else list[i] = old;
    }
  };
  strip(givens, keepGivens);
  // Signs are stripped across both lists together so neither direction is favoured.
  const total = (): number => right.filter(Boolean).length + down.filter(Boolean).length;
  for (const k of shuffled(rng, [...Array(n * n * 2).keys()])) {
    if (total() <= keepSigns) break;
    const list = k < n * n ? right : down, i = k % (n * n), old = list[i];
    if (!old) continue;
    list[i] = 0;
    if (countSolutions(puzzle, givens, 2, BUDGET) !== 1) list[i] = old;
  }
  return puzzle;
}
