/**
 * Swing Circuit physics: a robot on a grapple rope, side-on, in a fixed 120 Hz step. No three.js, no DOM.
 * x points right, y points up. Blocks are axis-aligned boxes; (x, y) is the bottom-left corner.
 */
import { circleRect, clamp } from "../kit/math";

export const DT = 1 / 120;
export const G = 20;
/** Robot radius. */
export const R = 0.45;
export const WALK = 3.2;
/** How far the grapple reaches. */
export const GRAB = 9;
export const MIN_LEN = 1.2;
export const MAX_LEN = 12;
/** Reel speed in units per second. */
export const REEL = 3;
export const DRAG = 0.06;
export const HOP = 7.5;
/** Seconds after leaving a ledge in which a tap still hops. */
export const COYOTE = 0.12;
export const MAX_SPEED = 30;
const BOUNCE = 15;
const BUNGEE_K = 55;
const RESTITUTION = 0.25;
const LAND_FRICTION = 6;

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type BlockKind = "solid" | "bounce" | "spike";
export type Block = Box & { kind?: BlockKind };
export type AnchorKind = "fixed" | "once" | "bungee" | "timed";
export type Anchor = Pt & {
  kind?: AnchorKind;
  /** Seconds a timed rope holds before it snaps. */
  life?: number;
  /** Slides back and forth by (dx, dy) around its centre. */
  move?: { dx: number; dy: number; period: number; phase?: number };
  /** Circles its centre at radius r. A negative period turns clockwise. */
  spin?: { r: number; period: number; phase?: number };
};
export type Wind = Box & { fx: number; fy: number };

export type Level = {
  name: string;
  world: number;
  /** Shown before the level starts. */
  hint: string;
  start: Pt;
  goal: Box;
  blocks: Block[];
  anchors: Anchor[];
  bolts: Pt[];
  par: number;
  /** Shows the reel button and lets Up/Down change the rope length. */
  reel?: boolean;
  wind?: Wind[];
  /** Gravity points up inside these boxes. */
  flips?: Box[];
  /** Key i opens door i. */
  keys?: Pt[];
  doors?: Box[];
  checkpoints?: Pt[];
  /** Height of a lava sea that ends the run on touch. */
  lava?: number;
  /** Air drag override (tests use 0). */
  drag?: number;
};

export type Input = { hold: boolean; reel: number };

export type SwingEvent = "grab" | "release" | "land" | "bounce" | "bolt" | "key" | "checkpoint" | "die" | "win" | "snap" | "hop";

type Saved = { x: number; y: number; used: boolean[]; keys: boolean[] };

export type State = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds since the level began (keeps running through respawns). */
  t: number;
  rope: { a: number; len: number; age: number } | null;
  ground: boolean;
  /** Seconds since last touching the ground. */
  air: number;
  /** Gravity sign: 1 normal, -1 flipped. */
  gs: number;
  prevHold: boolean;
  used: boolean[];
  lastRel: number;
  relT: number;
  bolts: boolean[];
  keys: boolean[];
  cp: number;
  saved: Saved;
  dead: boolean;
  won: boolean;
  deaths: number;
  /** Bottom and top of the playable world. */
  lo: number;
  hi: number;
  /** When present, step() records what happened for sound and particles. */
  events?: SwingEvent[];
  /** Impact speed of the last landing, for squash. */
  impact: number;
};

export function newState(L: Level, events = false): State {
  let lo = L.start.y;
  let hi = L.start.y;
  for (const b of L.blocks) {
    lo = Math.min(lo, b.y);
    hi = Math.max(hi, b.y + b.h);
  }
  for (const a of L.anchors) hi = Math.max(hi, a.y);
  const x = L.start.x;
  const y = L.start.y;
  return {
    x, y, vx: 0, vy: 0, t: 0, rope: null, ground: false, air: 0, gs: 1, prevHold: false,
    used: L.anchors.map(() => false), lastRel: -1, relT: -9,
    bolts: L.bolts.map(() => false), keys: (L.keys ?? []).map(() => false), cp: -1,
    saved: { x, y, used: L.anchors.map(() => false), keys: (L.keys ?? []).map(() => false) },
    dead: false, won: false, deaths: 0, lo: (L.lava ?? lo) - 6, hi: hi + 25,
    events: events ? [] : undefined, impact: 0,
  };
}

export function cloneState(s: State): State {
  return { ...s, rope: s.rope && { ...s.rope }, used: s.used.slice(), bolts: s.bolts.slice(), keys: s.keys.slice(), events: undefined };
}

export const inside = (x: number, y: number, b: Box): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

export function anchorPos(a: Anchor, t: number): Pt {
  let x = a.x;
  let y = a.y;
  if (a.move) {
    const s = Math.sin((Math.PI * 2 * t) / a.move.period + (a.move.phase ?? 0));
    x += a.move.dx * s;
    y += a.move.dy * s;
  }
  if (a.spin) {
    const ang = (Math.PI * 2 * t) / a.spin.period + (a.spin.phase ?? 0);
    x += a.spin.r * Math.cos(ang);
    y += a.spin.r * Math.sin(ang);
  }
  return { x, y };
}

/** The anchor a hold would grab right now, or -1. Prefers anchors ahead and skips the one just let go. */
export function target(s: State, L: Level): number {
  let best = -1;
  let bestScore = Infinity;
  L.anchors.forEach((a, i) => {
    if (s.used[i] || (i === s.lastRel && s.t - s.relT < 0.35)) return;
    const p = anchorPos(a, s.t);
    const d = Math.hypot(p.x - s.x, p.y - s.y);
    if (d > GRAB) return;
    const score = d + (p.x < s.x - 0.5 ? 5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

const emit = (s: State, e: SwingEvent): void => {
  s.events?.push(e);
};

function release(s: State, L: Level): void {
  if (!s.rope) return;
  const i = s.rope.a;
  if (L.anchors[i].kind === "once") s.used[i] = true;
  s.lastRel = i;
  s.relT = s.t;
  s.rope = null;
  emit(s, "release");
}

function die(s: State): void {
  s.dead = true;
  s.rope = null;
  s.deaths++;
  emit(s, "die");
}

/** Back to the last checkpoint (or the start). The clock keeps running. */
export function respawn(s: State): void {
  const k = s.saved;
  Object.assign(s, { x: k.x, y: k.y, vx: 0, vy: 0, rope: null, ground: false, air: 0, gs: 1, dead: false, used: k.used.slice(), keys: k.keys.slice(), lastRel: -1, prevHold: true });
}

export const openDoor = (s: State, i: number): boolean => s.keys[i] === true;

/** Advances the world by one fixed step. */
export function step(s: State, L: Level, inp: Input): void {
  if (s.dead || s.won) return;
  const dt = DT;
  s.t += dt;
  s.gs = L.flips?.some((f) => inside(s.x, s.y, f)) ? -1 : 1;
  const gs = s.gs;

  // A timed rope frays and snaps.
  if (s.rope) {
    s.rope.age += dt;
    const a = L.anchors[s.rope.a];
    if (a.kind === "timed" && s.rope.age > (a.life ?? 1.5)) {
      s.used[s.rope.a] = true;
      s.rope = null;
      emit(s, "snap");
    }
  }

  const press = inp.hold && !s.prevHold;
  s.prevHold = inp.hold;
  if (!inp.hold && s.rope) release(s, L);
  if (inp.hold && !s.rope) {
    const i = target(s, L);
    if (i >= 0) {
      const p = anchorPos(L.anchors[i], s.t);
      s.rope = { a: i, len: clamp(Math.hypot(p.x - s.x, p.y - s.y), MIN_LEN, MAX_LEN), age: 0 };
      emit(s, "grab");
    } else if (press && s.air < COYOTE) {
      s.vy = HOP * gs;
      s.air = COYOTE;
      emit(s, "hop");
    }
  }

  const rope = s.rope;
  const anchor = rope ? L.anchors[rope.a] : null;
  const ap = rope && anchor ? anchorPos(anchor, s.t) : null;

  // Reel in (+1) or out (-1). Reeling a taut rope keeps angular momentum, so it pumps speed.
  if (rope && ap && L.reel && inp.reel) {
    const nl = clamp(rope.len - inp.reel * REEL * dt, MIN_LEN, MAX_LEN);
    const dx = s.x - ap.x;
    const dy = s.y - ap.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6 && d >= rope.len - 0.02 && nl < rope.len && anchor!.kind !== "bungee") {
      const nx = dx / d;
      const ny = dy / d;
      const vr = s.vx * nx + s.vy * ny;
      const vt = (-s.vx * ny + s.vy * nx) * (rope.len / nl);
      s.vx = vr * nx - vt * ny;
      s.vy = vr * ny + vt * nx;
    }
    rope.len = nl;
  }

  let ax = 0;
  let ay = -G * gs;
  for (const w of L.wind ?? []) {
    if (inside(s.x, s.y, w)) {
      ax += w.fx;
      ay += w.fy;
    }
  }
  if (rope && ap && anchor!.kind === "bungee") {
    const dx = s.x - ap.x;
    const dy = s.y - ap.y;
    const d = Math.hypot(dx, dy);
    if (d > rope.len) {
      const nx = dx / d;
      const ny = dy / d;
      const vr = s.vx * nx + s.vy * ny;
      const f = BUNGEE_K * (d - rope.len) + 1.5 * vr;
      ax -= f * nx;
      ay -= f * ny;
    }
  }
  const drag = 1 - (L.drag ?? DRAG) * dt;

  // A taut rope in the air: step the swing angle directly (symplectic), so energy holds steady.
  let swung = false;
  if (rope && ap && anchor!.kind !== "bungee" && !s.ground) {
    const dx = s.x - ap.x;
    const dy = s.y - ap.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6 && d >= rope.len - 1e-3) {
      const nx = dx / d;
      const ny = dy / d;
      const prev = anchorPos(anchor!, s.t - dt);
      const avx = (ap.x - prev.x) / dt;
      const avy = (ap.y - prev.y) / dt;
      const rvx = s.vx - avx;
      const rvy = s.vy - avy;
      let vt = -rvx * ny + rvy * nx;
      const tension = (vt * vt) / rope.len + ax * nx + ay * ny;
      if (rvx * nx + rvy * ny >= -1e-3 && tension > 0) {
        vt = clamp((vt + (-ax * ny + ay * nx) * dt) * drag, -MAX_SPEED, MAX_SPEED);
        const th = Math.atan2(ny, nx) + (vt / rope.len) * dt;
        const cx = Math.cos(th);
        const cy = Math.sin(th);
        s.x = ap.x + cx * rope.len;
        s.y = ap.y + cy * rope.len;
        s.vx = avx - vt * cy;
        s.vy = avy + vt * cx;
        swung = true;
      }
    }
  }
  if (!swung) {
    s.vx += ax * dt;
    s.vy += ay * dt;
    s.vx *= drag;
    s.vy *= drag;
    if (s.ground) {
      // Walk forward on the ground; skid off extra speed after a landing.
      if (s.vx < WALK) s.vx = Math.min(WALK, s.vx + 14 * dt);
      else s.vx = WALK + (s.vx - WALK) * Math.exp(-LAND_FRICTION * dt);
    }
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > MAX_SPEED) {
      s.vx *= MAX_SPEED / sp;
      s.vy *= MAX_SPEED / sp;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }

  // The rope: a distance constraint that only pulls (slack when closer than its length).
  if (rope && ap) {
    const dx = s.x - ap.x;
    const dy = s.y - ap.y;
    const d = Math.hypot(dx, dy);
    const max = anchor!.kind === "bungee" ? rope.len * 2.2 : rope.len;
    if (d > max) {
      const nx = dx / d;
      const ny = dy / d;
      s.x = ap.x + nx * max;
      s.y = ap.y + ny * max;
      const vr = s.vx * nx + s.vy * ny;
      if (vr > 0) {
        s.vx -= vr * nx;
        s.vy -= vr * ny;
      }
    }
  }

  // Collisions with blocks and locked doors.
  const wasGround = s.ground;
  s.ground = false;
  const doors = L.doors ?? [];
  for (let pass = 0; pass < 2; pass++) {
    const n = L.blocks.length + doors.length;
    for (let i = 0; i < n; i++) {
      const isDoor = i >= L.blocks.length;
      if (isDoor && openDoor(s, i - L.blocks.length)) continue;
      const b: Block = isDoor ? doors[i - L.blocks.length] : L.blocks[i];
      const hit = circleRect(s.x, s.y, R, b);
      if (!hit) continue;
      if (b.kind === "spike") return die(s);
      s.x += hit.nx * hit.depth;
      s.y += hit.ny * hit.depth;
      const vn = s.vx * hit.nx + s.vy * hit.ny;
      const up = hit.ny * gs > 0.6;
      if (vn < 0) {
        if (b.kind === "bounce") {
          const out = Math.max(-vn, BOUNCE);
          s.vx += (out - vn) * hit.nx;
          s.vy += (out - vn) * hit.ny;
          emit(s, "bounce");
          continue;
        }
        const e = -vn > 3 ? RESTITUTION : 0;
        s.vx -= (1 + e) * vn * hit.nx;
        s.vy -= (1 + e) * vn * hit.ny;
        if (up && !wasGround && -vn > 4) {
          s.impact = -vn;
          emit(s, "land");
        }
      }
      if (up) s.ground = true;
    }
  }
  s.air = s.ground ? 0 : s.air + dt;

  if ((L.lava !== undefined && s.y - R < L.lava) || s.y < s.lo || s.y > s.hi) return die(s);

  L.bolts.forEach((b, i) => {
    if (!s.bolts[i] && Math.hypot(b.x - s.x, b.y - s.y) < R + 0.5) {
      s.bolts[i] = true;
      emit(s, "bolt");
    }
  });
  (L.keys ?? []).forEach((k, i) => {
    if (!s.keys[i] && Math.hypot(k.x - s.x, k.y - s.y) < R + 0.6) {
      s.keys[i] = true;
      emit(s, "key");
    }
  });
  (L.checkpoints ?? []).forEach((c, i) => {
    if (i > s.cp && Math.abs(c.x - s.x) < 1 && Math.abs(c.y - s.y) < 1.6) {
      s.cp = i;
      s.saved = { x: c.x, y: c.y, used: s.used.slice(), keys: s.keys.slice() };
      emit(s, "checkpoint");
    }
  });
  if (circleRect(s.x, s.y, R, L.goal)) {
    s.won = true;
    s.rope = null;
    emit(s, "win");
  }
}

/** Stars for a finished run: 1 for finishing, +1 for every bolt, +1 for beating par. */
export function stars(L: Level, s: State): number {
  return 1 + (s.bolts.every(Boolean) ? 1 : 0) + (s.t <= L.par ? 1 : 0);
}
