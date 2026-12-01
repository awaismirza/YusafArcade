import { int, pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export interface Jugs {
  /** Litres each jug holds. */
  caps: number[];
  /** Litres in each jug at the start. */
  start: number[];
  /** Litres to measure into any one jug. */
  target: number;
  /** With a tap you may fill and empty jugs. Without one you may only pour between jugs. */
  tap: boolean;
  /** Fewest moves that work. */
  best: number;
  /** Most moves allowed, or 0 for no limit. */
  limit: number;
}

/** `from` -1 is the tap, `to` -1 is the drain. Returns the new amounts, or null when the move does nothing or is not allowed. */
export function pour(p: Pick<Jugs, "caps" | "tap">, amounts: readonly number[], from: number, to: number): number[] | null {
  const next = [...amounts];
  if (from < 0 && to < 0) return null;
  if (from < 0 || to < 0) {
    if (!p.tap) return null;
    if (from < 0) next[to] = p.caps[to];
    else next[from] = 0;
  } else {
    if (from === to) return null;
    const moved = Math.min(next[from], p.caps[to] - next[to]);
    next[from] -= moved;
    next[to] += moved;
  }
  return next.every((v, i) => v === amounts[i]) ? null : next;
}

/** Fewest moves until some jug holds exactly the target (breadth-first search), or -1 when it cannot be done. */
export function solveJugs(p: Pick<Jugs, "caps" | "tap" | "start" | "target">): number {
  if (p.start.includes(p.target)) return 0;
  const seen = new Set([p.start.join()]);
  let layer: number[][] = [p.start];
  for (let depth = 1; layer.length; depth++) {
    const next: number[][] = [];
    for (const amounts of layer) {
      for (let from = -1; from < p.caps.length; from++) {
        for (let to = -1; to < p.caps.length; to++) {
          const result = pour(p, amounts, from, to);
          if (!result || seen.has(result.join())) continue;
          if (result.includes(p.target)) return depth;
          seen.add(result.join());
          next.push(result);
        }
      }
    }
    layer = next;
  }
  return -1;
}

/** Solver-checked boards used if the random search runs dry: [caps, target] for each `want`. */
const SPARE: Record<number, [number[], number]> = { 4: [[3, 5], 1], 6: [[3, 5], 4], 7: [[3, 6, 11], 7], 8: [[3, 6, 13], 8], 9: [[3, 6, 14], 7] };

export function makeJugs(tier: 0 | 1, round: number, rng: Rng): Jugs {
  round = Math.min(round, 7);
  if (tier && round >= 5) {
    // No tap: the big jug starts full and must be split in half. The search space is tiny, so list every board.
    const [lo, hi] = [[7, 8], [8, 9], [9, 10]][round - 5];
    const fits: Jugs[] = [];
    for (let a = 2; a <= 9; a++) for (let b = a + 1; b <= 11; b++) for (let c = b + 1; c <= 16; c++) {
      if (c % 2 || a + b < c / 2) continue;
      const board = { caps: [a, b, c], start: [0, 0, c], target: c / 2, tap: false };
      const best = solveJugs(board);
      if (best >= lo && best <= hi) fits.push({ ...board, best, limit: best + 1 });
    }
    return pickOf(rng, fits);
  }
  const want = tier ? [7, 7, 8, 8, 9][round] : round < 4 ? 4 : 6;
  const slack = tier ? (round < 3 ? 2 : 1) : 0;
  const build = (caps: number[], target: number): Jugs | null => {
    const board = { caps, start: caps.map(() => 0), target, tap: true };
    return solveJugs(board) === want ? { ...board, best: want, limit: slack ? want + slack : 0 } : null;
  };
  for (let tries = 0; tries < 300; tries++) {
    const a = int(rng, tier ? 3 : 2, tier ? 9 : 4 + (round >> 1));
    const b = int(rng, a + 1, tier ? 13 : 9);
    const caps = tier ? [a, b, int(rng, b + 1, 15)] : [a, b];
    const target = int(rng, 1, caps[caps.length - 1] - 1);
    const made = caps.includes(target) ? null : build(caps, target);
    if (made) return made;
  }
  return build(...SPARE[want])!;
}
