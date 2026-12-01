/**
 * Air hockey physics on a flat table. Pure: no three.js, no DOM.
 * Table coordinates: x across (-w/2..w/2), y along the table. Player 0 defends the bottom end (y = +h/2),
 * player 1 (or the computer) defends the top end (y = -h/2).
 */
import { circleRect, clamp } from "../kit/math";

export const TABLE = { w: 6, h: 10, goalW: 2.2 };
export const PUCK_R = 0.28;
export const PADDLE_R = 0.46;
export const MAX_SPEED = 17;
const RESTITUTION = 0.92;
const WALL_BOUNCE = 0.9;
const FRICTION = 0.12;
/** How strongly spin bends the puck's path (radians of turn per second, per unit of spin). */
const CURVE = 0.045;
const MAX_SPIN = 12;
export const GATE_T = 0.24;

/** spin: positive turns the path anticlockwise (seen with x right, y down the screen). */
export type Puck = { x: number; y: number; vx: number; vy: number; spin?: number; striker?: number; banked?: boolean };
/** A paddle's position now (x, y) and at the previous step (px, py). */
export type Paddle = { x: number; y: number; px: number; py: number };

/** A round pinball bumper: the puck leaves faster than it arrived. */
export type Bumper = { x: number; y: number; r: number };
/** A bar that slides from side to side across the table. Pucks bounce off it; paddles pass under it. */
export type Gate = { y: number; w: number; amp: number; period: number; phase?: number };
export type ArenaDef = {
  name: string;
  icon: string;
  /** 1 (gentle) to 5 (wild). */
  difficulty: number;
  blurb: string;
  bumpers: Bumper[];
  gates: Gate[];
  pucks: number;
  /** Both goals get narrower with every goal scored. */
  shrink?: boolean;
  /** A goal off a side wall counts double. */
  banks?: boolean;
};
export type Rink = { arena: ArenaDef; time: number; goalW: number };

const SIDE_BUMPERS: Bumper[] = [{ x: -1.9, y: 0, r: 0.38 }, { x: 1.9, y: 0, r: 0.38 }];
export const ARENAS: ArenaDef[] = [
  { name: "Classic Rink", icon: "🏒", difficulty: 1, blurb: "plain table", bumpers: [], gates: [], pucks: 1 },
  { name: "Bank Shot Hall", icon: "🎱", difficulty: 2, blurb: "goals off a side wall count double", bumpers: [], gates: [], pucks: 1, banks: true },
  { name: "Bumper Bay", icon: "🔴", difficulty: 2, blurb: "pinball bumpers kick the puck", bumpers: SIDE_BUMPERS, gates: [], pucks: 1 },
  { name: "Gate Crash", icon: "🚧", difficulty: 3, blurb: "a sliding gate guards the middle", bumpers: [], gates: [{ y: 0, w: 1.9, amp: 1.9, period: 3.4 }], pucks: 1 },
  { name: "Shrink Rink", icon: "🥅", difficulty: 3, blurb: "the goals shrink with every goal", bumpers: [], gates: [], pucks: 1, shrink: true },
  { name: "Twin Storm", icon: "🌪️", difficulty: 4, blurb: "two pucks at once, plus bumpers", bumpers: SIDE_BUMPERS, gates: [], pucks: 2 },
  { name: "Chaos Cup", icon: "💥", difficulty: 5, blurb: "two pucks, bumpers, a gate and shrinking goals", bumpers: [{ x: -2.2, y: 0, r: 0.36 }, { x: 2.2, y: 0, r: 0.36 }], gates: [{ y: 0, w: 1.3, amp: 0.9, period: 2.4 }], pucks: 2, shrink: true },
];

/** Computer levels: 0 easy, 1 medium, 2 hard, 3 champion. */
export const AI_LEVELS = ["Easy", "Medium", "Hard", "Champion"];
/** The tournament: five matches up the ladder, each first to `target`. */
export const LADDER: { arena: number; level: number; target: number }[] = [
  { arena: 0, level: 0, target: 5 },
  { arena: 2, level: 1, target: 5 },
  { arena: 3, level: 2, target: 5 },
  { arena: 5, level: 2, target: 5 },
  { arena: 6, level: 3, target: 5 },
];

export const goalWidth = (arena: ArenaDef, goals: number): number => (arena.shrink ? Math.max(1.25, TABLE.goalW + 0.2 - 0.16 * goals) : TABLE.goalW);
export const newRink = (arena: ArenaDef = ARENAS[0]): Rink => ({ arena, time: 0, goalW: goalWidth(arena, 0) });
const PLAIN = newRink();

export const newPuck = (): Puck => ({ x: 0, y: 0, vx: 0, vy: 0, spin: 0 });
export const gateX = (g: Gate, time: number): number => g.amp * Math.sin(Math.PI * 2 * (time / g.period + (g.phase ?? 0)));

/** Fresh pucks for a serve. One puck goes to the side that is to serve; two pucks start one on each side. */
export function servePucks(count: number, towards: 0 | 1): Puck[] {
  if (count < 2) return [{ ...newPuck(), y: towards === 0 ? 0.9 : -0.9 }];
  return Array.from({ length: count }, (_, i) => ({ ...newPuck(), x: i % 2 ? 0.9 : -0.9, y: i % 2 ? 0.9 : -0.9 }));
}

/** Keeps a paddle inside its own half. Side 0 is the bottom half (y > 0), side 1 the top half. */
export function clampPaddle(side: 0 | 1, x: number, y: number): { x: number; y: number } {
  const cx = clamp(x, -TABLE.w / 2 + PADDLE_R, TABLE.w / 2 - PADDLE_R);
  const cy = side === 0 ? clamp(y, PADDLE_R, TABLE.h / 2 - PADDLE_R) : clamp(y, -TABLE.h / 2 + PADDLE_R, -PADDLE_R);
  return { x: cx, y: cy };
}

export type StepResult = { goal: 0 | 1 | null; hit: boolean; wall: boolean; bumper: number | null; /** Closing speed of the hardest contact this step. */ impact: number };

/**
 * Moves the puck for dt seconds, colliding with the paddles (which moved from (px, py) to (x, y) during dt),
 * the walls and whatever the rink has on it. Returns which player scored (0 or 1) and what the puck touched.
 */
export function stepPuck(p: Puck, paddles: Paddle[], dt: number, rink: Rink = PLAIN): StepResult {
  let travel = Math.hypot(p.vx, p.vy) * dt;
  for (const k of paddles) travel = Math.max(travel, Math.hypot(k.x - k.px, k.y - k.py));
  const n = Math.max(1, Math.ceil(travel / (PUCK_R * 0.5)));
  const h = dt / n;
  const out: StepResult = { goal: null, hit: false, wall: false, bumper: null, impact: 0 };
  let spin = p.spin ?? 0;

  for (let i = 0; i < n; i++) {
    // Spin bends the path without changing the speed.
    if (spin) {
      const a = spin * CURVE * h;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const vx = p.vx * c - p.vy * s;
      p.vy = p.vx * s + p.vy * c;
      p.vx = vx;
    }
    p.x += p.vx * h;
    p.y += p.vy * h;
    const f = (i + 1) / n;
    for (const [id, k] of paddles.entries()) {
      const kx = k.px + (k.x - k.px) * f;
      const ky = k.py + (k.y - k.py) * f;
      const kvx = (k.x - k.px) / dt;
      const kvy = (k.y - k.py) / dt;
      const dx = p.x - kx;
      const dy = p.y - ky;
      const d = Math.hypot(dx, dy);
      const min = PUCK_R + PADDLE_R;
      if (d < min) {
        const nx = d > 1e-6 ? dx / d : 0;
        const ny = d > 1e-6 ? dy / d : kvy >= 0 ? 1 : -1;
        p.x = kx + nx * min;
        p.y = ky + ny * min;
        const rel = (p.vx - kvx) * nx + (p.vy - kvy) * ny;
        if (rel < 0) {
          // A glancing hit rubs the edge of the puck and sets it spinning.
          const slide = (p.vx - kvx) * -ny + (p.vy - kvy) * nx;
          spin = clamp(spin * 0.4 - slide * 0.9, -MAX_SPIN, MAX_SPIN);
          p.vx -= (1 + RESTITUTION) * rel * nx;
          p.vy -= (1 + RESTITUTION) * rel * ny;
          out.hit = true;
          out.impact = Math.max(out.impact, -rel);
          p.striker = id;
          p.banked = false;
        }
      }
    }
    // bumpers: a bounce plus a kick
    for (const [bi, b] of rink.arena.bumpers.entries()) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const d = Math.hypot(dx, dy);
      const min = PUCK_R + b.r;
      if (d >= min) continue;
      const nx = d > 1e-6 ? dx / d : 1;
      const ny = d > 1e-6 ? dy / d : 0;
      p.x = b.x + nx * min;
      p.y = b.y + ny * min;
      const rel = p.vx * nx + p.vy * ny;
      if (rel < 0) {
        p.vx += (-2 * rel + 2.5) * nx;
        p.vy += (-2 * rel + 2.5) * ny;
        out.bumper = bi;
        out.impact = Math.max(out.impact, -rel);
      }
    }
    // sliding gates
    for (const g of rink.arena.gates) {
      const c = circleRect(p.x, p.y, PUCK_R, { x: gateX(g, rink.time) - g.w / 2, y: g.y - GATE_T / 2, w: g.w, h: GATE_T });
      if (!c) continue;
      p.x += c.nx * c.depth;
      p.y += c.ny * c.depth;
      const rel = p.vx * c.nx + p.vy * c.ny;
      if (rel < 0) {
        p.vx -= (1 + WALL_BOUNCE) * rel * c.nx;
        p.vy -= (1 + WALL_BOUNCE) * rel * c.ny;
        out.wall = true;
        out.impact = Math.max(out.impact, -rel);
      }
    }
    // side walls: some of the spin turns into speed along the wall
    const xr = TABLE.w / 2 - PUCK_R;
    if (Math.abs(p.x) > xr) {
      const sgn = Math.sign(p.x);
      out.impact = Math.max(out.impact, Math.abs(p.vx));
      p.x = sgn * xr;
      p.vx = -sgn * Math.abs(p.vx) * WALL_BOUNCE;
      p.vy += sgn * spin * 0.07;
      spin *= -0.45;
      out.wall = true;
      p.banked = true;
    }
    // ends: goal inside the mouth, wall elsewhere
    const yr = TABLE.h / 2 - PUCK_R;
    if (Math.abs(p.y) > yr) {
      if (Math.abs(p.x) < rink.goalW / 2 - PUCK_R * 0.3) {
        if (Math.abs(p.y) > TABLE.h / 2) {
          p.spin = spin;
          out.goal = p.y > 0 ? 1 : 0;
          return out;
        }
      } else {
        const sgn = Math.sign(p.y);
        out.impact = Math.max(out.impact, Math.abs(p.vy));
        p.y = sgn * yr;
        p.vy = -sgn * Math.abs(p.vy) * WALL_BOUNCE;
        p.vx -= sgn * spin * 0.07;
        spin *= -0.45;
        out.wall = true;
      }
    }
    const s = Math.hypot(p.vx, p.vy);
    if (s > MAX_SPEED) {
      p.vx *= MAX_SPEED / s;
      p.vy *= MAX_SPEED / s;
    }
  }
  const damp = Math.max(0, 1 - FRICTION * dt);
  p.vx *= damp;
  p.vy *= damp;
  p.spin = spin * Math.max(0, 1 - 1.1 * dt);
  return out;
}

/** Equal-mass bounce between every pair of pucks. Returns true if any two touched. */
export function collidePucks(pucks: Puck[]): boolean {
  let touched = false;
  for (let a = 0; a < pucks.length; a++) {
    for (let b = a + 1; b < pucks.length; b++) {
      const p = pucks[a];
      const q = pucks[b];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d >= PUCK_R * 2) continue;
      const nx = d > 1e-6 ? dx / d : 1;
      const ny = d > 1e-6 ? dy / d : 0;
      const push = (PUCK_R * 2 - d) / 2;
      p.x -= nx * push;
      p.y -= ny * push;
      q.x += nx * push;
      q.y += ny * push;
      const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
      if (rel < 0) {
        p.vx += rel * nx;
        p.vy += rel * ny;
        q.vx -= rel * nx;
        q.vy -= rel * ny;
        touched = true;
      }
    }
  }
  return touched;
}

/** The puck the top player should worry about most: the one that will reach the top end soonest. */
export function pickThreat(pucks: Puck[]): Puck {
  return pucks.reduce((a, b) => (b.y + b.vy * 0.4 < a.y + a.vy * 0.4 ? b : a));
}

/** Where a puck will cross the line y = lineY, bouncing off the side walls on the way. Null if it is not heading there. */
export function predictX(p: Puck, lineY: number): number | null {
  if (Math.abs(p.vy) < 0.5 || (lineY - p.y) / p.vy < 0) return null;
  const xr = TABLE.w / 2 - PUCK_R;
  const raw = p.x + (p.vx * (lineY - p.y)) / p.vy;
  // fold the straight-line answer back onto the table
  const span = xr * 2;
  const m = (((raw + xr) % (span * 2)) + span * 2) % (span * 2);
  return (m > span ? span * 2 - m : m) - xr;
}

/**
 * Where the computer paddle (top side) moves this step. Level 0 easy, 1 medium, 2 hard, 3 champion.
 * Hard and champion aim their shots away from the other paddle (foe); the champion also reads rebounds.
 */
export function aiMove(p: Puck, k: Paddle, level: number, dt: number, foe?: Paddle): { x: number; y: number } {
  const speed = [4.2, 6.5, 9.5, 13][level] ?? 6.5;
  const home = { x: p.x * 0.45, y: -TABLE.h / 2 + 1.1 };
  let tx = home.x;
  let ty = home.y;
  if (level >= 3 && p.y >= 0.4) {
    // Champion: wait where the puck is going to arrive, not where it is now.
    const at = predictX(p, home.y + 0.6);
    if (at !== null) tx = clamp(at, -1.6, 1.6);
  }
  if (p.y < 0.4) {
    if (p.y < k.y + 0.15) {
      // Puck got behind us: get back between it and the goal, off to the side so we do not knock it in.
      tx = p.x + (p.x > 0 ? -0.9 : 0.9);
      ty = home.y;
    } else {
      // Strike from behind the puck. Better players line the shot up with the open side of the far goal.
      let ax = 0;
      let ay = 1;
      if (level >= 2 && foe) {
        const gx = foe.x > 0 ? -0.7 : 0.7;
        const d = Math.hypot(gx - p.x, TABLE.h / 2 - p.y) || 1;
        ax = (gx - p.x) / d;
        ay = (TABLE.h / 2 - p.y) / d;
      }
      const back = (PUCK_R + PADDLE_R) * 0.6;
      tx = p.x - p.vx * 0.05 - ax * back;
      ty = p.y - ay * back;
    }
  }
  // Leaning on a puck that will not move (pinned against the other paddle or a wall): back off and take a fresh swing.
  const reach = PUCK_R + PADDLE_R;
  const pinched = !!foe && Math.hypot(p.x - foe.x, p.y - foe.y) < reach + 0.02;
  if (Math.hypot(p.x - k.x, p.y - k.y) < reach + 0.004 && (pinched || Math.hypot(p.vx, p.vy) < 0.5)) {
    tx = k.x + (k.x > p.x ? 1 : -1);
    ty = home.y;
  }
  const dx = tx - k.x;
  const dy = ty - k.y;
  const d = Math.hypot(dx, dy);
  const step = Math.min(d, speed * dt);
  const nx = d > 1e-6 ? k.x + (dx / d) * step : k.x;
  const ny = d > 1e-6 ? k.y + (dy / d) * step : k.y;
  return clampPaddle(1, nx, ny);
}

/** An own goal always counts once, even after a rebound. */
export function goalPoints(p: Puck, scorer: number, bankMode: boolean): number {
  return bankMode && p.banked && p.striker === scorer ? 2 : 1;
}

/** Stars for a win: 3 for winning by 4 or more, 2 for winning by 2 or 3, 1 for any other win, 0 for a loss. */
export function matchStars(mine: number, theirs: number): number {
  const d = mine - theirs;
  return d >= 4 ? 3 : d >= 2 ? 2 : d > 0 ? 1 : 0;
}
