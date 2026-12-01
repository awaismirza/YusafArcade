import { shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

/** Lantern Flip (Lights Out). Pure rules: no Phaser, no DOM. */
export interface Lanterns {
  n: number;
  lit: boolean[];
  /** Broken lanterns still flip with their neighbours, but cannot be tapped. */
  broken: boolean[];
  /** Fewest taps that light everything. */
  best: number;
  /** Most taps allowed, or 0 for no limit. */
  limit: number;
}

/** The cell itself plus its orthogonal neighbours. */
export function flipSet(n: number, i: number): number[] {
  const x = i % n, y = Math.floor(i / n);
  const out = [i];
  if (x > 0) out.push(i - 1);
  if (x < n - 1) out.push(i + 1);
  if (y > 0) out.push(i - n);
  if (y < n - 1) out.push(i + n);
  return out;
}

export function tapLantern(lit: boolean[], n: number, i: number): void {
  for (const c of flipSet(n, i)) lit[c] = !lit[c];
}

const bits = (v: number): number => {
  let count = 0;
  for (; v; v &= v - 1) count++;
  return count;
};

/**
 * The shortest list of lanterns to tap so that every lantern is lit, or null if it cannot be done.
 * Gaussian elimination over GF(2), then a search of the (tiny) null space for the lightest answer.
 */
export function solveLanterns(lit: boolean[], broken: boolean[], n: number): number[] | null {
  const vars = lit.map((_, i) => i).filter(i => !broken[i]);
  const m = vars.length;
  const rows = lit.map((on, cell) => {
    let mask = on ? 0 : 1 << m;
    for (const c of flipSet(n, cell)) {
      const j = vars.indexOf(c);
      if (j >= 0) mask |= 1 << j;
    }
    return mask;
  });
  const pivots: number[] = [];
  for (let col = 0; col < m && pivots.length < rows.length; col++) {
    const r = pivots.length;
    const p = rows.findIndex((row, k) => k >= r && (row >> col) & 1);
    if (p < 0) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    for (let k = 0; k < rows.length; k++) if (k !== r && (rows[k] >> col) & 1) rows[k] ^= rows[r];
    pivots.push(col);
  }
  if (rows.slice(pivots.length).some(row => (row >> m) & 1)) return null;
  const free = [...Array(m).keys()].filter(col => !pivots.includes(col));
  let bestMask = -1;
  for (let pick = 0; pick < 1 << free.length; pick++) {
    let x = 0;
    free.forEach((col, j) => { if ((pick >> j) & 1) x |= 1 << col; });
    const freeMask = x;
    pivots.forEach((col, r) => {
      if ((((rows[r] >> m) & 1) ^ (bits(rows[r] & freeMask) & 1)) === 1) x |= 1 << col;
    });
    if (bestMask < 0 || bits(x) < bits(bestMask)) bestMask = x;
  }
  return vars.filter((_, j) => (bestMask >> j) & 1);
}

export function makeLanterns(tier: 0 | 1, round: number, rng: Rng): Lanterns {
  const n = tier ? 5 : round < 3 ? 3 : 4;
  const taps = tier ? 5 + round : round < 3 ? 2 + round : round;
  const brokenCount = tier && round >= 4 ? (round >= 6 ? 3 : 2) : 0;
  let pick: Lanterns | undefined;
  // A scramble can cancel itself out, so keep the one that needs the most taps.
  for (let attempt = 0; attempt < 60 && (!pick || pick.best < taps); attempt++) {
    const order = shuffled(rng, [...Array(n * n).keys()]);
    const broken = Array<boolean>(n * n).fill(false);
    order.slice(0, brokenCount).forEach(i => { broken[i] = true; });
    const lit = Array<boolean>(n * n).fill(true);
    order.slice(brokenCount, brokenCount + taps).forEach(i => tapLantern(lit, n, i));
    const best = solveLanterns(lit, broken, n)!.length;
    if (!pick || best > pick.best) pick = { n, lit, broken, best, limit: 0 };
  }
  const board = pick!;
  if (tier && round >= 3) board.limit = board.best + [3, 3, 2, 2, 1][round - 3];
  return board;
}
