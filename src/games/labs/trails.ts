import { int, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export interface Trails {
  size: number;
  /** The two dots of each colour, as cell indexes. */
  ends: [number, number][];
  /** One full answer: the cells of each colour's path, from its first dot to its second. */
  paths: number[][];
}

export function neighbours(cell: number, size: number): number[] {
  const x = cell % size, out: number[] = [];
  if (cell >= size) out.push(cell - size);
  if (x < size - 1) out.push(cell + 1);
  if (cell < size * (size - 1)) out.push(cell + size);
  if (x > 0) out.push(cell - 1);
  return out;
}

/**
 * Counts the ways to join every pair so that the paths never cross and every square is used, stopping at `limit`.
 * If the search outgrows `budget` steps it gives up and returns `limit` ("not proven unique").
 */
export function countTrails(size: number, ends: readonly (readonly number[])[], limit = 2, budget = Infinity): number {
  const cells = size * size, k = ends.length;
  const near = Array.from({ length: cells }, (_, i) => neighbours(i, size));
  const grid = new Int8Array(cells).fill(-1);
  const head = ends.map(e => e[0]), goal = ends.map(e => e[1]);
  const done = Array<boolean>(k).fill(false);
  ends.forEach((e, c) => { grid[e[0]] = c; grid[e[1]] = c; });
  let empty = cells - 2 * k, found = 0;
  /** A square an unfinished path could still step from or into. */
  const open = (cell: number): boolean => {
    const c = grid[cell];
    return c < 0 || (!done[c] && (head[c] === cell || goal[c] === cell));
  };
  const search = (): void => {
    if (--budget < 0) { found = limit; return; }
    for (let i = 0; i < cells; i++) {
      if (grid[i] >= 0) continue;
      let ways = 0;
      for (const j of near[i]) if (open(j)) ways++;
      if (ways < 2) return;
    }
    let best = -1, bestMoves: number[] = [];
    for (let c = 0; c < k; c++) {
      if (done[c]) continue;
      const moves = near[head[c]].filter(j => grid[j] < 0 || j === goal[c]);
      if (!moves.length || !near[goal[c]].some(j => grid[j] < 0 || j === head[c])) return;
      if (best < 0 || moves.length < bestMoves.length) { best = c; bestMoves = moves; }
    }
    if (best < 0) {
      if (!empty) found++;
      return;
    }
    const from = head[best];
    for (const to of bestMoves) {
      if (to === goal[best]) done[best] = true;
      else { grid[to] = best; empty--; }
      head[best] = to;
      search();
      head[best] = from;
      if (to === goal[best]) done[best] = false;
      else { grid[to] = -1; empty++; }
      if (found >= limit) return;
    }
  };
  search();
  return found;
}

/** True when `paths` (one list of cells per colour) joins every pair and covers the whole board without overlaps. */
export function trailsSolved(p: Pick<Trails, "size" | "ends">, paths: readonly (readonly number[])[]): boolean {
  const seen = new Set<number>();
  for (let c = 0; c < p.ends.length; c++) {
    const path = paths[c] ?? [];
    if (path.length < 2) return false;
    const [a, b] = [path[0], path[path.length - 1]];
    if (!(a === p.ends[c][0] && b === p.ends[c][1]) && !(a === p.ends[c][1] && b === p.ends[c][0])) return false;
    for (let i = 0; i < path.length; i++) {
      if (seen.has(path[i])) return false;
      seen.add(path[i]);
      if (i && !neighbours(path[i - 1], p.size).includes(path[i])) return false;
    }
  }
  return seen.size === p.size * p.size;
}

/**
 * Grows `colours` snake paths that cover the board: every square starts as its own path, then random path ends
 * join a neighbouring end (or steal its last square). A path never runs alongside itself, which is what makes
 * most of these boards have a single answer. Returns null when the weave gets stuck.
 */
function weave(size: number, colours: number, rng: Rng): number[][] | null {
  const cells = size * size;
  const paths: number[][] = Array.from({ length: cells }, (_, i) => [i]);
  const owner = Array.from({ length: cells }, (_, i) => i);
  const thin = (path: number[]): boolean => {
    const at = new Map(path.map((cell, i) => [cell, i]));
    return path.every((cell, i) => neighbours(cell, size).every(n => !at.has(n) || Math.abs(at.get(n)! - i) === 1));
  };
  let count = cells;
  for (let step = cells * 60; step > 0 && count > colours; step--) {
    const a = owner[Math.floor(rng() * cells)], pa = paths[a];
    if (rng() < 0.5) pa.reverse();
    const near = neighbours(pa[pa.length - 1], size);
    const next = near[Math.floor(rng() * near.length)], b = owner[next], pb = paths[b];
    if (b === a || (pb[0] !== next && pb[pb.length - 1] !== next)) continue;
    if (pb[0] !== next) pb.reverse();
    if (thin([...pa, ...pb])) {
      pb.forEach(cell => { owner[cell] = a; });
      pa.push(...pb);
      pb.length = 0;
      count--;
    } else if (pb.length > 3 && thin([...pa, next])) {
      pa.push(pb.shift()!);
      owner[next] = a;
    }
  }
  const made = paths.filter(path => path.length);
  return made.length === colours && made.every(path => path.length >= 3) ? made : null;
}

// [board size, colours] per round. Fewer colours on the same board means longer, twistier trails.
const PLAN: [number, number][][] = [
  [[5, 4], [5, 4], [5, 4], [5, 4], [5, 3], [5, 3], [5, 3], [5, 3]],
  [[6, 6], [6, 6], [6, 5], [6, 5], [7, 7], [7, 7], [7, 6], [7, 5]],
];

/** Solver-checked boards (one answer each) used when the random search runs out of tries. */
export const BANK: Record<string, number[][]> = {
  "5x4": [[17,18,13,14,9,4,3,2,1,0],[16,11,12],[15,10,5,6,7,8],[20,21,22,23,24,19]],
  "5x3": [[0,1,6,7,8,13,18,17,16],[2,3,4,9,14,19,24,23,22,21,20,15],[12,11,10,5]],
  "6x6": [[14,8,9],[15,16,10],[7,1,2,3,4,5,11,17,23,22,21,20],[26,27,28],[29,35,34,33,32,31,25,19,13],[0,6,12,18,24,30]],
  "6x5": [[0,1,2,3,4,5,11,17,23,22,21,20,14,13],[32,31,30,24,18,12,6,7,8,9],[10,16,15],[19,25,26,27,33,34],[28,29,35]],
  "7x7": [[15,14,7,0,1,2,3],[27,20,13,6,5,4,11,10,9,8],[29,22,21],[41,34,33,26,19,12],[28,35,36,37,38,31,24],[40,47,48],[30,23,16,17,18,25,32,39,46,45,44,43,42]],
  "7x6": [[20,13,12,11,18,25],[19,26,27],[7,14,21],[2,9,16,23,30,37,36],[40,39,38],[6,5,4,3,10,17,24,31,32,33,34,41,48,47,46,45,44,43,42,35,28,29,22,15,8,1,0]],
  "7x5": [[12,11,4,3,2,1,0],[5,6,13,20,19,18,17,10,9,8,7,14,21,28,35,42,43,44,45,46,39,40],[30,23,16,15],[22,29,36,37,38,31,24,25,26,27],[47,48,41,34,33,32]],
};

const fromPaths = (size: number, paths: number[][]): Trails =>
  ({ size, paths, ends: paths.map(p => [p[0], p[p.length - 1]] as [number, number]) });

/** Search steps allowed per uniqueness check, and boards tried, before falling back to the bank. */
const BUDGET = 1500, TRIES = 40;

export function makeTrails(tier: 0 | 1, round: number, rng: Rng): Trails {
  const [size, colours] = PLAN[tier][Math.min(round, 7)];
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const paths = weave(size, colours, rng);
    if (!paths) continue;
    const puzzle = fromPaths(size, paths);
    if (countTrails(size, puzzle.ends, 2, BUDGET) === 1) return puzzle;
  }
  // Spin and mirror the banked board so repeats are hard to spot.
  const turn = int(rng, 0, 7);
  const spin = (cell: number): number => {
    let x = cell % size, y = Math.floor(cell / size);
    if (turn & 1) x = size - 1 - x;
    if (turn & 2) y = size - 1 - y;
    if (turn & 4) [x, y] = [y, x];
    return y * size + x;
  };
  return fromPaths(size, shuffled(rng, BANK[`${size}x${colours}`]).map(path => path.map(spin)));
}
