import { pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";

export const SLIDE_ROUTES = ["Number Street", "Switchback Lane", "Spiral Tower"] as const;

/** Each pair of boards shares a destination. A legal walk away from it gives a route back. */
export function makeSlideBoard(n: number, stage: number, rng: Rng) {
  const route = Math.floor((stage - 1) / 2);
  const order: number[] = [];
  if (route === 2) {
    for (let a = 0, b = n - 1; a <= b; a++, b--) {
      for (let c = a; c <= b; c++) order.push(a * n + c);
      for (let r = a + 1; r <= b; r++) order.push(r * n + b);
      if (a === b) break;
      for (let c = b - 1; c >= a; c--) order.push(b * n + c);
      for (let r = b - 1; r > a; r--) order.push(r * n + a);
    }
  } else {
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      order.push(r * n + (route === 1 && r % 2 ? n - 1 - c : c));
    }
  }
  const goal = Array<number>(n * n);
  order.forEach((cell, i) => { goal[cell] = (i + 1) % goal.length; });
  const tiles = [...goal], trail: number[] = [];
  let blank = tiles.indexOf(0), previous = -1;
  const steps = [4, 8, 10, 14, 18, 25][stage - 1] + (n === 4 ? 4 : 0);
  for (let i = 0; i < steps || tiles.every((v, j) => v === goal[j]); i++) {
    const choices = [blank - n, blank + n];
    if (blank % n > 0) choices.push(blank - 1);
    if (blank % n < n - 1) choices.push(blank + 1);
    const next = pickOf(rng, choices.filter(c => c >= 0 && c < tiles.length && c !== previous));
    trail.push(tiles[next]);
    tiles[blank] = tiles[next];
    tiles[next] = 0;
    previous = blank;
    blank = next;
  }
  return { tiles, goal, trail, name: SLIDE_ROUTES[route] };
}
