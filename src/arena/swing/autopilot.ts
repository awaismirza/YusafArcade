/**
 * A searching autopilot for Swing Circuit, used by the tests to prove every level can be finished.
 * It drives the same step() as the game. A plan is run-length text: ".12h40+8" means
 * 12 chunks released, 40 holding, 8 holding while reeling in. One chunk is CHUNK physics steps.
 */
import { mulberry32 } from "../kit/math";
import { cloneState, newState, step, type Input, type Level, type State } from "./physics";

export const CHUNK = 6;
const INPUT: Record<string, Input> = { ".": { hold: false, reel: 0 }, h: { hold: true, reel: 0 }, "+": { hold: true, reel: 1 } };

export function decode(plan: string): string {
  let out = "";
  for (const m of plan.matchAll(/([.h+])(\d+)/g)) out += m[1].repeat(Number(m[2]));
  return out;
}

export function encode(chars: string): string {
  let out = "";
  for (let i = 0; i < chars.length; ) {
    let j = i;
    while (j < chars.length && chars[j] === chars[i]) j++;
    out += chars[i] + (j - i);
    i = j;
  }
  return out;
}

/** Plays a plan to the end (then keeps holding nothing for a few seconds). Returns the final state. */
export function play(L: Level, plan: string, tail = 600): State {
  const s = newState(L);
  for (const c of decode(plan)) {
    for (let k = 0; k < CHUNK; k++) step(s, L, INPUT[c]);
    if (s.won || s.dead) return s;
  }
  for (let k = 0; k < tail && !s.won && !s.dead; k++) step(s, L, INPUT["."]);
  return s;
}

type Node = { s: State; plan: string; best: number; score: number };

function progress(L: Level, s: State, best: number): number {
  const keys = s.keys.filter(Boolean).length;
  const goal = L.goal.x + L.goal.w / 2;
  return best * 0.6 + s.x * 0.4 + keys * 40 + s.cp * 6 - Math.abs(L.goal.y + L.goal.h / 2 - s.y) * (Math.abs(goal - s.x) < 12 ? 0.3 : 0);
}

/** How far the last failed search got (for tuning levels). */
export let reach = { x: 0, plan: "" };

/** Beam search over hold / release / reel choices. Returns an encoded plan that wins, or null. */
export function search(L: Level, seed = 1, width = 260, maxSeconds = L.par * 3): string | null {
  const rng = mulberry32(seed);
  const acts = L.reel ? [".", "h", "+"] : [".", "h"];
  let beam: Node[] = [{ s: newState(L), plan: "", best: L.start.x, score: 0 }];
  const depth = Math.ceil(maxSeconds / (CHUNK / 120));
  for (let d = 0; d < depth && beam.length; d++) {
    const next = new Map<string, Node>();
    for (const n of beam) {
      for (const a of acts) {
        const s = cloneState(n.s);
        const inp = INPUT[a];
        for (let k = 0; k < CHUNK && !s.dead && !s.won; k++) step(s, L, inp);
        if (s.dead) continue;
        const plan = n.plan + a;
        if (s.won) return encode(plan);
        const best = Math.max(n.best, s.x);
        const switched = plan.length > 1 && plan[plan.length - 2] !== a ? 0.08 : 0;
        const score = progress(L, s, best) - switched + rng() * 0.6;
        const key = [
          Math.round(s.x * 2.5), Math.round(s.y * 2.5), Math.round(s.vx / 1.2), Math.round(s.vy / 1.2),
          s.rope ? s.rope.a : -1, s.rope ? Math.round(s.rope.len * 2) : 0, s.keys.join(""), s.used.join(""), s.cp,
        ].join(",");
        const old = next.get(key);
        if (!old || old.score < score) next.set(key, { s, plan, best, score });
      }
    }
    beam = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width);
    if (beam.length) reach = { x: beam[0].best, plan: beam[0].plan };
  }
  return null;
}
