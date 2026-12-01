/**
 * Mini Golf World: three courses of holes as data. Pure: no three.js, no DOM.
 * Units: the hole lies in the x/y plane (y runs towards the bottom of the screen). Every coordinate is on a 0.5 grid.
 */
import { Rect } from "../kit/math";

export type Mover =
  | { kind: "slide"; x: number; y: number; w: number; h: number; dx: number; dy: number; amp: number; period: number }
  | { kind: "spin"; x: number; y: number; len: number; width: number; period: number };
export type Pipe = { a: { x: number; y: number }; b: { x: number; y: number }; out: number };
export type Slope = Rect & { ax: number; ay: number };
export type Hole = {
  name: string;
  par: number;
  tee: { x: number; y: number };
  cup: { x: number; y: number };
  /** Ground you can play on: the union of these rectangles. Its outline becomes the walls. */
  fairway: Rect[];
  bumpers: { x: number; y: number; r: number }[];
  slopes: Slope[];
  sand: Rect[];
  /** Slippery ground: the ball barely slows down. */
  ice: Rect[];
  water: Rect[];
  /** One-way teleport pipes: a ball that rolls over `a` shoots out of `b` heading along `out` (radians, hole space). */
  pipes: Pipe[];
  movers: Mover[];
  /** Extra solid blocks inside the fairway. */
  blocks: Rect[];
};

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const base = { bumpers: [], slopes: [], sand: [], ice: [], water: [], pipes: [], movers: [], blocks: [] };
const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;
const LEFT = Math.PI;

export const HOLES: Hole[] = [
  { ...base, name: "First Putt", par: 2, tee: { x: 1.5, y: 9 }, cup: { x: 1.5, y: 1.5 }, fairway: [R(0, 0, 3, 10.5)] },
  { ...base, name: "Dogleg", par: 3, tee: { x: 1.5, y: 10.5 }, cup: { x: 8.5, y: 1.5 }, fairway: [R(0, 0, 3, 12), R(0, 0, 10, 3)] },
  {
    ...base,
    name: "Bumper Alley",
    par: 3,
    tee: { x: 2.5, y: 11 },
    cup: { x: 2.5, y: 1 },
    fairway: [R(0, 0, 5, 12)],
    bumpers: [
      { x: 1.2, y: 6, r: 0.45 },
      { x: 3.8, y: 6, r: 0.45 },
      { x: 2.5, y: 4, r: 0.45 },
      { x: 2.5, y: 8, r: 0.45 },
    ],
  },
  {
    ...base,
    name: "Windmill",
    par: 3,
    tee: { x: 2, y: 11 },
    cup: { x: 2, y: 1.5 },
    fairway: [R(0, 0, 4, 12)],
    movers: [{ kind: "spin", x: 2, y: 6, len: 1.6, width: 0.26, period: 4 }],
  },
  {
    ...base,
    name: "Hill Climb",
    par: 3,
    tee: { x: 2, y: 11 },
    cup: { x: 2, y: 1.5 },
    fairway: [R(0, 0, 4, 12)],
    slopes: [{ ...R(0, 4, 4, 4), ax: 0, ay: 2.2 }],
  },
  {
    ...base,
    name: "Bridge",
    par: 3,
    tee: { x: 3, y: 11 },
    cup: { x: 3, y: 1.5 },
    fairway: [R(0, 0, 6, 12)],
    water: [R(0, 5, 2.5, 2), R(3.5, 5, 2.5, 2)],
  },
  {
    ...base,
    name: "Zig Zag",
    par: 4,
    tee: { x: 1.5, y: 10.5 },
    cup: { x: 1.5, y: 1.5 },
    fairway: [R(0, 9, 9, 3), R(6, 3, 3, 9), R(0, 0, 9, 3)],
    bumpers: [{ x: 7.5, y: 6, r: 0.4 }],
    ice: [R(6, 3.5, 3, 2), R(6, 6.5, 3, 2)],
  },
  {
    ...base,
    name: "Slider Gates",
    par: 3,
    tee: { x: 3, y: 11 },
    cup: { x: 3, y: 1 },
    fairway: [R(0, 0, 6, 12)],
    movers: [
      { kind: "slide", x: 3, y: 4, w: 2.2, h: 0.4, dx: 1, dy: 0, amp: 1.9, period: 3 },
      { kind: "slide", x: 3, y: 8, w: 2.2, h: 0.4, dx: 1, dy: 0, amp: 1.9, period: 3.8 },
    ],
  },
  {
    ...base,
    name: "Sandy Loop",
    par: 4,
    tee: { x: 1.5, y: 8.5 },
    cup: { x: 8.5, y: 8.5 },
    fairway: [R(0, 0, 10, 3), R(0, 0, 3, 10), R(7, 0, 3, 10)],
    sand: [R(0, 0, 2, 2), R(8, 0, 2, 2)],
    bumpers: [{ x: 5, y: 1.5, r: 0.45 }],
    // A risky shortcut: the pipe mouth sits in the bunker.
    pipes: [{ a: { x: 1, y: 1 }, b: { x: 8.5, y: 3.5 }, out: DOWN }],
  },
];

/** Coastal Links: six medium holes with tides, bunkers and a pipe between two piers. */
export const COASTAL: Hole[] = [
  { ...base, name: "Breakwater", par: 3, tee: { x: 1, y: 9 }, cup: { x: 5, y: 1.5 },
    fairway: [R(0, 0, 6.5, 10.5)], water: [R(0, 4.5, 3.5, 1.5)], bumpers: [{ x: 5.4, y: 6.5, r: 0.48 }] },
  { ...base, name: "Lighthouse Bend", par: 3, tee: { x: 1.5, y: 9 }, cup: { x: 7.5, y: 2 },
    fairway: [R(0, 0, 3.5, 10.5), R(0, 0, 9, 4)],
    movers: [{ kind: "spin", x: 3.8, y: 2, len: 1.25, width: 0.24, period: 3.6 }] },
  { ...base, name: "Tide Lock", par: 4, tee: { x: 3.5, y: 11 }, cup: { x: 3.5, y: 1.5 },
    fairway: [R(0, 0, 7, 12)], sand: [R(0, 6, 2, 2)], water: [R(5, 3, 2, 2)],
    slopes: [{ ...R(0, 4, 4, 1.5), ax: 1.6, ay: 0 }],
    movers: [{ kind: "slide", x: 3.5, y: 8.5, w: 2, h: 0.4, dx: 1, dy: 0, amp: 2, period: 4.2 }] },
  { ...base, name: "Sand Bar", par: 3, tee: { x: 2.5, y: 11 }, cup: { x: 2.5, y: 1.5 },
    fairway: [R(0, 0, 5, 12)], sand: [R(0, 5, 2, 2.5), R(3, 5, 2, 2.5)], water: [R(0, 2.5, 1.5, 1), R(3.5, 2.5, 1.5, 1)] },
  { ...base, name: "Pier Jump", par: 3, tee: { x: 2.5, y: 11 }, cup: { x: 6.5, y: 1 },
    fairway: [R(0, 7, 5, 5), R(4, 0, 5, 5)],
    pipes: [{ a: { x: 2.5, y: 8 }, b: { x: 6.5, y: 4.25 }, out: UP }],
    bumpers: [{ x: 5.2, y: 2.2, r: 0.42 }, { x: 7.8, y: 2.2, r: 0.42 }], sand: [R(0, 7, 1.5, 1.5), R(3.5, 7, 1.5, 1.5)] },
  { ...base, name: "Harbour Wall", par: 4, tee: { x: 3, y: 12 }, cup: { x: 3, y: 1.5 },
    fairway: [R(0, 0, 6, 13)], water: [R(0, 6, 2, 1.5), R(4, 6, 2, 1.5)],
    slopes: [{ ...R(1.5, 3, 3, 2), ax: 1.5, ay: 0 }], sand: [R(4.5, 0, 1.5, 3)],
    movers: [{ kind: "slide", x: 3, y: 9.5, w: 2, h: 0.4, dx: 1, dy: 0, amp: 2, period: 3.4 }] },
];

/** Summit Peaks: six hard holes with ice, pipes, twin windmills and a crowned green. */
export const SUMMIT: Hole[] = [
  { ...base, name: "Ice Rink", par: 3, tee: { x: 2.5, y: 11 }, cup: { x: 2.5, y: 1.5 },
    fairway: [R(0, 0, 5, 12)], ice: [R(0, 3, 5, 6)], water: [R(0, 0, 1.5, 1), R(3.5, 0, 1.5, 1)],
    bumpers: [{ x: 1.2, y: 6.5, r: 0.42 }, { x: 3.8, y: 6.5, r: 0.42 }, { x: 2.5, y: 4.5, r: 0.42 }] },
  { ...base, name: "Pipe Dream", par: 3, tee: { x: 2, y: 11 }, cup: { x: 10, y: 1 },
    fairway: [R(0, 6, 4, 6), R(6, 0, 5, 5)],
    // The left pipe leads on; the right one drops you back by the tee.
    pipes: [{ a: { x: 0.75, y: 6.75 }, b: { x: 7, y: 4.25 }, out: UP }, { a: { x: 3.25, y: 6.75 }, b: { x: 2, y: 9 }, out: DOWN }],
    movers: [{ kind: "spin", x: 8.5, y: 2.5, len: 1.1, width: 0.24, period: 3.2 }] },
  { ...base, name: "Twin Mills", par: 4, tee: { x: 2.5, y: 13 }, cup: { x: 2.5, y: 1 },
    fairway: [R(0, 0, 5, 14)], sand: [R(0, 6.5, 1.5, 1), R(3.5, 6.5, 1.5, 1)],
    movers: [{ kind: "spin", x: 2.5, y: 9.5, len: 1.8, width: 0.26, period: 3.4 }, { kind: "spin", x: 2.5, y: 4.5, len: 1.8, width: 0.26, period: -2.8 }] },
  { ...base, name: "Frozen Falls", par: 4, tee: { x: 1, y: 11 }, cup: { x: 6, y: 1 },
    fairway: [R(0, 0, 7, 12)], ice: [R(0, 4, 7, 4)], slopes: [{ ...R(0, 5, 5.5, 2), ax: 1.4, ay: 0 }],
    water: [R(5.5, 4, 1.5, 4)], blocks: [R(4.5, 0, 0.5, 2)] },
  { ...base, name: "Gauntlet", par: 4, tee: { x: 1, y: 10 }, cup: { x: 8.5, y: 1 },
    fairway: [R(0, 8, 10, 4), R(7, 0, 3, 12)], sand: [R(5, 8, 1.5, 1.5)], water: [R(7, 2.5, 1, 1)],
    bumpers: [{ x: 9.3, y: 11.3, r: 0.45 }],
    movers: [
      { kind: "slide", x: 3.5, y: 10, w: 0.4, h: 1.6, dx: 0, dy: 1, amp: 1.1, period: 2.6 },
      { kind: "spin", x: 8.5, y: 5, len: 1.3, width: 0.24, period: 3 },
    ] },
  { ...base, name: "The Summit", par: 5, tee: { x: 1, y: 12 }, cup: { x: 4.5, y: 3 },
    fairway: [R(0, 0, 9, 13)], water: [R(0, 6, 3.5, 1), R(5.5, 6, 3.5, 1)], sand: [R(0, 0, 2, 2)], ice: [R(0, 9, 9, 1.5)],
    // A crowned green: both sides fall away from the ridge the cup sits on.
    slopes: [{ ...R(2.5, 1.5, 2, 3), ax: -1.2, ay: 0 }, { ...R(4.5, 1.5, 2, 3), ax: 1.2, ay: 0 }],
    pipes: [{ a: { x: 8, y: 12 }, b: { x: 8, y: 0.75 }, out: LEFT }],
    movers: [{ kind: "slide", x: 4.5, y: 8, w: 1.8, h: 0.4, dx: 1, dy: 0, amp: 2.5, period: 3.2 }] },
];

export type Course = { id: string; name: string; level: string; stars: number; blurb: string; color: string; holes: Hole[] };
/** In order of difficulty. `id` is the key the best round is stored under. */
export const COURSES: Course[] = [
  { id: "classic-nine", name: "Classic Nine", level: "Easy", stars: 1, blurb: "parkland", color: "#297347", holes: HOLES },
  { id: "coastal", name: "Coastal Links", level: "Medium", stars: 2, blurb: "tides and bunkers", color: "#187688", holes: COASTAL },
  { id: "summit", name: "Summit Peaks", level: "Hard", stars: 3, blurb: "ice, pipes, twin mills", color: "#5b4b9a", holes: SUMMIT },
];

/** Stars for a finished round: 3 for par or better, 2 for up to one over par per hole, otherwise 1. */
export function roundStars(total: number, holes: Hole[]): number {
  const par = holes.reduce((a, h) => a + h.par, 0);
  return total <= par ? 3 : total <= par + holes.length ? 2 : 1;
}

export type Surface = "grass" | "sand" | "ice";
export function surfaceAt(h: Hole, x: number, y: number): Surface {
  const inside = (r: Rect): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  return h.sand.some(inside) ? "sand" : h.ice.some(inside) ? "ice" : "grass";
}

/**
 * Walls along the outline of a hole's fairway (cells of 0.5 that are inside, next to cells that are outside),
 * plus its blocks. Thickness 0.2, placed just outside the playable ground.
 */
export function holeWalls(h: Hole): Rect[] {
  const cached = wallCache.get(h);
  if (cached) return cached;
  const S = 0.5;
  const inside = (x: number, y: number): boolean => h.fairway.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  const T = 0.2;
  const out: Rect[] = [];
  let maxX = 0;
  let maxY = 0;
  for (const r of h.fairway) {
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  for (let y = 0; y < maxY; y += S) {
    for (let x = 0; x < maxX; x += S) {
      const cx = x + S / 2;
      const cy = y + S / 2;
      if (!inside(cx, cy)) continue;
      if (!inside(cx - S, cy)) out.push({ x: x - T, y: y - T, w: T, h: S + 2 * T });
      if (!inside(cx + S, cy)) out.push({ x: x + S, y: y - T, w: T, h: S + 2 * T });
      if (!inside(cx, cy - S)) out.push({ x: x - T, y: y - T, w: S + 2 * T, h: T });
      if (!inside(cx, cy + S)) out.push({ x: x - T, y: y + S, w: S + 2 * T, h: T });
    }
  }
  const walls = [...mergeWalls(out), ...h.blocks];
  wallCache.set(h, walls);
  return walls;
}
const wallCache = new WeakMap<Hole, Rect[]>();

/** Joins wall pieces that line up into longer walls (fewer meshes and fewer collision checks). */
function mergeWalls(ws: Rect[]): Rect[] {
  const key = (r: Rect): string => `${r.x.toFixed(2)},${r.y.toFixed(2)},${r.w.toFixed(2)},${r.h.toFixed(2)}`;
  const uniq = new Map<string, Rect>();
  for (const w of ws) uniq.set(key(w), { ...w });
  let list = [...uniq.values()];
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = 0; j < list.length; j++) {
        if (i === j) continue;
        const a = list[i];
        const b = list[j];
        const eq = (p: number, q: number): boolean => Math.abs(p - q) < 1e-6;
        // horizontal pieces in a row
        if (eq(a.y, b.y) && eq(a.h, b.h) && a.w > a.h && b.w > b.h && a.x < b.x && b.x <= a.x + a.w + 1e-6) {
          list[i] = { x: a.x, y: a.y, w: Math.max(a.x + a.w, b.x + b.w) - a.x, h: a.h };
          list.splice(j, 1);
          merged = true;
          break outer;
        }
        // vertical pieces in a column
        if (eq(a.x, b.x) && eq(a.w, b.w) && a.h > a.w && b.h > b.w && a.y < b.y && b.y <= a.y + a.h + 1e-6) {
          list[i] = { x: a.x, y: a.y, w: a.w, h: Math.max(a.y + a.h, b.y + b.h) - a.y };
          list.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
    if (list.length > 400) break;
  }
  list = list.filter((r) => r.w > 0 && r.h > 0);
  return list;
}

export function onFairway(h: Hole, x: number, y: number): boolean {
  return h.fairway.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

export function holeSize(h: Hole): { w: number; h: number } {
  let w = 0;
  let hh = 0;
  for (const r of h.fairway) {
    w = Math.max(w, r.x + r.w);
    hh = Math.max(hh, r.y + r.h);
  }
  return { w, h: hh };
}
