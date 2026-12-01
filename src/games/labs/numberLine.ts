import { pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export type Style = "whole" | "mixed" | "improper" | "decimal";

/** Tick i is worth (start + i * step) / den. Keeping whole-number numerators avoids 0.1 + 0.2 trouble. */
export interface LineTask {
  den: number;
  start: number;
  step: number;
  /** Number of gaps, so there are count + 1 ticks. */
  count: number;
  labelled: number[];
  target: number;
  style: Style;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

export function show(num: number, den: number, style: Style): string {
  const sign = num < 0 ? "−" : "";
  const n = Math.abs(num), g = gcd(n, den) || 1;
  if (style === "decimal" || style === "whole") return sign + String(n / den);
  if (n % den === 0) return sign + String(n / den);
  if (style === "improper") return `${sign}${n / g}/${den / g}`;
  const whole = Math.floor(n / den), rest = n % den;
  return `${sign}${whole ? `${whole} ` : ""}${rest / g}/${den / g}`;
}

export const tickText = (t: LineTask, i: number): string => show(t.start + i * t.step, t.den, t.style);
export const stepText = (t: LineTask): string => show(t.step, t.den, t.style);

type Spec = { den?: number; step?: number; count: number; starts?: number[]; every?: number; labels?: number[]; style?: Style; negative?: boolean; pastOne?: boolean };
const SPECS: [Spec[], Spec[]] = [
  [
    { count: 10, every: 2 },
    { count: 15, starts: [0, 10, 20], every: 5 },
    { step: 2, count: 10, every: 5 },
    { step: 5, count: 10, every: 2 },
    { step: 10, count: 10, starts: [0, 100, 200], labels: [0, 5, 10] },
    { den: 2, count: 10, every: 2, style: "mixed" },
    { den: 2, count: 12, starts: [0, 8], every: 4, style: "mixed" },
    { step: 25, count: 12, every: 4 },
  ],
  [
    { den: 4, count: 12, starts: [0, 4, 8], every: 4, style: "mixed" },
    { den: 10, count: 10, starts: [10, 20, 30, 40, 50, 60, 70, 80], labels: [0, 10], style: "decimal" },
    { count: 16, starts: [-8], labels: [0, 8, 16], negative: true },
    { den: 4, count: 12, labels: [0, 12], style: "decimal" },
    { step: 5, count: 12, starts: [-30], labels: [6, 12], negative: true },
    { den: 5, count: 15, every: 5, style: "improper", pastOne: true },
    { den: 5, count: 15, starts: [5, 10, 15, 20, 25, 30], labels: [5, 10], style: "decimal" },
    { den: 4, count: 16, starts: [-8], labels: [0, 16], style: "decimal", negative: true },
  ],
];

export function makeLine(tier: Tier, round: number, rng: Rng): LineTask {
  const s = SPECS[tier][round];
  let den = s.den ?? 1, count = s.count, every = s.every;
  if (s.style === "improper" && rng() < 0.5) { den = 3; count = 9; every = 3; } // thirds as well as fifths
  const start = pickOf(rng, s.starts ?? [0]), step = s.step ?? 1;
  const labelled = s.labels ?? Array.from({ length: Math.floor(count / every!) + 1 }, (_, i) => i * every!);
  const open = Array.from({ length: count + 1 }, (_, i) => i).filter(i => {
    const num = start + i * step;
    return !labelled.includes(i) && (!s.negative || num < 0) && (!s.pastOne || num > den);
  });
  return { den, start, step, count, labelled, target: pickOf(rng, open), style: s.style ?? "whole" };
}

/** Why the target tick is the answer: count ticks from the nearest label. */
export function explain(t: LineTask): string {
  const from = t.labelled.reduce((best, i) => (Math.abs(i - t.target) < Math.abs(best - t.target) ? i : best));
  const gap = Math.abs(t.target - from);
  return `Each tick is worth ${stepText(t)}. ${gap} tick${gap > 1 ? "s" : ""} ${t.target > from ? "after" : "before"} ${tickText(t, from)} is ${tickText(t, t.target)}.`;
}
