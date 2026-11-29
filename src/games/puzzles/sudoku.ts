import { shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export function candidates(grid: number[][], r: number, c: number): number[] {
  const n = grid.length, boxWidth = n / 2;
  const used = new Set([...grid[r], ...grid.map(row => row[c])]);
  const top = r - r % 2, left = c - c % boxWidth;
  for (let y = top; y < top + 2; y++) for (let x = left; x < left + boxWidth; x++) used.add(grid[y][x]);
  return Array.from({ length: n }, (_, i) => i + 1).filter(v => !used.has(v));
}

function solvesBySingles(board: number[][]): boolean {
  const grid = board.map(row => [...row]);
  let changed: boolean;
  do {
    changed = false;
    for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid.length; c++) {
      if (grid[r][c]) continue;
      const values = candidates(grid, r, c);
      if (values.length === 1) {
        grid[r][c] = values[0];
        changed = true;
      }
    }
  } while (changed);
  return grid.every(row => row.every(Boolean));
}

/** Removing a clue only when forced moves still solve the board guarantees a unique finish. */
export function sudokuBoard(n: number, stage: number, rng: Rng): number[][] {
  const digits = shuffled(rng, Array.from({ length: n }, (_, i) => i + 1));
  const board = digits.map((_, r) => digits.map((_, c) => digits[(r % 2 * n / 2 + Math.floor(r / 2) + c) % n]));
  const cells = shuffled(rng, Array.from({ length: n * n }, (_, i) => i));
  const target = n === 4 ? 4 + stage : 10 + stage * 2;
  let holes = 0;
  for (const cell of cells) {
    const r = Math.floor(cell / n), c = cell % n;
    const old = board[r][c];
    board[r][c] = 0;
    if (!solvesBySingles(board)) board[r][c] = old;
    else if (++holes === target) break;
  }
  return board;
}
