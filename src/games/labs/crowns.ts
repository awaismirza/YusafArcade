import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

/** Crown Garden: one crown per row, column and coloured region, and no two crowns touching. Pure rules. */
export interface Crowns {
  n: number;
  /** Region number (0 to n - 1) of each cell, row by row. */
  region: number[];
  /** Column of the crown in each row. */
  solution: number[];
  /** Cells whose crown is placed for the player at the start. */
  given: number[];
}

/** Counts answers, stopping at `cap`. `first` receives the first answer found. */
export function countCrownSolutions(n: number, region: readonly number[], cap = 2, first?: number[]): number {
  let found = 0;
  const cols: number[] = [];
  const go = (row: number, usedCols: number, usedRegions: number): void => {
    if (row === n) {
      if (!found && first) first.splice(0, first.length, ...cols);
      found++;
      return;
    }
    for (let c = 0; c < n && found < cap; c++) {
      const r = region[row * n + c];
      if ((usedCols >> c) & 1 || (usedRegions >> r) & 1 || (row > 0 && Math.abs(cols[row - 1] - c) < 2)) continue;
      cols[row] = c;
      go(row + 1, usedCols | (1 << c), usedRegions | (1 << r));
    }
    cols.length = row;
  };
  go(0, 0, 0);
  return found;
}

/** Cells that break a rule: crowns that share a row, column or region, or that touch. */
export function crownConflicts(n: number, region: readonly number[], crowns: readonly number[]): Set<number> {
  const bad = new Set<number>();
  crowns.forEach((a, i) => crowns.slice(i + 1).forEach(b => {
    const dx = Math.abs((a % n) - (b % n)), dy = Math.abs(Math.floor(a / n) - Math.floor(b / n));
    if (dx === 0 || dy === 0 || (dx <= 1 && dy <= 1) || region[a] === region[b]) { bad.add(a); bad.add(b); }
  }));
  return bad;
}

const neighbours = (n: number, i: number): number[] => {
  const x = i % n, out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < n - 1) out.push(i + 1);
  if (i >= n) out.push(i - n);
  if (i < n * n - n) out.push(i + n);
  return out;
};

/** True if region `r` is still one piece when `skip` is taken out of it. */
function staysWhole(n: number, region: readonly number[], r: number, skip: number): boolean {
  const cells = region.map((v, i) => (v === r && i !== skip ? i : -1)).filter(i => i >= 0);
  const seen = new Set(cells.slice(0, 1));
  for (const c of seen) for (const m of neighbours(n, c)) if (m !== skip && region[m] === r) seen.add(m);
  return cells.length > 0 && seen.size === cells.length;
}

/** A random crown layout, grown into regions, then nudged at the borders until only one answer is left. */
function attempt(n: number, rng: Rng): Crowns | null {
  const solution: number[] = [];
  const place = (row: number): boolean => {
    if (row === n) return true;
    for (const c of shuffled(rng, [...Array(n).keys()])) {
      if (solution.includes(c) || (row > 0 && Math.abs(solution[row - 1] - c) < 2)) continue;
      solution[row] = c;
      if (place(row + 1)) return true;
      solution.length = row;
    }
    return false;
  };
  if (!place(0)) return null;
  const region = Array<number>(n * n).fill(-1);
  const seeds = solution.map((c, r) => r * n + c);
  seeds.forEach((cell, r) => { region[cell] = r; });
  for (let open = n * n - n; open > 0; open--) {
    const edge = region.flatMap((v, i) => (v < 0 && neighbours(n, i).some(m => region[m] >= 0) ? [i] : []));
    const cell = pickOf(rng, edge);
    region[cell] = region[pickOf(rng, neighbours(n, cell).filter(m => region[m] >= 0))];
  }
  let count = countCrownSolutions(n, region, 40);
  for (let step = 0; step < 240 && count > 1; step++) {
    const cell = int(rng, 0, n * n - 1);
    const from = region[cell];
    const others = neighbours(n, cell).map(m => region[m]).filter(r => r !== from);
    if (seeds.includes(cell) || !others.length || !staysWhole(n, region, from, cell)) continue;
    region[cell] = pickOf(rng, others);
    const next = countCrownSolutions(n, region, 40);
    if (next <= count) count = next;
    else region[cell] = from;
  }
  return count === 1 ? { n, region, solution, given: [] } : null;
}

// Known one-answer boards, used only if the generator runs out of tries (tests check them too).
export const FALLBACK_CROWNS: Record<number, string> = {
  5: "2111022111221332113324433",
  6: "332204132204332224533554555544555544",
  7: "0000001022211100022112222213224221156442116666666",
};

export function fallbackCrowns(n: number): Crowns {
  const region = [...FALLBACK_CROWNS[n]].map(Number);
  const solution: number[] = [];
  countCrownSolutions(n, region, 1, solution);
  return { n, region, solution, given: [] };
}

/** Easy: 5x5, with fewer starting crowns each mission. Challenge: 6x6, then 7x7 with no help. */
export function makeCrowns(tier: 0 | 1, round: number, rng: Rng): Crowns {
  const n = tier ? (round < 4 ? 6 : 7) : 5;
  const helpers = tier ? (round < 2 ? 1 : 0) : round < 2 ? 2 : round < 5 ? 1 : 0;
  let board: Crowns | null = null;
  for (let tries = 0; tries < 30 && !board; tries++) board = attempt(n, rng);
  board ??= fallbackCrowns(n);
  board.given = shuffled(rng, board.solution.map((c, r) => r * n + c)).slice(0, helpers);
  return board;
}
