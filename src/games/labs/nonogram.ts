import { pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";

/** Picture Cross (nonogram). Pure rules: no Phaser, no DOM. */
export interface Nonogram {
  name: string;
  n: number;
  /** Row by row, true = filled. */
  cells: boolean[];
  rows: number[][];
  cols: number[][];
}

type Picture = [name: string, ...rows: string[]];

// Every picture is checked by tests/lab-nonogram.test.ts: it must be solvable by line logic alone.
const SMALL: Picture[] = [
  ["a heart", ".#.#.", "#####", "#####", ".###.", "..#.."],
  ["a house", "..#..", ".###.", "#####", "##.##", "##.##"],
  ["a tree", ".###.", "#####", ".###.", "..#..", "..#.."],
  ["a sailing boat", "..#..", "..##.", "..#..", "#####", ".###."],
  ["an arrow", "..#..", ".###.", "#.#.#", "..#..", "..#.."],
  ["an umbrella", ".###.", "#####", "..#..", "..#.#", "..###"],
  ["a cat", "#...#", "##.##", "#####", "#.#.#", ".###."],
  ["a mushroom", ".###.", "#####", "#####", "..#..", ".###."],
  ["a robot", ".###.", "#.#.#", "#####", ".#.#.", "##.##"],
  ["a rocket", "..#..", ".###.", ".###.", "#####", "#.#.#"],
  ["a T-shirt", "##.##", "#####", ".###.", ".###.", ".###."],
  ["a chair", "#....", "#....", "####.", "#..#.", "#..#."],
  ["a flag", "####.", "####.", "#....", "#....", "#...."],
  ["an anchor", ".###.", "..#..", "#.#.#", "#.#.#", ".###."],
  ["a bell", "..#..", ".###.", ".###.", "#####", "..#.."],
  ["a crown", "#.#.#", "#.#.#", "#####", "#####", "....."],
  ["a snake", "####.", "#....", "####.", "...#.", "####."],
  ["a gem", ".###.", "#####", ".###.", "..#..", "....."],
  ["a mug", "####.", "#..##", "#..##", "####.", "....."],
  ["a duck", ".##..", "###..", ".#..#", ".####", ".###."],
  ["a table", "#####", "#####", ".#.#.", ".#.#.", ".#.#."],
  ["a ladder", "#...#", "#####", "#...#", "#####", "#...#"],
];

const MEDIUM: Picture[] = [
  ["a heart", ".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
  ["a house", "...#...", "..###..", ".#####.", "#######", ".#...#.", ".#.#.#.", ".#####."],
  ["a pine tree", "..###..", ".#####.", "#######", ".#####.", "#######", "...#...", "..###.."],
  ["a sailing boat", "...#...", "..##...", ".###...", "####...", "...#...", "#######", ".#####."],
  ["a cat", "#.....#", "##...##", "#######", "#.###.#", "#######", ".##.##.", "..###.."],
  ["a mushroom", "..###..", ".#####.", "#.###.#", "#######", "..#.#..", "..#.#..", "..###.."],
  ["a fish", ".......", ".###..#", "#####.#", "#.#####", "#####.#", ".###..#", "......."],
  ["a robot", "..###..", "..#.#..", "#######", "#.###.#", "#.###.#", "..#.#..", ".##.##."],
  ["a teacup", ".#.#.#.", ".......", "######.", "#####.#", "######.", ".####..", "#######"],
  ["a duck", "..##...", ".#.##..", "#####..", "..##...", ".#####.", "#######", ".#####."],
  ["a star", "...#...", "...#...", "#######", ".#####.", "..###..", ".##.##.", "##...##"],
];

const LARGE: Picture[] = [
  ["a heart", ".##..##.", "########", "########", "########", ".######.", "..####..", "...##...", "........"],
  ["a house", "...##...", "..####..", ".######.", "########", ".######.", ".#.##.#.", ".#.##.#.", ".######."],
  ["a pine tree", "...##...", "..####..", ".######.", "..####..", ".######.", "########", "...##...", "..####.."],
  ["a sailing boat", "....#...", "...##...", "..###...", ".####...", "....#...", "########", ".######.", "..####.."],
  ["a cat", "#......#", "##....##", "########", "#.####.#", "########", "##.##.##", ".######.", "..####.."],
  ["a mushroom", "..####..", ".######.", "##.##.##", "########", "########", "...##...", "...##...", "..####.."],
  ["a fish", "........", ".####..#", "######.#", "#.######", "########", "######.#", ".####..#", "........"],
  ["a robot", ".#....#.", "..####..", ".#.##.#.", ".######.", "########", "#.####.#", "..#..#..", ".##..##."],
  ["a hot drink", ".#.#.#..", "..#.#...", "######..", "#######.", "######.#", "#######.", ".####...", "######.."],
  ["a ghost", "..####..", ".######.", "##.##.##", "##.##.##", "########", "########", "########", "#.#..#.#"],
  ["a space alien", "..#..#..", "...##...", ".######.", "##.##.##", "########", "#.####.#", "#.#..#.#", "..#..#.."],
];

export const PICTURES: readonly (readonly Picture[])[] = [SMALL, MEDIUM, LARGE];

/** Lengths of the filled runs in a line; an empty line gives [0]. */
export function runs(line: readonly boolean[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const on of line) {
    if (on) run++;
    else if (run) { out.push(run); run = 0; }
  }
  if (run) out.push(run);
  return out.length ? out : [0];
}

export const rowOf = (cells: readonly boolean[], n: number, r: number): boolean[] => cells.slice(r * n, r * n + n);
export const colOf = (cells: readonly boolean[], n: number, c: number): boolean[] => Array.from({ length: n }, (_, r) => cells[r * n + c]);

export function toNonogram([name, ...art]: Picture, mirror = false): Nonogram {
  const n = art.length;
  const cells = art.flatMap(row => [...(mirror ? [...row].reverse().join("") : row)].map(ch => ch === "#"));
  const lines = [...Array(n).keys()];
  return { name, n, cells, rows: lines.map(r => runs(rowOf(cells, n, r))), cols: lines.map(c => runs(colOf(cells, n, c))) };
}

/** One step of line logic: what is certain in a line, given what is known (-1 unknown, 0 empty, 1 filled). */
function settle(clue: readonly number[], known: number[]): boolean {
  const n = known.length;
  const canFill = Array<boolean>(n).fill(false), canEmpty = Array<boolean>(n).fill(false);
  const line = Array<number>(n).fill(0);
  const place = (k: number, start: number): void => {
    if (k === clue.length || clue[0] === 0) {
      for (let i = 0; i < n; i++) if (known[i] >= 0 && known[i] !== line[i]) return;
      line.forEach((v, i) => { if (v) canFill[i] = true; else canEmpty[i] = true; });
      return;
    }
    for (let s = start; s + clue[k] <= n; s++) {
      for (let i = s; i < s + clue[k]; i++) line[i] = 1;
      place(k + 1, s + clue[k] + 1);
      for (let i = s; i < s + clue[k]; i++) line[i] = 0;
    }
  };
  place(0, 0);
  let changed = false;
  for (let i = 0; i < n; i++) {
    if (known[i] >= 0 || canFill[i] === canEmpty[i]) continue;
    known[i] = canFill[i] ? 1 : 0;
    changed = true;
  }
  return changed;
}

/** Solves with line logic only (no guessing). Returns the number of sweeps it took, or 0 if it gets stuck. */
export function lineSolve(p: Pick<Nonogram, "n" | "rows" | "cols">): { sweeps: number; cells: number[] } {
  const { n } = p;
  const grid = Array<number>(n * n).fill(-1);
  for (let sweeps = 1; ; sweeps++) {
    let changed = false;
    for (let k = 0; k < n; k++) {
      const row = grid.slice(k * n, k * n + n);
      if (settle(p.rows[k], row)) { changed = true; row.forEach((v, i) => { grid[k * n + i] = v; }); }
      const col = Array.from({ length: n }, (_, r) => grid[r * n + k]);
      if (settle(p.cols[k], col)) { changed = true; col.forEach((v, r) => { grid[r * n + k] = v; }); }
    }
    if (!grid.includes(-1)) return { sweeps, cells: grid };
    if (!changed) return { sweeps: 0, cells: grid };
  }
}

/** Pictures of one size, gentlest first (fewest sweeps of line logic, then most squares filled). */
function ranked(bank: readonly Picture[]): Picture[] {
  const score = (pic: Picture): number => {
    const p = toNonogram(pic);
    return lineSolve(p).sweeps * 100 - p.cells.filter(Boolean).length;
  };
  return [...bank].sort((a, b) => score(a) - score(b));
}

const RANKED = PICTURES.map(ranked);

/** Easy: 5x5. Challenge: 7x7 for four missions, then 8x8. Each mission draws from its own slice, so a run never repeats. */
export function makeNonogram(tier: 0 | 1, round: number, rng: Rng): Nonogram {
  const bank = RANKED[tier ? (round < 4 ? 1 : 2) : 0];
  const slots = tier ? 4 : 8, slot = tier ? round % 4 : round;
  const from = Math.floor((slot * bank.length) / slots), to = Math.floor(((slot + 1) * bank.length) / slots);
  return toNonogram(pickOf(rng, bank.slice(from, to)), rng() < 0.5);
}
