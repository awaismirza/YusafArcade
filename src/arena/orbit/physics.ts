/**
 * Orbit Slingshot physics. Pure and deterministic: no three.js, no DOM.
 * The probe moves under Newtonian gravity from every body (a = mu * d / |d|^3), integrated with
 * velocity Verlet at a fixed timestep. Bodies either sit still or ride circular rails, so their
 * positions are an exact function of time and every replay of the same launch is identical.
 */
import { mulberry32 } from "../kit/math";

/** Fixed physics step in seconds. The game, the preview line and the tests all use it. */
export const DT = 1 / 120;
export const PROBE_R = 0.16;
export const STAR_R = 0.75;
/** Weakest launch allowed: slower probes would just drift for ages. */
export const MIN_POW = 0.3;
const SOFT2 = 0.0004;

/** A circular rail: around a fixed point or around an earlier body. Angles in degrees, period in seconds (negative = clockwise). */
export type Rail = { around?: number; cx?: number; cy?: number; r: number; period: number; phase: number };
export type BodyKind = "planet" | "moon" | "star" | "hole" | "white";
export type Body = {
  kind: BodyKind;
  x?: number;
  y?: number;
  rail?: Rail;
  /** Solid radius (the event horizon for a black hole). */
  r: number;
  /** Gravity strength G*M. Negative pushes away (a white "repulsor" body). */
  mu: number;
  /** Atmosphere radius: inside it the probe loses speed (aerobraking). */
  atmo?: number;
  /** Drag rate per second inside the atmosphere. */
  drag?: number;
  color: number;
};
/** A ring of rocks with open gaps (degrees at t=0). The whole ring turns at `spin` degrees per second. */
export type Belt = { cx: number; cy: number; r: number; width: number; count: number; gaps: [number, number][]; spin: number; seed: number; size?: number };
export type Point = { x: number; y: number };
export type Gate = Point & { r: number };
export type Goal =
  | { type: "reach"; x: number; y: number; r: number; rail?: Rail }
  | { type: "orbit"; body: number; rIn: number; rOut: number; hold: number };
export type Burn = { t: number; dir: 1 | -1 };
export type Plan = { angle: number; power: number; burns: Burn[] };

export type Level = {
  name: string;
  tip: string;
  /** Playfield size, centred on the origin. Leaving it (well outside) means the probe escaped. */
  field: { w: number; h: number };
  probe: Point;
  /** Launch speed at full power. */
  vmax: number;
  /** Launches allowed per try (0 = unlimited). */
  launches: number;
  /** Thruster burns per launch (fuel). */
  burns: number;
  /** Speed change of one burn. */
  dv: number;
  /** Seconds of the predicted path shown while aiming. */
  preview: number;
  /** Flight time limit in seconds. */
  maxT: number;
  bodies: Body[];
  belts: Belt[];
  gates: Gate[];
  stars: Point[];
  goal: Goal;
  /** Third star: win using at most this many launches and burns. */
  par: { launches: number; fuel: number };
  /** Aim tolerance the tests guarantee: angle (deg), power and burn timing (s) either side of a solution. */
  tol: { deg: number; pow: number; t: number };
  /** A known solution for levels with burns (the tests search around it). */
  hint?: Plan;
};

export type Status = "aim" | "flying" | "won" | "crash" | "escaped" | "lost";
export type Rock = { a: number; rr: number; s: number };

export type Sim = {
  level: Level;
  n: number;
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  status: Status;
  /** What the probe hit, when status is "crash". */
  hit: BodyKind | "rock" | "";
  /** Index of the next checkpoint ring. */
  gate: number;
  got: boolean[];
  hold: number;
  burnsLeft: number;
  inAtmo: boolean;
  pos: Float64Array;
};

const D2R = Math.PI / 180;

/** Positions of every body at time t, written as x0,y0,x1,y1,... */
export function bodyPositions(level: Level, t: number, out: Float64Array): Float64Array {
  level.bodies.forEach((b, i) => {
    if (b.rail) {
      const p = railAt(b.rail, t, out);
      out[i * 2] = p.x;
      out[i * 2 + 1] = p.y;
    } else {
      out[i * 2] = b.x ?? 0;
      out[i * 2 + 1] = b.y ?? 0;
    }
  });
  return out;
}

/** Point on a rail at time t. `pos` must already hold the parent body's position. */
export function railAt(rail: Rail, t: number, pos: Float64Array): Point {
  const cx = rail.around !== undefined ? pos[rail.around * 2] : rail.cx ?? 0;
  const cy = rail.around !== undefined ? pos[rail.around * 2 + 1] : rail.cy ?? 0;
  const a = rail.phase * D2R + (Math.PI * 2 * t) / rail.period;
  return { x: cx + rail.r * Math.cos(a), y: cy + rail.r * Math.sin(a) };
}

const rockCache = new WeakMap<Belt, Rock[]>();
/** The rocks of a belt (fixed by its seed). Angles in radians at t=0. */
export function rocksOf(belt: Belt): Rock[] {
  let rocks = rockCache.get(belt);
  if (rocks) return rocks;
  rocks = [];
  const rng = mulberry32(belt.seed);
  const inGap = (deg: number): boolean => belt.gaps.some(([a, b]) => deg >= a && deg <= b);
  for (let i = 0; i < belt.count; i++) {
    let deg = 0;
    for (let k = 0; k < 40; k++) {
      deg = (i + rng()) * (360 / belt.count);
      if (!inGap(deg)) break;
    }
    if (inGap(deg)) continue;
    rocks.push({ a: deg * D2R, rr: belt.r + (rng() - 0.5) * belt.width, s: (belt.size ?? 0.45) * (0.65 + rng() * 0.7) });
  }
  rockCache.set(belt, rocks);
  return rocks;
}

/** Goal ring/station position at the sim's current time (pos must be current). */
export function goalPos(level: Level, pos: Float64Array, t: number): Point {
  const g = level.goal;
  if (g.type === "orbit") return { x: pos[g.body * 2], y: pos[g.body * 2 + 1] };
  return g.rail ? railAt(g.rail, t, pos) : { x: g.x, y: g.y };
}

export function createSim(level: Level): Sim {
  const sim: Sim = {
    level, n: 0, t: 0, x: level.probe.x, y: level.probe.y, vx: 0, vy: 0, ax: 0, ay: 0, status: "aim", hit: "",
    gate: 0, got: level.stars.map(() => false), hold: 0, burnsLeft: level.burns, inAtmo: false, pos: new Float64Array(level.bodies.length * 2),
  };
  bodyPositions(level, 0, sim.pos);
  return sim;
}

export function cloneSim(s: Sim): Sim {
  return { ...s, got: s.got.slice(), pos: s.pos.slice() };
}

function accel(s: Sim): void {
  let ax = 0, ay = 0;
  const { bodies } = s.level;
  for (let i = 0; i < bodies.length; i++) {
    const dx = s.pos[i * 2] - s.x, dy = s.pos[i * 2 + 1] - s.y;
    const d2 = dx * dx + dy * dy + SOFT2;
    const k = bodies[i].mu / (d2 * Math.sqrt(d2));
    ax += dx * k;
    ay += dy * k;
  }
  s.ax = ax;
  s.ay = ay;
}

/** Launch velocity for an aim (angle in degrees, power 0..1). */
export function launchVelocity(level: Level, angle: number, power: number): Point {
  const v = level.vmax * Math.max(MIN_POW, Math.min(1, power));
  return { x: Math.cos(angle * D2R) * v, y: Math.sin(angle * D2R) * v };
}

export function launch(s: Sim, angle: number, power: number): void {
  const v = launchVelocity(s.level, angle, power);
  s.vx = v.x;
  s.vy = v.y;
  s.status = "flying";
  accel(s);
}

/** Fires one thruster burn along (1) or against (-1) the direction of travel. */
export function burn(s: Sim, dir: 1 | -1): boolean {
  if (s.status !== "flying" || s.burnsLeft <= 0) return false;
  const sp = Math.hypot(s.vx, s.vy);
  if (sp < 1e-6) return false;
  // A retro burn never reverses the probe: it can at most bring it nearly to a stop.
  const dv = dir > 0 ? s.level.dv : -Math.min(s.level.dv, sp * 0.95);
  s.vx += (s.vx / sp) * dv;
  s.vy += (s.vy / sp) * dv;
  s.burnsLeft--;
  return true;
}

/** Advances the probe one fixed step and resolves collisions, pickups, checkpoints and the goal. */
export function step(s: Sim): void {
  if (s.status !== "flying") return;
  const L = s.level;
  const dt = DT;
  s.x += s.vx * dt + 0.5 * s.ax * dt * dt;
  s.y += s.vy * dt + 0.5 * s.ay * dt * dt;
  const ax0 = s.ax, ay0 = s.ay;
  s.n++;
  s.t = s.n * DT;
  bodyPositions(L, s.t, s.pos);
  accel(s);
  s.vx += 0.5 * (ax0 + s.ax) * dt;
  s.vy += 0.5 * (ay0 + s.ay) * dt;

  s.inAtmo = false;
  for (let i = 0; i < L.bodies.length; i++) {
    const b = L.bodies[i];
    const d = Math.hypot(s.x - s.pos[i * 2], s.y - s.pos[i * 2 + 1]);
    if (d < b.r + (b.kind === "hole" ? 0 : PROBE_R)) {
      s.status = "crash";
      s.hit = b.kind;
      return;
    }
    if (b.atmo && d < b.atmo) {
      // Air drag bleeds off any speed above the local circular-orbit speed, so a probe that dips in
      // settles into a low orbit instead of spiralling down. Exponential decay keeps it stable at any speed.
      const sp = Math.hypot(s.vx, s.vy);
      const vc = Math.sqrt(Math.max(0, b.mu) / d);
      if (sp > vc) {
        const f = (vc + (sp - vc) * Math.exp(-(b.drag ?? 0.5) * dt)) / sp;
        s.vx *= f;
        s.vy *= f;
      }
      s.inAtmo = true;
    }
  }
  for (const belt of L.belts) {
    const dx = s.x - belt.cx, dy = s.y - belt.cy;
    const d = Math.hypot(dx, dy);
    if (Math.abs(d - belt.r) > belt.width / 2 + 0.8) continue;
    const turn = belt.spin * D2R * s.t;
    for (const r of rocksOf(belt)) {
      const rx = belt.cx + Math.cos(r.a + turn) * r.rr, ry = belt.cy + Math.sin(r.a + turn) * r.rr;
      if ((s.x - rx) ** 2 + (s.y - ry) ** 2 < (r.s + PROBE_R) ** 2) {
        s.status = "crash";
        s.hit = "rock";
        return;
      }
    }
  }
  for (let i = 0; i < L.stars.length; i++) {
    if (!s.got[i] && (s.x - L.stars[i].x) ** 2 + (s.y - L.stars[i].y) ** 2 < STAR_R * STAR_R) s.got[i] = true;
  }
  const gate = L.gates[s.gate];
  if (gate && (s.x - gate.x) ** 2 + (s.y - gate.y) ** 2 < gate.r * gate.r) s.gate++;
  if (s.gate >= L.gates.length) {
    const g = L.goal;
    const gp = goalPos(L, s.pos, s.t);
    const d = Math.hypot(s.x - gp.x, s.y - gp.y);
    if (g.type === "reach") {
      if (d < g.r) s.status = "won";
    } else if (d >= g.rIn && d <= g.rOut) {
      s.hold += dt;
      if (s.hold >= g.hold) s.status = "won";
    } else s.hold = 0;
    if (s.status === "won") return;
  }
  const hw = L.field.w / 2, hh = L.field.h / 2;
  const ox = Math.abs(s.x) / hw, oy = Math.abs(s.y) / hh;
  const out = Math.max(ox, oy);
  if (out > 1.5 || (out > 1.06 && s.x * s.vx + s.y * s.vy > 0)) s.status = "escaped";
  else if (s.t >= L.maxT) s.status = "lost";
}

/** Runs a whole flight from a plan. Burns fire at the step nearest their time. */
export function simulate(level: Level, plan: Plan): Sim {
  const s = createSim(level);
  launch(s, plan.angle, plan.power);
  const burns = plan.burns.map((b) => ({ n: Math.round(b.t / DT), dir: b.dir })).sort((a, b) => a.n - b.n);
  let k = 0;
  while (s.status === "flying") {
    while (k < burns.length && burns[k].n <= s.n) burn(s, burns[k++].dir);
    step(s);
  }
  return s;
}

/** Stars a winning flight earns: 1 for arriving, +1 for every data star, +1 for staying within par. */
export function starsFor(level: Level, s: Sim, launchesUsed: number): number {
  if (s.status !== "won") return 0;
  const all = s.got.every(Boolean);
  const par = launchesUsed <= level.par.launches && level.burns - s.burnsLeft <= level.par.fuel;
  return 1 + (all ? 1 : 0) + (par ? 1 : 0);
}

/** Total energy per unit mass for a probe around fixed bodies (used by the integrator tests). */
export function energy(s: Sim): number {
  let e = 0.5 * (s.vx * s.vx + s.vy * s.vy);
  s.level.bodies.forEach((b, i) => {
    e -= b.mu / Math.hypot(s.x - s.pos[i * 2], s.y - s.pos[i * 2 + 1]);
  });
  return e;
}
