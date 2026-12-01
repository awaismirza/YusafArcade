import { shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

/** v: upright mirror, h: flat mirror, d: diagonal from top-left, a: diagonal from top-right. */
export type Axis = "v" | "h" | "d" | "a";

export interface MirrorTask {
  n: number;
  axis: Axis;
  colours: 1 | 2;
  /** false: the pattern is left / top / below the diagonal. true: the other side. */
  flip: boolean;
  /** n × n cells, row by row. 0 empty, 1 or 2 a colour. Only the pattern side is filled. */
  given: number[];
}

export function reflect(i: number, n: number, axis: Axis): number {
  const c = i % n, r = Math.floor(i / n);
  if (axis === "v") return r * n + n - 1 - c;
  if (axis === "h") return (n - 1 - r) * n + c;
  if (axis === "d") return c * n + r;
  return (n - 1 - c) * n + n - 1 - r;
}

/** -1 pattern side, 0 on the mirror line itself, 1 the side the player paints. */
export function side(i: number, t: Pick<MirrorTask, "n" | "axis" | "flip">): number {
  const c = i % t.n, r = Math.floor(i / t.n), mid = (t.n - 1) / 2;
  const d = t.axis === "v" ? c - mid : t.axis === "h" ? r - mid : t.axis === "d" ? c - r : r + c - (t.n - 1);
  return Math.sign(d) * (t.flip ? -1 : 1);
}

export const expected = (t: MirrorTask): number[] => t.given.map((v, i) => v || t.given[reflect(i, t.n, t.axis)]);

/** wrong: painted cells that should be empty or another colour. missing: cells still to paint. */
export function judge(grid: readonly number[], t: MirrorTask): { wrong: number[]; missing: number } {
  const want = expected(t), wrong: number[] = [];
  let missing = 0;
  grid.forEach((v, i) => {
    if (side(i, t) !== 1 || v === want[i]) return;
    if (v) wrong.push(i); else missing++;
  });
  return { wrong, missing };
}

type Spec = [n: number, axis: Axis, colours: 1 | 2, tiles: number];
const SPECS: [Spec[], Spec[]] = [
  [[4, "v", 1, 3], [4, "v", 1, 5], [6, "v", 1, 5], [6, "v", 1, 7], [6, "v", 1, 9], [6, "v", 1, 11], [8, "v", 1, 10], [8, "v", 1, 13]],
  [[6, "h", 1, 8], [8, "v", 2, 10], [8, "h", 2, 12], [5, "d", 1, 6], [6, "d", 2, 8], [6, "a", 2, 9], [7, "d", 2, 12], [8, "a", 2, 15]],
];

export function makeMirror(tier: Tier, round: number, rng: Rng): MirrorTask {
  const [n, axis, colours, tiles] = SPECS[tier][round];
  const flip = tier === 1 && rng() < 0.5;
  const spots = shuffled(rng, Array.from({ length: n * n }, (_, i) => i).filter(i => side(i, { n, axis, flip }) === -1)).slice(0, tiles);
  const given = Array<number>(n * n).fill(0);
  // Alternating keeps both colours in play whenever there are two.
  spots.forEach((i, k) => { given[i] = colours === 2 && k % 2 ? 2 : 1; });
  return { n, axis, colours, flip, given };
}
