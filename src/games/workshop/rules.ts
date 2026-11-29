import { int, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export type Tier = 0 | 1;
export const MISSIONS = 8;

export interface Weighing {
  parcels: string[];
  clue: string;
  target: number;
  weights: number[];
}

export function makeWeighing(tier: Tier, round: number, rng: Rng): Weighing {
  const mystery = tier === 1 || round >= 4;
  const unit = int(rng, 2, (tier ? 7 : 4) + Math.floor(round / 3));
  const count = tier && round >= 3 ? 2 : 1;
  const extra = round >= 2 ? int(rng, 1, tier ? 6 : 3) : 0;
  const target = unit * count + extra;
  const parcels = [...Array<string>(count).fill(mystery ? "?" : String(unit))];
  if (extra) parcels.push(String(extra));
  let clue = "Read the parcels. Match their total weight.";
  if (mystery) {
    clue = tier && round >= 5
      ? `A sealed parcel plus ${extra + 2} units weighs ${unit + extra + 2} units.`
      : `Two identical sealed parcels weigh ${unit * 2} units together.`;
  }
  // Splitting the target gives at least one reachable combination, even after shuffling.
  const a = int(rng, 1, Math.max(1, Math.floor(target / 2)));
  const weights = [a, target - a];
  if (tier && round >= 3 && target - a >= 2) {
    const b = int(rng, 1, target - a - 1);
    weights.splice(1, 1, b, target - a - b);
  }
  while (weights.length < (tier || round >= 2 ? 5 : 4)) weights.push(int(rng, 1, Math.max(1, target - 1)));
  return { parcels, clue, target, weights: shuffled(rng, weights) };
}

export const NOTES = ["C", "D", "E", "F", "G", "A", "B"] as const;
export const STAFF_POSITIONS = ["ledger line", "below staff", "line 1", "space 1", "line 2", "space 2", "line 3"] as const;
export const FREQUENCIES = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88];

const PHRASES = [
  [[0, 1, 2], [0, 1, 2, 1], [0, 1, 2, 1, 0], [0, 2, 1, 2, 0],
    [0, 1, 3, 2, 1], [0, 2, 3, 1, 0], [0, 2, 4, 3, 2, 0], [0, 3, 2, 4, 1, 0]],
  [[0, 2, 1, 3], [0, 2, 4, 2, 1], [0, 3, 1, 4, 2], [0, 2, 5, 4, 2],
    [0, 4, 1, 3, 5, 2], [0, 5, 2, 4, 1, 3], [0, 3, 6, 2, 5, 1, 0], [0, 5, 2, 6, 1, 4, 0]],
] as const;

/** Transpose and sometimes invert each original phrase, always staying within C4–B4. */
export function makeMelody(tier: Tier, round: number, rng: Rng): number[] {
  const contour = PHRASES[tier][round];
  const span = Math.max(...contour);
  const offset = int(rng, 0, NOTES.length - 1 - span);
  const descending = rng() < 0.5;
  return contour.map(n => offset + (descending ? span - n : n));
}

export interface Garden {
  cols: number;
  rows: number;
  source: number;
  lamps: number[];
  solved: number[];
  tiles: number[];
}

type Bed = [cols: number, rows: number, ...paths: number[][]];
// Each path connects adjacent plots. Extra paths branch from an existing plot to a new lamp.
const BEDS: [Bed[], Bed[]] = [
  [
    [3, 2, [0, 1, 2]],
    [3, 2, [0, 1, 4, 5]],
    [3, 2, [3, 0, 1, 2, 5]],
    [3, 3, [6, 3, 4, 1, 2]],
    [4, 3, [8, 4, 5, 1, 2, 6, 7]],
    [4, 3, [0, 4, 5, 6, 2, 3], [5, 9]],
    [4, 3, [4, 5, 1, 2, 6, 7], [6, 10, 11]],
    [4, 3, [0, 4, 8, 9, 5, 6, 2, 3], [6, 10, 11]],
  ],
  [
    [4, 3, [0, 1, 5, 6, 10, 11]],
    [4, 3, [8, 4, 5, 1, 2, 6, 7], [6, 10]],
    [4, 3, [0, 4, 8, 9, 5, 6, 2, 3], [6, 7, 11]],
    [5, 3, [10, 5, 6, 1, 2, 7, 8, 9], [8, 13, 14]],
    [5, 3, [0, 1, 6, 5, 10, 11, 12, 7, 2, 3, 4], [7, 8, 13, 14]],
    [5, 4, [0, 5, 6, 11, 12, 7, 8, 3, 4], [11, 16, 17], [8, 13, 14, 19]],
    [5, 4, [15, 10, 11, 6, 1, 2, 7, 8, 13, 14], [6, 5, 0], [13, 18, 19]],
    [5, 4, [0, 1, 6, 5, 10, 15, 16, 11, 12, 7, 2, 3, 4], [7, 8, 13, 18, 19], [13, 14, 9]],
  ],
];

export const PORTS = [1, 2, 4, 8] as const; // north, east, south, west
export const rotateTile = (ports: number): number => ((ports << 1) & 15) | (ports >> 3);

export function neighbour(index: number, direction: number, cols: number, rows: number): number {
  const x = index % cols + [0, 1, 0, -1][direction];
  const y = Math.floor(index / cols) + [-1, 0, 1, 0][direction];
  return x >= 0 && x < cols && y >= 0 && y < rows ? y * cols + x : -1;
}

export function poweredTiles(grid: Garden): Set<number> {
  const powered = new Set([grid.source]);
  for (const tile of powered) {
    PORTS.forEach((port, direction) => {
      if (!(grid.tiles[tile] & port)) return;
      const next = neighbour(tile, direction, grid.cols, grid.rows);
      if (next >= 0 && (grid.tiles[next] & PORTS[(direction + 2) % 4])) powered.add(next);
    });
  }
  return powered;
}

export function makeGarden(tier: Tier, round: number, rng: Rng): Garden {
  const [cols, rows, ...paths] = BEDS[tier][round];
  const flip = rng() < 0.5;
  const index = (i: number) => flip ? i - (i % cols) + cols - 1 - (i % cols) : i;
  const source = index(paths[0][0]);
  const lamps = paths.map(path => index(path[path.length - 1]));
  const solved = Array<number>(cols * rows).fill(0);
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = index(path[i - 1]), b = index(path[i]);
      const dir = PORTS.findIndex((_, d) => neighbour(a, d, cols, rows) === b);
      solved[a] |= PORTS[dir];
      solved[b] |= PORTS[(dir + 2) % 4];
    }
  }
  const tiles = solved.map((ports, i) => {
    if (!ports || i === source || lamps.includes(i)) return ports;
    let result = ports;
    for (let turns = int(rng, 0, 3); turns > 0; turns--) result = rotateTile(result);
    return result;
  });
  const garden = { cols, rows, source, lamps, solved, tiles };
  const powered = poweredTiles(garden);
  if (lamps.every(lamp => powered.has(lamp))) {
    const first = index(paths[0][1]);
    const input = PORTS.find((_, d) => neighbour(first, d, cols, rows) === source)!;
    while (tiles[first] & input) tiles[first] = rotateTile(tiles[first]);
  }
  return garden;
}
