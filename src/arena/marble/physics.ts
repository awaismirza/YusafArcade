/**
 * Marble Summit physics: a solid sphere rolling over boxes in 3D. No three.js, no DOM.
 * The player tilts gravity; the marble rolls (5/7 of the slope pull, as a solid sphere does),
 * bounces off walls and bumpers, rides moving and spinning platforms and falls off edges.
 * step() is a fixed-timestep, deterministic update, so tests can drive it exactly like the game does.
 */

export type V3 = { x: number; y: number; z: number };
export type Surf = "normal" | "ice" | "sticky" | "jump" | "belt" | "crumble" | "wall" | "gate";

export interface Block {
  /** Centre and half extents (local axes, before rotation). */
  c: V3;
  h: V3;
  pitch?: number;
  yaw?: number;
  roll?: number;
  surf?: Surf;
  /** Belt velocity in the block's local frame (x, z). */
  belt?: { x: number; z: number };
  /** Oscillation: centre moves by amp * sin(2πt / period + phase). */
  move?: { x?: number; y?: number; z?: number; period: number; phase?: number };
  /** Spin around the vertical axis, radians per second. */
  spin?: number;
  /** A gate: solid until switch `gate` is pressed. */
  gate?: number;
  id?: string;
}
export interface Bumper { x: number; y: number; z: number; r: number }
export interface Zone {
  kind: "wind" | "check" | "switch";
  c: V3;
  h: V3;
  /** Wind acceleration. */
  f?: V3;
  /** Switch number (opens gates with the same number). */
  id?: number;
}
export interface Waypoint {
  x: number;
  z: number;
  /** Target speed (m/s). */
  s?: number;
  /** Arrival radius. */
  r?: number;
  /** Keep full speed through this point instead of slowing down. */
  pass?: boolean;
  /** x, z are relative to this moving block's centre. */
  ride?: string;
  /** Hold position until block `id`'s centre (x, y, z, any given) or spin angle (mod π) is within d. */
  wait?: { id: string; x?: number; y?: number; z?: number; yaw?: number; d: number };
}
export interface Level {
  name: string;
  world: number;
  /** Par time, seconds. */
  par: number;
  hint: string;
  start: V3;
  goal: V3;
  blocks: Block[];
  bumpers: Bumper[];
  zones: Zone[];
  gems: V3[];
  /** Autopilot route used by the tests to prove the level can be finished (and every gem taken). */
  route: Waypoint[];
}

export const R = 0.35;
export const DT = 1 / 120;
export const G = 20;
/** Largest tilt of the world, radians. */
export const TILT = 0.35;
export const JUMP = 9;
const MAX_SPEED = 18;
const ROLL = 5 / 7;
const GOAL_R = 0.85;
const GEM_R = 0.75;

const SURF: Record<Surf, { drag: number; e: number; grip: number }> = {
  normal: { drag: 0.45, e: 0.3, grip: 0.6 },
  ice: { drag: 0.03, e: 0.3, grip: 0.12 },
  sticky: { drag: 3.2, e: 0.05, grip: 1 },
  jump: { drag: 0.45, e: 0.3, grip: 0.6 },
  belt: { drag: 2.2, e: 0.3, grip: 0.8 },
  crumble: { drag: 0.45, e: 0.25, grip: 0.6 },
  wall: { drag: 0.45, e: 0.5, grip: 0.6 },
  gate: { drag: 0.45, e: 0.5, grip: 0.6 },
};

export type Event =
  | { k: "land"; speed: number }
  | { k: "bump"; speed: number; at: V3 }
  | { k: "jump"; at: V3 }
  | { k: "gem"; i: number }
  | { k: "switch"; id: number }
  | { k: "check"; i: number }
  | { k: "crumble"; i: number }
  | { k: "goal" }
  | { k: "fall" };

export interface Ball { p: V3; v: V3; w: V3; grounded: boolean; n: V3; surf: Surf; carry: V3 }
export interface Run {
  t: number;
  ball: Ball;
  gems: boolean[];
  switches: boolean[];
  /** Per block: -1 untouched, else seconds since the marble first touched it (crumble tiles). */
  crumble: number[];
  check: V3;
  checkIndex: number;
  status: "play" | "won" | "fell";
  events: Event[];
}

export const CRUMBLE_TIME = 0.55;
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V3): number => Math.sqrt(dot(a, a));

/** Rotation matrix (row-major 3x3) for Ry(yaw)·Rx(pitch)·Rz(roll). Columns are the local axes in world space. */
export function rotation(pitch: number, yaw: number, roll: number): number[] {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  // Ry·Rx
  const a = [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
  // ·Rz
  return [
    a[0] * cz + a[1] * sz, -a[0] * sz + a[1] * cz, a[2],
    a[3] * cz + a[4] * sz, -a[3] * sz + a[4] * cz, a[5],
    a[6] * cz + a[7] * sz, -a[6] * sz + a[7] * cz, a[8],
  ];
}
const mul = (m: number[], v: V3): V3 => v3(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[3] * v.x + m[4] * v.y + m[5] * v.z, m[6] * v.x + m[7] * v.y + m[8] * v.z);
const mulT = (m: number[], v: V3): V3 => v3(m[0] * v.x + m[3] * v.y + m[6] * v.z, m[1] * v.x + m[4] * v.y + m[7] * v.z, m[2] * v.x + m[5] * v.y + m[8] * v.z);

export interface Pose { c: V3; yaw: number; vel: V3; spin: number; m: number[] }
const staticRot = new WeakMap<Block, number[]>();

/** Where a block is at time t, how fast it moves and its rotation. */
export function pose(b: Block, t: number): Pose {
  let c = b.c;
  let vel = v3();
  if (b.move) {
    const w = (Math.PI * 2) / b.move.period;
    const ph = w * t + (b.move.phase ?? 0);
    const s = Math.sin(ph), co = Math.cos(ph) * w;
    c = v3(b.c.x + (b.move.x ?? 0) * s, b.c.y + (b.move.y ?? 0) * s, b.c.z + (b.move.z ?? 0) * s);
    vel = v3((b.move.x ?? 0) * co, (b.move.y ?? 0) * co, (b.move.z ?? 0) * co);
  }
  const spin = b.spin ?? 0;
  const yaw = (b.yaw ?? 0) + spin * t;
  let m: number[];
  if (spin) m = rotation(b.pitch ?? 0, yaw, b.roll ?? 0);
  else {
    m = staticRot.get(b) ?? rotation(b.pitch ?? 0, yaw, b.roll ?? 0);
    staticRot.set(b, m);
  }
  return { c, yaw, vel, spin, m };
}

/** Is the block solid right now? */
export function solid(run: Run, level: Level, i: number): boolean {
  const b = level.blocks[i];
  if (b.gate !== undefined && run.switches[b.gate]) return false;
  return !(b.surf === "crumble" && run.crumble[i] >= CRUMBLE_TIME);
}

export function lowest(level: Level): number {
  let y = Infinity;
  for (const b of level.blocks) y = Math.min(y, b.c.y - Math.max(b.h.x, b.h.y, b.h.z) - Math.abs(b.move?.y ?? 0));
  return y - 5;
}

export function newRun(level: Level): Run {
  const switches: boolean[] = [];
  for (const z of level.zones) if (z.kind === "switch") switches[z.id ?? 0] = false;
  const run: Run = {
    t: 0,
    ball: { p: v3(), v: v3(), w: v3(), grounded: false, n: v3(0, 1, 0), surf: "normal", carry: v3() },
    gems: level.gems.map(() => false),
    switches,
    crumble: level.blocks.map(() => -1),
    check: { ...level.start },
    checkIndex: -1,
    status: "play",
    events: [],
  };
  respawn(run);
  return run;
}

/** Puts the marble back on the last checkpoint and rebuilds crumbled tiles. */
export function respawn(run: Run): void {
  const b = run.ball;
  b.p = v3(run.check.x, run.check.y + R + 0.02, run.check.z);
  b.v = v3();
  b.w = v3();
  b.carry = v3();
  b.grounded = false;
  run.crumble.fill(-1);
  run.status = "play";
}

const inBox = (p: V3, c: V3, h: V3, pad = 0): boolean => Math.abs(p.x - c.x) <= h.x + pad && Math.abs(p.y - c.y) <= h.y + pad && Math.abs(p.z - c.z) <= h.z + pad;

/**
 * One fixed step. tilt is the world-space tilt input (x right, z towards the camera), length ≤ 1.
 */
export function step(run: Run, level: Level, tilt: { x: number; z: number }, dt = DT): void {
  if (run.status !== "play") return;
  const b = run.ball;
  run.t += dt;
  const t = run.t;
  let tx = tilt.x, tz = tilt.z;
  const tm = Math.hypot(tx, tz);
  if (tm > 1) {
    tx /= tm;
    tz /= tm;
  }
  const s = Math.sin(TILT);
  const a = v3(G * s * tx, -G * Math.sqrt(1 - s * s * Math.min(1, tm * tm)), G * s * tz);
  for (const z of level.zones) {
    if (z.kind === "wind" && z.f && inBox(b.p, z.c, z.h)) {
      a.x += z.f.x;
      a.y += z.f.y;
      a.z += z.f.z;
    }
  }
  const sf = SURF[b.surf];
  if (b.grounded) {
    // A rolling solid sphere only feels 5/7 of the pull along the surface.
    const an = dot(a, b.n);
    a.x = an * b.n.x + (a.x - an * b.n.x) * ROLL;
    a.y = an * b.n.y + (a.y - an * b.n.y) * ROLL;
    a.z = an * b.n.z + (a.z - an * b.n.z) * ROLL;
    // Rolling resistance acts in the frame of the surface (belts and platforms carry the marble).
    const u = b.carry;
    const r = v3(b.v.x - u.x, b.v.y - u.y, b.v.z - u.z);
    const rn = dot(r, b.n);
    const k = Math.exp(-sf.drag * dt);
    b.v.x = u.x + rn * b.n.x + (r.x - rn * b.n.x) * k;
    b.v.y = u.y + rn * b.n.y + (r.y - rn * b.n.y) * k;
    b.v.z = u.z + rn * b.n.z + (r.z - rn * b.n.z) * k;
  } else {
    const k = Math.exp(-0.04 * dt);
    b.v.x *= k;
    b.v.z *= k;
  }
  b.v.x += a.x * dt;
  b.v.y += a.y * dt;
  b.v.z += a.z * dt;
  const sp = len(b.v);
  if (sp > MAX_SPEED) {
    b.v.x *= MAX_SPEED / sp;
    b.v.y *= MAX_SPEED / sp;
    b.v.z *= MAX_SPEED / sp;
  }
  b.p.x += b.v.x * dt;
  b.p.y += b.v.y * dt;
  b.p.z += b.v.z * dt;

  // ---- collisions
  let ground: { n: V3; surf: Surf; u: V3; i: number } | null = null;
  const wasGrounded = b.grounded;
  let landSpeed = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < level.blocks.length; i++) {
      const bl = level.blocks[i];
      if (!solid(run, level, i)) continue;
      const ps = pose(bl, t);
      const dx = b.p.x - ps.c.x, dy = b.p.y - ps.c.y, dz = b.p.z - ps.c.z;
      const reach = Math.abs(bl.h.x) + Math.abs(bl.h.y) + Math.abs(bl.h.z) + R;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const l = mulT(ps.m, v3(dx, dy, dz));
      const q = v3(Math.max(-bl.h.x, Math.min(bl.h.x, l.x)), Math.max(-bl.h.y, Math.min(bl.h.y, l.y)), Math.max(-bl.h.z, Math.min(bl.h.z, l.z)));
      const d = v3(l.x - q.x, l.y - q.y, l.z - q.z);
      const dist = len(d);
      if (dist >= R) continue;
      let nl: V3;
      let depth: number;
      if (dist > 1e-9) {
        nl = v3(d.x / dist, d.y / dist, d.z / dist);
        depth = R - dist;
      } else {
        const ex = bl.h.x - Math.abs(l.x), ey = bl.h.y - Math.abs(l.y), ez = bl.h.z - Math.abs(l.z);
        if (ey <= ex && ey <= ez) nl = v3(0, Math.sign(l.y) || 1, 0), depth = ey + R;
        else if (ex <= ez) nl = v3(Math.sign(l.x) || 1, 0, 0), depth = ex + R;
        else nl = v3(0, 0, Math.sign(l.z) || 1), depth = ez + R;
      }
      const n = mul(ps.m, nl);
      b.p.x += n.x * depth;
      b.p.y += n.y * depth;
      b.p.z += n.z * depth;
      // Velocity of the surface where the marble touches it.
      const cw = mul(ps.m, q);
      const u = v3(ps.vel.x + ps.spin * cw.z, ps.vel.y, ps.vel.z - ps.spin * cw.x);
      if (bl.belt) {
        const bw = mul(ps.m, v3(bl.belt.x, 0, bl.belt.z));
        u.x += bw.x;
        u.y += bw.y;
        u.z += bw.z;
      }
      const surf = bl.surf ?? "normal";
      const r = v3(b.v.x - u.x, b.v.y - u.y, b.v.z - u.z);
      const vn = dot(r, n);
      if (vn < 0) {
        const e = vn < -2.5 ? SURF[surf].e : 0;
        b.v.x -= (1 + e) * vn * n.x;
        b.v.y -= (1 + e) * vn * n.y;
        b.v.z -= (1 + e) * vn * n.z;
        if (n.y > 0.55) landSpeed = Math.max(landSpeed, -vn);
        else if (vn < -2) run.events.push({ k: "bump", speed: -vn, at: { ...b.p } });
      }
      if (n.y > 0.55 && (!ground || n.y > ground.n.y)) ground = { n, surf, u, i };
    }
    for (const bu of level.bumpers) {
      if (b.p.y < bu.y - R || b.p.y > bu.y + 0.9 + R) continue;
      const dx = b.p.x - bu.x, dz = b.p.z - bu.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= bu.r + R || dist < 1e-6) continue;
      const nx = dx / dist, nz = dz / dist;
      b.p.x = bu.x + nx * (bu.r + R);
      b.p.z = bu.z + nz * (bu.r + R);
      const vn = b.v.x * nx + b.v.z * nz;
      // Bumpers kick: they always throw the marble out at least 6 m/s.
      const out = Math.max(6, -vn * 1.1);
      b.v.x += (out - vn) * nx;
      b.v.z += (out - vn) * nz;
      run.events.push({ k: "bump", speed: out, at: { ...b.p } });
    }
  }

  b.grounded = !!ground;
  if (ground) {
    b.n = ground.n;
    b.surf = ground.surf;
    // Grip: a change in the surface's velocity drags the marble with it.
    const g = SURF[ground.surf].grip;
    b.v.x += (ground.u.x - b.carry.x) * g;
    b.v.z += (ground.u.z - b.carry.z) * g;
    b.carry = ground.u;
    if (!wasGrounded && landSpeed > 2) run.events.push({ k: "land", speed: landSpeed });
    if (ground.surf === "jump") {
      const vn = dot(b.v, ground.n);
      if (vn < JUMP) {
        b.v.x += (JUMP - vn) * ground.n.x;
        b.v.y += (JUMP - vn) * ground.n.y;
        b.v.z += (JUMP - vn) * ground.n.z;
        b.grounded = false;
        run.events.push({ k: "jump", at: { ...b.p } });
      }
    }
    if (ground.surf === "crumble" && run.crumble[ground.i] < 0) {
      run.crumble[ground.i] = 0;
      run.events.push({ k: "crumble", i: ground.i });
    }
    // Spin of a rolling marble: ω = n × v_rel / R.
    const rx = b.v.x - ground.u.x, ry = b.v.y - ground.u.y, rz = b.v.z - ground.u.z;
    const n = ground.n;
    b.w = v3((n.y * rz - n.z * ry) / R, (n.z * rx - n.x * rz) / R, (n.x * ry - n.y * rx) / R);
  }
  for (let i = 0; i < run.crumble.length; i++) if (run.crumble[i] >= 0) run.crumble[i] += dt;

  // ---- pickups and zones
  level.gems.forEach((g, i) => {
    if (run.gems[i]) return;
    const dx = b.p.x - g.x, dy = b.p.y - g.y, dz = b.p.z - g.z;
    if (dx * dx + dy * dy + dz * dz < GEM_R * GEM_R) {
      run.gems[i] = true;
      run.events.push({ k: "gem", i });
    }
  });
  level.zones.forEach((z, i) => {
    if (z.kind === "wind" || !inBox(b.p, z.c, z.h, R)) return;
    if (z.kind === "switch") {
      const id = z.id ?? 0;
      if (!run.switches[id]) {
        run.switches[id] = true;
        run.events.push({ k: "switch", id });
      }
    } else if (run.checkIndex < i) {
      run.checkIndex = i;
      run.check = v3(z.c.x, z.c.y - z.h.y, z.c.z);
      run.events.push({ k: "check", i });
    }
  });
  const gx = b.p.x - level.goal.x, gz = b.p.z - level.goal.z, gy = b.p.y - level.goal.y;
  if (gx * gx + gz * gz < GOAL_R * GOAL_R && gy > -0.2 && gy < 1.4) {
    run.status = "won";
    run.events.push({ k: "goal" });
  } else if (b.p.y < lowest(level)) {
    run.status = "fell";
    run.events.push({ k: "fall" });
  }
}

/** Stars: 1 for finishing, +1 at or under par, +1 for every gem. */
export function starsFor(level: Level, time: number, gems: number): number {
  return 1 + (time <= level.par ? 1 : 0) + (gems >= level.gems.length ? 1 : 0);
}
