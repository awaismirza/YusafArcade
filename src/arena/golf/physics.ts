/** Mini golf ball physics and a shot planner (used by tests and by the computer player). Pure. */
import { circleRect, Rect, Rng } from "../kit/math";
import { Hole, holeSize, holeWalls, Mover, onFairway, Surface, surfaceAt } from "./course";

export const BALL_R = 0.15;
export const CUP_R = 0.2;
export const PIPE_R = 0.26;
export const MAX_SHOT = 9;
/** Rolling friction per surface: a steady slow-down (units/s²) plus a little drag that grows with speed. */
export const FRICTION: Record<Surface, { roll: number; drag: number }> = {
  grass: { roll: 1.7, drag: 0.12 },
  sand: { roll: 7, drag: 0.6 },
  ice: { roll: 0.4, drag: 0.03 },
};
/** A ball crossing the middle of the cup drops at up to this speed; near the lip it has to be much slower. */
const CAPTURE_SPEED = 3.4;
const LIP_PULL = 26;
const WALL_BOUNCE = 0.72;
const WALL_GRIP = 0.94;
const BUMPER_BOUNCE = 1.2;
const PIPE_SPEED = 3;

export type Ball = { x: number; y: number; vx: number; vy: number };
export type BallState = "moving" | "stopped" | "sunk" | "water";
/** Something the ball did during a step, for sounds and particles. `i` is the bumper or pipe index. */
export type Fx = { kind: "wall" | "bumper" | "mover" | "pipe" | "lip"; x: number; y: number; speed: number; i?: number };

const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export function shotVelocity(angle: number, power: number): { vx: number; vy: number } {
  const s = Math.max(0, Math.min(1, power)) * MAX_SHOT;
  return { vx: Math.cos(angle) * s, vy: Math.sin(angle) * s };
}

/** Where a moving obstacle is at time t: rectangles in local space plus a rotation about (x, y). */
export function moverPose(m: Mover, t: number): { x: number; y: number; angle: number; rects: Rect[]; vx: number; vy: number; omega: number } {
  if (m.kind === "slide") {
    const ph = (2 * Math.PI * t) / m.period;
    const off = Math.sin(ph) * m.amp;
    const speed = Math.cos(ph) * m.amp * ((2 * Math.PI) / m.period);
    return { x: m.x + m.dx * off, y: m.y + m.dy * off, angle: 0, rects: [{ x: -m.w / 2, y: -m.h / 2, w: m.w, h: m.h }], vx: m.dx * speed, vy: m.dy * speed, omega: 0 };
  }
  const omega = (2 * Math.PI) / m.period;
  return {
    x: m.x,
    y: m.y,
    angle: omega * t,
    rects: [
      { x: -m.len, y: -m.width / 2, w: m.len * 2, h: m.width },
      { x: -m.width / 2, y: -m.len, w: m.width, h: m.len * 2 },
    ],
    vx: 0,
    vy: 0,
    omega,
  };
}

/**
 * Pushes the ball out of a surface and bounces it: `k` is how much speed it keeps along the normal, `grip` how much
 * it keeps along the surface. Returns how hard it hit (0 when it was already moving away).
 */
function bounce(b: Ball, nx: number, ny: number, depth: number, k: number, grip = 1, svx = 0, svy = 0): number {
  b.x += nx * depth;
  b.y += ny * depth;
  const rvx = b.vx - svx;
  const rvy = b.vy - svy;
  const d = rvx * nx + rvy * ny;
  if (d >= 0) return 0;
  const tx = (rvx - d * nx) * grip;
  const ty = (rvy - d * ny) * grip;
  b.vx = svx + tx - k * d * nx;
  b.vy = svy + ty - k * d * ny;
  return -d;
}

/** Moves the ball for dt seconds at hole time t. Pass `fx` to collect bounces, pipe rides and lip-outs. */
export function stepBall(b: Ball, h: Hole, t: number, dt: number, fx?: Fx[]): BallState {
  const walls = holeWalls(h);
  const speed0 = Math.hypot(b.vx, b.vy);
  const n = Math.max(1, Math.ceil((speed0 * dt) / 0.05));
  const sdt = dt / n;
  const note = (kind: Fx["kind"], hit: number, i?: number): void => {
    if (fx && hit > 0.25) fx.push({ kind, x: b.x, y: b.y, speed: hit, i });
  };
  let slope = 0;
  let grip = FRICTION.grass;
  for (let i = 0; i < n; i++) {
    const tt = t + sdt * i;
    // forces: hills first, then the friction of whatever the ball is rolling on
    let ax = 0;
    let ay = 0;
    for (const s of h.slopes) if (inRect(s, b.x, b.y)) {
      ax += s.ax;
      ay += s.ay;
    }
    slope = Math.hypot(ax, ay);
    b.vx += ax * sdt;
    b.vy += ay * sdt;
    const sp = Math.hypot(b.vx, b.vy);
    grip = FRICTION[surfaceAt(h, b.x, b.y)];
    if (sp > 0) {
      const ns = Math.max(0, sp - (grip.roll + grip.drag * sp) * sdt);
      b.vx *= ns / sp;
      b.vy *= ns / sp;
    }
    b.x += b.vx * sdt;
    b.y += b.vy * sdt;
    // collisions
    for (const w of walls) {
      const p = circleRect(b.x, b.y, BALL_R, w);
      if (p) note("wall", bounce(b, p.nx, p.ny, p.depth, WALL_BOUNCE, WALL_GRIP));
    }
    for (const [j, u] of h.bumpers.entries()) {
      const dx = b.x - u.x;
      const dy = b.y - u.y;
      const d = Math.hypot(dx, dy);
      if (d < u.r + BALL_R && d > 0) {
        note("bumper", bounce(b, dx / d, dy / d, u.r + BALL_R - d, BUMPER_BOUNCE), j);
        const s2 = Math.hypot(b.vx, b.vy);
        if (s2 > MAX_SHOT) {
          b.vx *= MAX_SHOT / s2;
          b.vy *= MAX_SHOT / s2;
        }
      }
    }
    for (const m of h.movers) {
      const pose = moverPose(m, tt);
      const c = Math.cos(-pose.angle);
      const s = Math.sin(-pose.angle);
      const lx = (b.x - pose.x) * c - (b.y - pose.y) * s;
      const ly = (b.x - pose.x) * s + (b.y - pose.y) * c;
      for (const r of pose.rects) {
        const p = circleRect(lx, ly, BALL_R, r);
        if (!p) continue;
        const cb = Math.cos(pose.angle);
        const sb = Math.sin(pose.angle);
        const nx = p.nx * cb - p.ny * sb;
        const ny = p.nx * sb + p.ny * cb;
        // surface speed of the blade at the ball, or of the slider
        const svx = pose.vx - pose.omega * (b.y - pose.y);
        const svy = pose.vy + pose.omega * (b.x - pose.x);
        note("mover", bounce(b, nx, ny, p.depth, 0.6, 1, svx, svy));
      }
    }
    // pipes, hazards and the cup
    for (const [j, p] of h.pipes.entries()) {
      if (Math.hypot(b.x - p.a.x, b.y - p.a.y) >= PIPE_R) continue;
      const out = Math.max(PIPE_SPEED, Math.hypot(b.vx, b.vy) * 0.9);
      if (fx) fx.push({ kind: "pipe", x: p.a.x, y: p.a.y, speed: out, i: j });
      b.x = p.b.x;
      b.y = p.b.y;
      b.vx = Math.cos(p.out) * out;
      b.vy = Math.sin(p.out) * out;
    }
    if (h.water.some((r) => inRect(r, b.x, b.y))) return "water";
    const cx = h.cup.x - b.x;
    const cy = h.cup.y - b.y;
    const dc = Math.hypot(cx, cy);
    if (dc < CUP_R) {
      const v = Math.hypot(b.vx, b.vy);
      if (v < CAPTURE_SPEED * (1 - 0.55 * (dc / CUP_R))) {
        b.x = h.cup.x;
        b.y = h.cup.y;
        b.vx = b.vy = 0;
        return "sunk";
      }
      // Too fast: the lip tugs the ball towards the middle and scrubs speed, so it curls round and out.
      if (dc > 0) {
        b.vx += (cx / dc) * LIP_PULL * sdt;
        b.vy += (cy / dc) * LIP_PULL * sdt;
      }
      const keep = Math.max(0, 1 - 2.5 * sdt);
      b.vx *= keep;
      b.vy *= keep;
      if (fx && !fx.some((f) => f.kind === "lip")) fx.push({ kind: "lip", x: h.cup.x, y: h.cup.y, speed: v });
    }
    if (!onFairway(h, b.x, b.y)) return "water"; // escaped somehow: treat as out of bounds
  }
  // At rest when nearly still, unless a hill is steep enough to set it rolling again.
  if (Math.hypot(b.vx, b.vy) < 0.04 && slope <= grip.roll) {
    b.vx = b.vy = 0;
    return "stopped";
  }
  return "moving";
}

/**
 * The start of a shot for the aim guide: points along the path up to the first bounce, then a short way past it.
 * `bounce` is where it first hits something (null when the path is clear).
 */
export function previewShot(h: Hole, from: { x: number; y: number }, angle: number, power: number, t0: number, reach = 3.2, after = 0.8): { pts: { x: number; y: number }[]; bounce: { x: number; y: number } | null } {
  const v = shotVelocity(angle, power);
  const b: Ball = { x: from.x, y: from.y, vx: v.vx, vy: v.vy };
  const pts: { x: number; y: number }[] = [];
  const fx: Fx[] = [];
  let bounce: { x: number; y: number } | null = null;
  let left = reach;
  const dt = 1 / 60;
  for (let k = 0; k < 150 && left > 0; k++) {
    const px = b.x;
    const py = b.y;
    const s = stepBall(b, h, t0 + k * dt, dt, fx);
    const hit = fx.find((f) => f.kind !== "lip");
    if (hit?.kind === "pipe") break;
    if (hit && !bounce) {
      bounce = { x: hit.x, y: hit.y };
      left = Math.min(left, after);
    }
    left -= Math.hypot(b.x - px, b.y - py);
    pts.push({ x: b.x, y: b.y });
    if (s !== "moving") break;
  }
  return { pts, bounce };
}

/** Plays one shot to the end. Returns where the ball stopped (or the start spot after water) and the outcome. */
export function simulateShot(h: Hole, from: { x: number; y: number }, angle: number, power: number, t0: number, maxT = 14): { x: number; y: number; state: BallState; t: number } {
  const v = shotVelocity(angle, power);
  const b: Ball = { x: from.x, y: from.y, vx: v.vx, vy: v.vy };
  const dt = 1 / 60;
  let t = t0;
  for (let k = 0; k < maxT / dt; k++) {
    const s = stepBall(b, h, t, dt);
    t += dt;
    if (s === "sunk") return { x: b.x, y: b.y, state: s, t };
    if (s === "water") return { x: from.x, y: from.y, state: s, t };
    if (s === "stopped") return { x: b.x, y: b.y, state: s, t };
  }
  return { x: b.x, y: b.y, state: "stopped", t };
}

/** Walking distance to the cup over the fairway (0.5 grid), so the planner goes round corners. */
export function distanceField(h: Hole): (x: number, y: number) => number {
  const S = 0.5;
  const { w, h: hh } = holeSize(h);
  const C = Math.ceil(w / S);
  const RR = Math.ceil(hh / S);
  const dist = new Float64Array(C * RR).fill(Infinity);
  const ok = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < C && r < RR && onFairway(h, (c + 0.5) * S, (r + 0.5) * S) && !h.water.some((q) => inRect(q, (c + 0.5) * S, (r + 0.5) * S));
  const cell = (p: { x: number; y: number }): number => Math.floor(p.y / S) * C + Math.floor(p.x / S);
  const start = cell(h.cup);
  dist[start] = 0;
  const q = [start];
  while (q.length) {
    const i = q.shift()!;
    const c = i % C;
    const r = Math.floor(i / C);
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => ok(c + dc, r + dr)).map(([dc, dr]) => (r + dr) * C + c + dc);
    // A pipe mouth is one step from wherever its far end is.
    for (const p of h.pipes) if (cell(p.b) === i) near.push(cell(p.a));
    for (const j of near) {
      if (dist[j] > dist[i] + 1) {
        dist[j] = dist[i] + 1;
        q.push(j);
      }
    }
  }
  return (x, y) => {
    const c = Math.max(0, Math.min(C - 1, Math.floor(x / S)));
    const r = Math.max(0, Math.min(RR - 1, Math.floor(y / S)));
    const d = dist[r * C + c];
    return (d === Infinity ? 999 : d * S) + Math.hypot(x - h.cup.x, y - h.cup.y) * 0.1;
  };
}

/** Picks a good shot from a spot: tries many aims and powers and keeps the one that ends nearest the cup. */
export function planShot(h: Hole, from: { x: number; y: number }, t0: number, rng: Rng, samples = 140): { angle: number; power: number; result: ReturnType<typeof simulateShot> } {
  const field = distanceField(h);
  let best = { angle: 0, power: 0.3, result: simulateShot(h, from, 0, 0.3, t0), score: Infinity };
  const direct = Math.atan2(h.cup.y - from.y, h.cup.x - from.x);
  for (let k = 0; k < samples; k++) {
    const angle = k < samples / 3 ? direct + (rng() - 0.5) * 0.6 : rng() * Math.PI * 2;
    const power = 0.12 + rng() * 0.88;
    const result = simulateShot(h, from, angle, power, t0);
    const score = result.state === "sunk" ? -1 : result.state === "water" ? 9999 : field(result.x, result.y);
    if (score < best.score) best = { angle, power, result, score };
    if (score < 0) break;
  }
  return best;
}
