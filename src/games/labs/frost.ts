import { int, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export const ICE = 0, ROCK = 1, HOLE = 2, SNOW = 3;

export interface Frost {
  cols: number;
  rows: number;
  cells: number[];
  start: number;
  /** The fish. While a key is still on the board the fish is frozen in a block and stops you like a rock. */
  exit: number;
  /** Cell of the key, or -1 when the board has none. */
  key: number;
  /** Fewest slides that reach the fish. */
  best: number;
}

export interface FrostState { pos: number; hasKey: boolean }
export interface Slide extends FrostState { fell: boolean; won: boolean; moved: number }

/** Directions: 0 up, 1 right, 2 down, 3 left. */
export function slide(p: Omit<Frost, "best">, from: FrostState, dir: number): Slide {
  const dx = [0, 1, 0, -1][dir], dy = [-1, 0, 1, 0][dir];
  let x = from.pos % p.cols, y = Math.floor(from.pos / p.cols), hasKey = from.hasKey, moved = 0;
  for (;;) {
    const nx = x + dx, ny = y + dy, next = ny * p.cols + nx;
    if (nx < 0 || ny < 0 || nx >= p.cols || ny >= p.rows || p.cells[next] === ROCK) break;
    const open = p.key < 0 || hasKey;
    if (next === p.exit && !open) break;
    x = nx; y = ny; moved++;
    if (next === p.exit) return { pos: next, hasKey, fell: false, won: true, moved };
    if (p.cells[next] === HOLE) return { pos: next, hasKey, fell: true, won: false, moved };
    if (next === p.key) hasKey = true;
    if (p.cells[next] === SNOW) break;
  }
  return { pos: y * p.cols + x, hasKey, fell: false, won: false, moved };
}

/** Fewest slides from the start to the fish (breadth-first search), or -1 when it cannot be reached. */
export function solveFrost(p: Omit<Frost, "best">): number {
  const id = (s: FrostState): number => s.pos * 2 + Number(s.hasKey);
  const first = { pos: p.start, hasKey: false };
  const seen = new Set([id(first)]);
  let layer: FrostState[] = [first];
  for (let depth = 1; layer.length; depth++) {
    const next: FrostState[] = [];
    for (const state of layer) {
      for (let dir = 0; dir < 4; dir++) {
        const s = slide(p, state, dir);
        if (s.won) return depth;
        if (s.fell || !s.moved || seen.has(id(s))) continue;
        seen.add(id(s));
        next.push(s);
      }
    }
    layer = next;
  }
  return -1;
}

interface Plan { cols: number; rows: number; want: number; holes: number; snow: number; key: boolean }

function plan(tier: 0 | 1, round: number): Plan {
  if (!tier) return { cols: 7, rows: 6, want: 4 + Math.floor(round / 3), holes: 0, snow: 0, key: false };
  return {
    cols: round < 4 ? 9 : 10, rows: 7, want: [8, 8, 9, 9, 10, 10, 11, 12][round],
    holes: round >= 2 ? 2 + (round >> 2) : 0, snow: round >= 4 ? 2 : 0, key: round >= 6,
  };
}

function attempt(q: Plan, rng: Rng): Frost | null {
  const count = q.cols * q.rows;
  const order = shuffled(rng, [...Array(count).keys()]);
  const cells = Array<number>(count).fill(ICE);
  let used = 0;
  const take = (n: number, kind: number): void => { while (n-- > 0) cells[order[used++]] = kind; };
  take(Math.round(count * (0.13 + rng() * 0.07)), ROCK);
  take(q.holes, HOLE);
  take(q.snow, SNOW);
  const free = order.slice(used);
  const start = free[0];
  // Try a few places for the fish (and key); the solver decides which, if any, needs exactly `want` slides.
  for (let i = 0; i < 14; i++) {
    const exit = free[int(rng, 1, free.length - 1)];
    const key = q.key ? free[int(rng, 1, free.length - 1)] : -1;
    if (key === exit) continue;
    const board = { cols: q.cols, rows: q.rows, cells, start, exit, key };
    if (solveFrost(board) === q.want) return { ...board, best: q.want };
  }
  return null;
}

export function makeFrost(tier: 0 | 1, round: number, rng: Rng): Frost {
  const q = plan(tier, Math.min(round, 7));
  for (let tries = 0; tries < 400; tries++) {
    const board = attempt(q, rng);
    if (board) return board;
  }
  // Known-good board: the same search from a fixed seed (the test proves every round finds one).
  let seed = 7 + tier * 100 + round;
  return makeFrost(tier, round, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
}
