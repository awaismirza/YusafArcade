import { int } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export type Pt = [number, number];
export type ClueKind = "plain" | "move" | "journey" | "rect" | "mid" | "flip";

export interface Clue {
  kind: ClueKind;
  text: string;
  answer: Pt;
  /** Points drawn on the grid to help with this clue. */
  marks: Pt[];
  /** Join the marks with lines (rectangle sides, or the line to halve). */
  joined: boolean;
}

export interface GardenTask { min: number; max: number; clues: Clue[] }

export const num = (n: number): string => (n < 0 ? `−${-n}` : String(n));
export const pt = ([x, y]: Pt): string => `(${num(x)}, ${num(y)})`;
const same = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1];
const across = (d: number): string => `${Math.abs(d)} ${d > 0 ? "right" : "left"}`;
const upDown = (d: number): string => `${Math.abs(d)} ${d > 0 ? "up" : "down"}`;

const COUNTS = [1, 2, 3, 3, 4, 4, 5, 5];
const HARD: ClueKind[][] = [
  ["plain", "plain", "plain"], ["plain", "plain", "plain", "plain"], ["move", "move", "plain"], ["rect", "move", "plain"],
  ["flip", "flip", "mid"], ["mid", "rect", "flip"], ["journey", "rect", "mid", "flip"], ["journey", "rect", "mid", "flip", "journey"],
];

export function makeGarden(tier: Tier, round: number, rng: Rng): GardenTask {
  const min = tier ? -4 : 0, max = tier ? 4 : round < 2 ? 6 : 8;
  const any = (): Pt => [int(rng, min, max), int(rng, min, max)];
  const inside = (p: Pt) => p.every(v => v >= min && v <= max);
  const nonZero = (limit: number): number => int(rng, 1, limit) * (rng() < 0.5 ? -1 : 1);
  const clue = (kind: ClueKind, text: string, answer: Pt, marks: Pt[] = [], joined = false): Clue => ({ kind, text, answer, marks, joined });

  const make = (kind: ClueKind, index: number): Clue => {
    if (kind === "plain") {
      let p = any();
      // Easy rounds 3 and 7, and challenge round 1, practise points that sit on an axis.
      if (index === 0 && (tier ? round === 1 : round === 3 || round === 7)) p[int(rng, 0, 1)] = 0;
      // Challenge points leave the first quadrant.
      else if (tier && p[0] > 0 && p[1] >= 0) p = [-p[0], p[1]];
      else if (tier && p[0] === 0 && p[1] > 0) p = [0, -p[1]];
      return clue(kind, `Plant at ${pt(p)}`, p);
    }
    if (kind === "move") {
      const from = any(), dx = nonZero(5), dy = nonZero(5);
      return clue(kind, `${across(dx)} and ${upDown(dy)} from ${pt(from)}`, [from[0] + dx, from[1] + dy], [from]);
    }
    if (kind === "journey") {
      const from = any(), dx = nonZero(6), dy = nonZero(6), back = nonZero(4);
      const text = `Start at ${pt(from)}. Go ${across(dx)}, ${upDown(dy)}, then ${across(back)}`;
      return clue(kind, text, inside([from[0] + dx, from[1]]) ? [from[0] + dx + back, from[1] + dy] : [99, 99], [from]);
    }
    if (kind === "rect") {
      const x0 = int(rng, min, max - 2), x1 = int(rng, x0 + 2, max), y0 = int(rng, min, max - 2), y1 = int(rng, y0 + 2, max);
      const corners: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const lost = int(rng, 0, 3);
      return clue(kind, "The fourth corner of this rectangle", corners[lost], [1, 2, 3].map(k => corners[(lost + k) % 4]), true);
    }
    if (kind === "mid") {
      const a = any(), b: Pt = [a[0] + 2 * nonZero(3), a[1] + 2 * int(rng, -3, 3)];
      return clue(kind, `Halfway between ${pt(a)} and ${pt(b)}`, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], inside(b) ? [a, b] : [[99, 99]], true);
    }
    const p: Pt = [nonZero(max), nonZero(max)], inX = rng() < 0.5;
    return clue(kind, `The mirror image of ${pt(p)} in the ${inX ? "x" : "y"}-axis`, inX ? [p[0], -p[1]] : [-p[0], p[1]], [p]);
  };

  const kinds = tier ? HARD[round] : Array<ClueKind>(COUNTS[round]).fill("plain");
  const clues: Clue[] = [];
  kinds.forEach((kind, index) => {
    let made = make(kind, index);
    const bad = (c: Clue) => ![c.answer, ...c.marks].every(inside) || clues.some(o => same(o.answer, c.answer));
    for (let tries = 0; bad(made) && tries < 300; tries++) made = make(kind, index);
    // Only a broken random source gets here: fall back to the first free point.
    for (let i = 0; bad(made); i++) {
      const p: Pt = [min + (i % (max - min + 1)), min + Math.floor(i / (max - min + 1))];
      made = clue("plain", `Plant at ${pt(p)}`, p);
    }
    clues.push(made);
  });
  // Easy round 5 sets a trap: the same two numbers both ways round.
  if (!tier && round === 5 && clues[0].answer[0] !== clues[0].answer[1]) {
    const twin: Pt = [clues[0].answer[1], clues[0].answer[0]];
    if (!clues.some(c => same(c.answer, twin))) clues[1] = clue("plain", `Plant at ${pt(twin)}`, twin);
  }
  return { min, max, clues };
}

/** What went wrong with a tap, in words a child can act on. */
export function hint(tap: Pt, c: Clue): string {
  const [x, y] = c.answer;
  if (c.kind === "plain") {
    if (tap[0] === y && tap[1] === x) return `That is ${pt(tap)}: the numbers are swapped. The first number goes ACROSS, the second goes UP.`;
    return `That is ${pt(tap)}. Start at 0: go ${x < 0 ? "left" : "across"} to ${num(x)} first, then ${y < 0 ? "down" : "up"} to ${num(y)}.`;
  }
  const tip = {
    move: "Put your finger on the marker and count the steps: right and left change x, up and down change y.",
    journey: "Follow the journey one leg at a time from the marker.",
    rect: "Opposite sides match: copy the x of one corner and the y of another.",
    mid: "Halfway is the same number of steps from both ends.",
    flip: "A mirror image is the same distance from the axis, on the other side.",
  }[c.kind];
  return `That is ${pt(tap)}, not the spot. ${tip}`;
}
