import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export interface AreaTask {
  cols: number;
  rows: number;
  area: number;
  /** null when only the area matters. */
  perimeter: number | null;
  shape: "rect" | "any" | "notRect";
  blocked: number[];
  /** One shape that meets the brief (there may be others). */
  solution: number[];
}

export interface Measure { area: number; perimeter: number; connected: boolean; rect: boolean; w: number; h: number }

const around = (i: number, cols: number, rows: number): number[] => {
  const x = i % cols, y = Math.floor(i / cols), out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < cols - 1) out.push(i + 1);
  if (y > 0) out.push(i - cols);
  if (y < rows - 1) out.push(i + cols);
  return out;
};

/** Perimeter counts every square edge that has no chosen square on its other side. */
export function measure(cells: ReadonlySet<number>, cols: number, rows: number): Measure {
  let perimeter = 0, x0 = cols, x1 = -1, y0 = rows, y1 = -1;
  for (const i of cells) {
    perimeter += 4 - around(i, cols, rows).filter(n => cells.has(n)).length;
    x0 = Math.min(x0, i % cols); x1 = Math.max(x1, i % cols);
    y0 = Math.min(y0, Math.floor(i / cols)); y1 = Math.max(y1, Math.floor(i / cols));
  }
  const seen = new Set<number>([...cells].slice(0, 1));
  for (const i of seen) for (const n of around(i, cols, rows)) if (cells.has(n)) seen.add(n);
  const w = Math.max(0, x1 - x0 + 1), h = Math.max(0, y1 - y0 + 1);
  return { area: cells.size, perimeter, connected: seen.size === cells.size, rect: cells.size > 0 && w * h === cells.size, w, h };
}

export function judge(cells: ReadonlySet<number>, t: AreaTask): { ok: boolean; message: string } {
  const m = measure(cells, t.cols, t.rows);
  const no = (message: string) => ({ ok: false, message });
  if (!m.area) return no("Tap squares on the grid to build your shape first.");
  if ([...cells].some(i => t.blocked.includes(i))) return no("You cannot build on the rocks.");
  if (!m.connected) return no("Your squares are in separate pieces. They must all join edge to edge.");
  if (m.area !== t.area) {
    const d = t.area - m.area;
    return no(`Your area is ${m.area} square${m.area === 1 ? "" : "s"}, but the brief says ${t.area}. ${d > 0 ? `Add ${d}` : `Remove ${-d}`}.`);
  }
  if (t.shape === "rect" && !m.rect) return no("The area is right, but that is not a rectangle. All four sides must be straight.");
  if (t.shape === "notRect" && m.rect) return no("The area is right, but the brief says it must NOT be a rectangle.");
  if (t.perimeter !== null && m.perimeter !== t.perimeter) {
    return no(`Area is right! But the perimeter is ${m.perimeter}, not ${t.perimeter}. ${m.perimeter < t.perimeter ? "Stretch the shape out: fewer squares touching." : "Pack the squares closer together."}`);
  }
  const sums = m.rect ? `Area ${m.w} × ${m.h} = ${m.area}. Perimeter ${m.w} + ${m.h} + ${m.w} + ${m.h} = ${m.perimeter}.` : `${m.area} squares inside, ${m.perimeter} edges around the outside.`;
  return { ok: true, message: `Built to plan! ${sums}` };
}

type Dim = [number, number];
const EASY: Dim[][] = [
  [[2, 2], [2, 3], [3, 3]], [[2, 4], [3, 4], [2, 5]], [[3, 5], [4, 4], [4, 5]],
  [[2, 3], [2, 4], [3, 3]], [[2, 5], [3, 4], [3, 5]], [[2, 6], [3, 4]], [[4, 4], [2, 8], [3, 6]], [[4, 6], [3, 8], [4, 5], [5, 6]],
];
const BIG: Dim[] = [[3, 8], [4, 6], [5, 6], [4, 7], [2, 8], [3, 7]];

function grow(cols: number, rows: number, area: number, tree: boolean, rng: Rng): number[] | null {
  const cells = new Set([int(rng, 0, cols * rows - 1)]);
  while (cells.size < area) {
    const edge = new Set<number>();
    for (const i of cells) for (const n of around(i, cols, rows)) if (!cells.has(n)) edge.add(n);
    const ok = [...edge].filter(n => !tree || around(n, cols, rows).filter(a => cells.has(a)).length === 1);
    if (!ok.length) return null;
    cells.add(pickOf(rng, ok));
  }
  return [...cells];
}

/** A tall arm plus a short arm: never a rectangle, and no square touches more than two others. */
function elbow(cols: number, rows: number, area: number): number[] {
  const tall = Math.min(rows, area - 1);
  return [...Array.from({ length: tall }, (_, y) => y * cols), ...Array.from({ length: area - tall }, (_, x) => x + 1)];
}

export function makeArea(tier: Tier, round: number, rng: Rng): AreaTask {
  const small = tier === 0 && round < 3;
  const cols = small ? 6 : 8, rows = small ? 5 : 6;
  const isRect = (cells: number[]) => measure(new Set(cells), cols, rows).rect;
  const rectAt = ([h, w]: Dim): number[] => { // pairs are listed short side first, and the grid is wider than tall
    const x = int(rng, 0, cols - w), y = int(rng, 0, rows - h);
    return Array.from({ length: w * h }, (_, i) => (y + Math.floor(i / w)) * cols + x + (i % w));
  };
  let solution: number[], shape: AreaTask["shape"] = "rect", usePerimeter = true, rocks = 0;
  if (tier === 0) {
    solution = rectAt(pickOf(rng, EASY[round]));
    usePerimeter = round >= 3;
  } else if (round === 0 || round === 4) {
    solution = rectAt(pickOf(rng, BIG));
    rocks = round ? 7 : 0;
  } else if (round === 1) {
    solution = rectAt(pickOf(rng, [[3, 4], [2, 6], [3, 5], [4, 4]] as Dim[]));
    usePerimeter = false;
    rocks = 9;
  } else if (round === 7) {
    // A rectangle with a corner bitten off keeps its perimeter but loses area.
    const full = rectAt(pickOf(rng, [[3, 4], [4, 4], [4, 5], [3, 5]] as Dim[]));
    solution = full.slice(int(rng, 1, 2));
    shape = "notRect";
    rocks = 6;
  } else {
    const tree = round === 6;
    shape = round === 5 || tree ? "any" : "notRect";
    const area = round === 2 ? int(rng, 6, 8) : int(rng, 8, 10);
    let made: number[] | null = null;
    for (let tries = 0; tries < 60 && !made; tries++) {
      made = grow(cols, rows, area, tree, rng);
      if (made && shape === "notRect" && isRect(made)) made = null;
    }
    solution = made ?? elbow(cols, rows, area);
    rocks = round >= 5 ? 6 : 0;
  }
  const m = measure(new Set(solution), cols, rows);
  const free = Array.from({ length: cols * rows }, (_, i) => i).filter(i => !solution.includes(i));
  return { cols, rows, area: m.area, perimeter: usePerimeter ? m.perimeter : null, shape, blocked: shuffled(rng, free).slice(0, rocks), solution };
}
