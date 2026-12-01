import { int, pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";

/** Island Bridges (Hashiwokakero). Pure rules: no Phaser, no DOM. */
export interface Island { x: number; y: number; need: number }
/** Two islands in line with only water between them. `cells` are the water squares (y * w + x). */
export interface Edge { a: number; b: number; horizontal: boolean; cells: number[] }
export interface Bridges {
  w: number;
  h: number;
  islands: Island[];
  edges: Edge[];
  /** Bridges on each edge (0, 1 or 2) in one valid answer. */
  solution: number[];
}

export function edgesOf(w: number, islands: readonly { x: number; y: number }[]): Edge[] {
  const edges: Edge[] = [];
  islands.forEach((from, a) => {
    for (const horizontal of [true, false]) {
      let b = -1;
      islands.forEach((to, j) => {
        const ahead = horizontal ? to.y === from.y && to.x > from.x : to.x === from.x && to.y > from.y;
        if (ahead && (b < 0 || to.x + to.y < islands[b].x + islands[b].y)) b = j;
      });
      if (b < 0) continue;
      const cells: number[] = [];
      if (horizontal) for (let x = from.x + 1; x < islands[b].x; x++) cells.push(from.y * w + x);
      else for (let y = from.y + 1; y < islands[b].y; y++) cells.push(y * w + from.x);
      edges.push({ a, b, horizontal, cells });
    }
  });
  return edges;
}

export const crosses = (e: Edge, f: Edge): boolean => e.horizontal !== f.horizontal && e.cells.some(c => f.cells.includes(c));

/** True when a bridge on edge `k` would cross a bridge that is already built. */
export function crossBlocked(edges: readonly Edge[], built: readonly number[], k: number): boolean {
  return edges.some((f, j) => built[j] > 0 && crosses(edges[k], f));
}

export const bridgeCount = (edges: readonly Edge[], built: readonly number[], island: number): number =>
  edges.reduce((sum, e, k) => sum + (e.a === island || e.b === island ? built[k] : 0), 0);

export function allJoined(count: number, edges: readonly Edge[], built: readonly number[]): boolean {
  const seen = new Set([0]);
  for (const i of seen) {
    edges.forEach((e, k) => {
      if (!built[k]) return;
      if (e.a === i) seen.add(e.b);
      if (e.b === i) seen.add(e.a);
    });
  }
  return seen.size === count;
}

export function bridgesSolved(p: Bridges, built: readonly number[]): boolean {
  return p.islands.every((island, i) => bridgeCount(p.edges, built, i) === island.need) && allJoined(p.islands.length, p.edges, built);
}

/** Counts answers, stopping at `cap`. A search that runs too long also reports `cap` (treated as "not unique"). */
export function countBridgeSolutions(p: Pick<Bridges, "islands" | "edges">, cap = 2): number {
  const { islands, edges } = p;
  const need = islands.map(i => i.need);
  const left = islands.map((_, i) => edges.filter(e => e.a === i || e.b === i).length);
  const crossers = edges.map((e, k) => edges.map((f, j) => (j < k && crosses(e, f) ? j : -1)).filter(j => j >= 0));
  const built = Array<number>(edges.length).fill(0);
  let found = 0, nodes = 0;
  const go = (k: number): void => {
    if (++nodes > 60000) { found = cap; return; }
    if (k === edges.length) {
      if (need.every(v => v === 0) && allJoined(islands.length, edges, built)) found++;
      return;
    }
    const { a, b } = edges[k];
    const max = crossers[k].some(j => built[j] > 0) ? 0 : Math.min(2, need[a], need[b]);
    left[a]--; left[b]--;
    for (let v = 0; v <= max && found < cap; v++) {
      if (need[a] - v > 2 * left[a] || need[b] - v > 2 * left[b]) continue;
      need[a] -= v; need[b] -= v; built[k] = v;
      go(k + 1);
      need[a] += v; need[b] += v; built[k] = 0;
    }
    left[a]++; left[b]++;
  };
  go(0);
  return Math.min(found, cap);
}

const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** Grows a random connected set of islands and bridges, then reads the island numbers off it. */
function grow(w: number, h: number, target: number, rng: Rng): Bridges | null {
  const used = Array<number>(w * h).fill(0); // 1 island, 2 bridge
  const islands: { x: number; y: number }[] = [{ x: int(rng, 0, w - 1), y: int(rng, 0, h - 1) }];
  used[islands[0].y * w + islands[0].x] = 1;
  const laid = new Map<string, number>();
  const islandAt = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && used[y * w + x] === 1;
  for (let tries = 0; islands.length < target && tries < 300; tries++) {
    const from = int(rng, 0, islands.length - 1);
    const [dx, dy] = pickOf(rng, STEP);
    const len = int(rng, 2, 4);
    const x = islands[from].x + dx * len, y = islands[from].y + dy * len;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    let clear = !STEP.some(([sx, sy]) => islandAt(x + sx, y + sy));
    for (let s = 1; s <= len && clear; s++) clear = used[(islands[from].y + dy * s) * w + islands[from].x + dx * s] === 0;
    if (!clear) continue;
    for (let s = 1; s < len; s++) used[(islands[from].y + dy * s) * w + islands[from].x + dx * s] = 2;
    used[y * w + x] = 1;
    laid.set(`${from}-${islands.length}`, int(rng, 1, 2));
    islands.push({ x, y });
  }
  if (islands.length < target) return null;
  const edges = edgesOf(w, islands);
  // A few extra bridges make loops, so the answer is not just a tree.
  edges.forEach(e => {
    if (laid.has(`${e.a}-${e.b}`) || laid.has(`${e.b}-${e.a}`) || e.cells.some(c => used[c]) || rng() > 0.35) return;
    e.cells.forEach(c => { used[c] = 2; });
    laid.set(`${e.a}-${e.b}`, int(rng, 1, 2));
  });
  const solution = edges.map(e => laid.get(`${e.a}-${e.b}`) ?? laid.get(`${e.b}-${e.a}`) ?? 0);
  // Trim empty water off the sides so the islands fill the board. Edge order depends only on island order.
  const minX = Math.min(...islands.map(i => i.x)), minY = Math.min(...islands.map(i => i.y));
  const moved = islands.map(i => ({ x: i.x - minX, y: i.y - minY }));
  const width = Math.max(...moved.map(i => i.x)) + 1, height = Math.max(...moved.map(i => i.y)) + 1;
  const trimmed = edgesOf(width, moved);
  const numbered = moved.map((island, i) => ({ ...island, need: bridgeCount(trimmed, solution, i) }));
  return { w: width, h: height, islands: numbered, edges: trimmed, solution };
}

/** A small hand-checked board with one answer, used only if the generator runs out of tries. */
export function fallbackBridges(): Bridges {
  const spots = [[0, 0], [3, 0], [6, 0], [0, 3], [3, 3], [0, 6], [6, 6], [3, 6]].map(([x, y]) => ({ x, y }));
  const edges = edgesOf(7, spots);
  const want: Record<string, number> = { "0-1": 2, "1-2": 1, "0-3": 2, "1-4": 2, "3-4": 1, "3-5": 2, "2-6": 1, "5-7": 2, "7-6": 2 };
  const solution = edges.map(e => want[`${e.a}-${e.b}`] ?? 0);
  return { w: 7, h: 7, islands: spots.map((s, i) => ({ ...s, need: bridgeCount(edges, solution, i) })), edges, solution };
}

export function makeBridges(tier: 0 | 1, round: number, rng: Rng): Bridges {
  const w = tier ? (round < 4 ? 7 : 9) : round < 3 ? 5 : 6;
  const h = tier ? 7 : w;
  const target = tier ? 8 + round - (round >= 4 ? 1 : 0) : 4 + Math.ceil(round / 2);
  for (let attempt = 0; attempt < 120; attempt++) {
    const p = grow(w, h, target, rng);
    if (p && (!tier || countBridgeSolutions(p) === 1)) return p;
  }
  return fallbackBridges();
}
