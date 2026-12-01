/**
 * Span Works truss physics. Pure TypeScript: no three.js, no DOM, fully deterministic.
 *
 * The bridge is a 2D truss solved with extended position-based dynamics (XPBD): every member is a compliant
 * distance constraint, so the solver's Lagrange multiplier is a real axial force (tension positive). Members
 * break when the smoothed force passes the material's tension or compression limit; compression strength drops
 * with length (long struts buckle). Cables only resist stretching. Vehicles are two wheel particles joined by a
 * rigid chassis; wheels roll on road members and push their weight into the joints at either end.
 */

export type Mat = "road" | "wood" | "steel" | "cable";
export type P = { x: number; y: number };
export type Beam = { a: P; b: P; m: Mat };
export type Rect = { x0: number; x1: number; y0: number; y1: number };
export type VehicleKind = "car" | "van" | "truck" | "bus";

export type MatSpec = { name: string; cost: number; maxLen: number; density: number; stiff: number; tension: number; compress: number };

/** cost is coins per metre, density is mass per metre, stiff is EA (force per unit strain). */
export const MATS: Record<Mat, MatSpec> = {
  road: { name: "Road", cost: 20, maxLen: 2.3, density: 0.05, stiff: 3000, tension: 40, compress: 40 },
  wood: { name: "Wood", cost: 10, maxLen: 2.9, density: 0.025, stiff: 1800, tension: 24, compress: 20 },
  steel: { name: "Steel", cost: 24, maxLen: 4.3, density: 0.045, stiff: 7000, tension: 64, compress: 56 },
  cable: { name: "Cable", cost: 9, maxLen: 8.1, density: 0.01, stiff: 5000, tension: 54, compress: 0 },
};
export const MAT_ORDER: Mat[] = ["road", "wood", "steel", "cable"];

export const VEHICLES: Record<VehicleKind, { name: string; mass: number; base: number; r: number; speed: number }> = {
  car: { name: "Car", mass: 1, base: 1.3, r: 0.3, speed: 2.6 },
  van: { name: "Van", mass: 1.8, base: 1.6, r: 0.33, speed: 2.4 },
  bus: { name: "Bus", mass: 2.6, base: 2.2, r: 0.36, speed: 2.1 },
  truck: { name: "Truck", mass: 3, base: 2.2, r: 0.4, speed: 1.9 },
};

export type Level = {
  name: string;
  hint: string;
  /** Bank edges. Each is an anchor at road height; the bank is solid rock below and behind it. */
  left: P;
  right: P;
  /** Water (or riverbed) height. A wheel below it has fallen in. */
  floor: number;
  /** Buildable area (grid points inclusive). */
  grid: Rect;
  /** Extra fixed anchors (cliff faces, tower tops). */
  anchors: P[];
  /** Concrete columns: an anchor on top, solid rock down to the floor. Towers stand on banks the same way. */
  piers: P[];
  mats: Mat[];
  budget: number;
  /** Cost for the "under budget" star. */
  target: number;
  vehicles: VehicleKind[];
  /** Prebuilt beams: free, cannot be removed. */
  pre: Beam[];
  /** Boat channels: nothing may be built inside. */
  clear: Rect[];
  /** Peak gust force per metre of member (0 = calm). */
  wind: number;
  /** Most new joints the player may add (pivot count), or 0 for no limit. */
  maxJoints: number;
};

export const GRAVITY = 9.81;
/** Fixed simulation step (seconds). Each step is one XPBD substep with a single solver pass. */
export const DT = 1 / 600;
export const TIME_LIMIT = 60;
const PIER_HALF = 0.35;

export const beamLen = (b: { a: P; b: P }): number => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y);
export const beamCost = (b: Beam): number => Math.round(beamLen(b) * MATS[b.m].cost);
export const designCost = (beams: Beam[]): number => beams.reduce((s, b) => s + beamCost(b), 0);
const key = (p: P): string => `${p.x},${p.y}`;
const same = (a: P, b: P): boolean => a.x === b.x && a.y === b.y;
export const samePair = (p: { a: P; b: P }, q: { a: P; b: P }): boolean => (same(p.a, q.a) && same(p.b, q.b)) || (same(p.a, q.b) && same(p.b, q.a));

/** Every fixed point of a level: both bank edges, extra anchors and the top of each pier or tower. */
export function levelAnchors(l: Level): P[] {
  return [l.left, l.right, ...l.anchors, ...l.piers];
}
export const isAnchor = (l: Level, p: P): boolean => levelAnchors(l).some((a) => same(a, p));

/** Solid rock: both banks and every pier column. */
export function rocks(l: Level): Rect[] {
  const r: Rect[] = [
    { x0: -999, x1: l.left.x, y0: -999, y1: l.left.y },
    { x0: l.right.x, x1: 999, y0: -999, y1: l.right.y },
  ];
  for (const p of l.piers) r.push({ x0: p.x - PIER_HALF, x1: p.x + PIER_HALF, y0: -999, y1: p.y });
  return r;
}

/** True when the segment passes through the inside of the rectangle (touching its edges is fine). */
export function segHitsRect(a: P, b: P, r: Rect, e = 0.02): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const edges: [number, number][] = [
    [-dx, a.x - (r.x0 + e)],
    [dx, r.x1 - e - a.x],
    [-dy, a.y - (r.y0 + e)],
    [dy, r.y1 - e - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return t1 - t0 > 1e-6;
}

/** New joints a design adds (points that are not anchors). */
export function freeJoints(l: Level, beams: Beam[]): number {
  const s = new Set<string>();
  for (const b of [...l.pre, ...beams]) for (const p of [b.a, b.b]) if (!isAnchor(l, p)) s.add(key(p));
  return s.size;
}

/** Why a beam cannot be built, or null when it can. A beam over an existing player beam replaces it (not an error). */
export function checkBeam(l: Level, beams: Beam[], b: Beam): string | null {
  if (!l.mats.includes(b.m)) return `No ${MATS[b.m].name.toLowerCase()} on this level`;
  for (const p of [b.a, b.b]) {
    if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return "Joints sit on the grid";
    if (p.x < l.grid.x0 || p.x > l.grid.x1 || p.y < l.grid.y0 || p.y > l.grid.y1) return "Outside the building area";
  }
  if (same(b.a, b.b)) return "Too short";
  const len = beamLen(b);
  if (len > MATS[b.m].maxLen + 1e-9) return `${MATS[b.m].name} reaches ${MATS[b.m].maxLen} m at most`;
  if (l.pre.some((q) => samePair(q, b))) return "Already built";
  // Banks are solid; slim piers and towers only block joints, so cables can leave a tower top.
  for (const r of rocks(l).slice(0, 2)) if (segHitsRect(b.a, b.b, r)) return "That goes into rock";
  for (const r of rocks(l).slice(2)) for (const q of [b.a, b.b]) if (q.x > r.x0 && q.x < r.x1 && q.y < r.y1) return "That joint is inside a pier";
  for (const r of l.clear) if (segHitsRect(b.a, b.b, r, 0)) return "Keep the boat channel clear";
  if (l.maxJoints > 0) {
    const others = beams.filter((q) => !samePair(q, b));
    if (freeJoints(l, [...others, b]) > l.maxJoints) return `Only ${l.maxJoints} new joints here`;
  }
  return null;
}

/** Adds a beam (replacing a player beam on the same pair). Returns the new list, or the error. */
export function placeBeam(l: Level, beams: Beam[], b: Beam): Beam[] | string {
  const err = checkBeam(l, beams, b);
  if (err) return err;
  return [...beams.filter((q) => !samePair(q, b)), b];
}

// ------------------------------------------------------------------------------------------------ simulation

export type Joint = { x: number; y: number; px: number; py: number; w: number; area: number; fixed: boolean };
export type Member = {
  a: number;
  b: number;
  m: Mat;
  rest: number;
  comp: number;
  tLim: number;
  cLim: number;
  /** Smoothed axial force, tension positive. */
  force: number;
  broken: boolean;
  pre: boolean;
};
export type Wheel = { x: number; y: number; px: number; py: number; w: number; r: number };
export type Vehicle = { kind: VehicleKind; front: Wheel; rear: Wheel; base: number; speed: number; checkX: number; checkT: number };
export type Status = "running" | "won" | "lost";
export type Sim = {
  level: Level;
  joints: Joint[];
  members: Member[];
  vehicles: Vehicle[];
  ground: [P, P][];
  t: number;
  steps: number;
  status: Status;
  reason: string;
  /** Members in the order they broke. */
  breaks: number[];
  firstBreakT: number;
  /** Highest stress ratio any member reached (1 = breaking point). */
  maxStress: number;
};

/** Compression strength falls off for long members (buckling). */
export const compressLimit = (m: Mat, len: number): number => MATS[m].compress * Math.min(1, 2.3 / Math.max(len, 0.01));
export const stress = (mb: Member): number => (mb.force >= 0 ? mb.force / mb.tLim : mb.cLim > 0 ? -mb.force / mb.cLim : 0);
export const finishX = (l: Level): number => l.right.x + 3;

export function createSim(level: Level, beams: Beam[]): Sim {
  const joints: Joint[] = [];
  const index = new Map<string, number>();
  const jointAt = (p: P): number => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = joints.length;
      index.set(k, i);
      joints.push({ x: p.x, y: p.y, px: p.x, py: p.y, w: 0, area: 0, fixed: isAnchor(level, p) });
    }
    return i;
  };
  const mass: number[] = [];
  const members: Member[] = [];
  const all = [...level.pre.map((b) => ({ ...b, pre: true })), ...beams.map((b) => ({ ...b, pre: false }))];
  for (const b of all) {
    const a = jointAt(b.a);
    const c = jointAt(b.b);
    const len = beamLen(b);
    const spec = MATS[b.m];
    members.push({ a, b: c, m: b.m, rest: len, comp: len / spec.stiff, tLim: spec.tension, cLim: compressLimit(b.m, len), force: 0, broken: false, pre: b.pre });
    for (const j of [a, c]) {
      mass[j] = (mass[j] ?? 0.02) + (spec.density * len) / 2;
      joints[j].area += (len / 2) * (b.m === "cable" ? 0.3 : b.m === "road" ? 1.5 : 1);
    }
  }
  joints.forEach((j, i) => (j.w = j.fixed ? 0 : 1 / (mass[i] ?? 0.02)));

  const vehicles: Vehicle[] = [];
  let x = level.left.x - 2.5;
  for (const kind of level.vehicles) {
    const v = VEHICLES[kind];
    const y = level.left.y + v.r;
    const wheel = (wx: number): Wheel => ({ x: wx, y, px: wx, py: y, w: 2 / v.mass, r: v.r });
    vehicles.push({ kind, front: wheel(x), rear: wheel(x - v.base), base: v.base, speed: v.speed, checkX: x, checkT: 0 });
    x -= v.base + 2.4;
  }
  const { left: L, right: R, floor } = level;
  const ground: [P, P][] = [
    [{ x: L.x - 400, y: L.y }, { x: L.x, y: L.y }],
    [{ x: L.x, y: L.y }, { x: L.x, y: floor - 1 }],
    [{ x: R.x, y: floor - 1 }, { x: R.x, y: R.y }],
    [{ x: R.x, y: R.y }, { x: R.x + 400, y: R.y }],
  ];
  return { level, joints, members, vehicles, ground, t: 0, steps: 0, status: "running", reason: "", breaks: [], firstBreakT: -1, maxStress: 0 };
}

/** Wind gust (force per metre) at time t: deterministic, so tests and replays match. */
export function windAt(l: Level, t: number): { x: number; y: number } {
  if (!l.wind) return { x: 0, y: 0 };
  // Gusts build up over the first two seconds, then swing between calm and 110% of the peak.
  const w = l.wind * Math.min(1, t / 2);
  const g = 0.55 + 0.3 * Math.sin(t * 1.1) + 0.25 * Math.sin(t * 2.7 + 1.3);
  return { x: w * g, y: w * 0.4 * Math.sin(t * 1.9 + 0.4) };
}

type Contact = { x: number; y: number; px: number; py: number; w: number };

/** Pushes a wheel out of a segment, splitting the push between the wheel and the segment's two joints. */
function contact(wh: Wheel, a: Contact, b: Contact, drive: number, h: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return;
  let t = ((wh.x - a.x) * dx + (wh.y - a.y) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = a.x + dx * t;
  const cy = a.y + dy * t;
  let nx = wh.x - cx;
  let ny = wh.y - cy;
  const d = Math.hypot(nx, ny);
  if (d >= wh.r || d < 1e-9) return;
  nx /= d;
  ny /= d;
  const wa = a.w * (1 - t) * (1 - t);
  const wb = b.w * t * t;
  const wsum = wh.w + wa + wb;
  const push = (wh.r - d) / wsum;
  wh.x += nx * push * wh.w;
  wh.y += ny * push * wh.w;
  a.x -= nx * push * a.w * (1 - t);
  a.y -= ny * push * a.w * (1 - t);
  b.x -= nx * push * b.w * t;
  b.y -= ny * push * b.w * t;
  // Rolling drive: steer the wheel's speed along the surface, limited by friction (mu = 1).
  const tx = ny;
  const ty = -nx;
  const sx = (a.x - a.px) * (1 - t) + (b.x - b.px) * t;
  const sy = (a.y - a.py) * (1 - t) + (b.y - b.py) * t;
  const slip = (wh.x - wh.px - sx) * tx + (wh.y - wh.py - sy) * ty;
  const lim = (wh.r - d) / 1;
  let f = (drive * h - slip) / wsum;
  const fmax = (lim * 1) / wsum;
  f = f > fmax ? fmax : f < -fmax ? -fmax : f;
  wh.x += tx * f * wh.w;
  wh.y += ty * f * wh.w;
  a.x -= tx * f * a.w * (1 - t);
  a.y -= ty * f * a.w * (1 - t);
  b.x -= tx * f * b.w * t;
  b.y -= ty * f * b.w * t;
}

const STATIC: Contact = { x: 0, y: 0, px: 0, py: 0, w: 0 };
const staticPt = (p: P): Contact => ({ ...STATIC, x: p.x, y: p.y, px: p.x, py: p.y });

/** Advances the simulation by one fixed step of DT seconds. */
export function step(s: Sim): void {
  const h = DT;
  const h2 = h * h;
  const l = s.level;
  // Gravity eases in over half a second so the structure settles instead of being dropped.
  const ramp = Math.min(1, s.t / 0.5);
  const wind = windAt(l, s.t);
  const jd = 1 - 1.2 * h;
  for (const j of s.joints) {
    if (j.w === 0) continue;
    const vx = (j.x - j.px) * jd;
    const vy = (j.y - j.py) * jd;
    j.px = j.x;
    j.py = j.y;
    j.x += vx + wind.x * j.area * j.w * h2;
    j.y += vy + (wind.y * j.area * j.w - GRAVITY * ramp) * h2;
  }
  for (const v of s.vehicles) {
    for (const wh of [v.front, v.rear]) {
      const vx = (wh.x - wh.px) * (1 - 0.05 * h);
      const vy = (wh.y - wh.py) * (1 - 0.05 * h);
      wh.px = wh.x;
      wh.py = wh.y;
      wh.x += vx + wind.x * v.base * 0.5 * wh.w * h2;
      wh.y += vy - GRAVITY * h2;
    }
  }
  // Members.
  for (let i = 0; i < s.members.length; i++) {
    const mb = s.members[i];
    if (mb.broken) continue;
    const a = s.joints[mb.a];
    const b = s.joints[mb.b];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1e-9;
    const C = d - mb.rest;
    let force = 0;
    if (!(mb.m === "cable" && C <= 0)) {
      const wsum = a.w + b.w;
      const dl = -C / (wsum + mb.comp / h2);
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * dl * a.w;
      a.y -= ny * dl * a.w;
      b.x += nx * dl * b.w;
      b.y += ny * dl * b.w;
      force = -dl / h2;
    }
    mb.force += (force - mb.force) * 0.06;
    const st = stress(mb);
    if (st > 1) {
      mb.broken = true;
      s.breaks.push(i);
      if (s.firstBreakT < 0) s.firstBreakT = s.t;
    } else if (st > s.maxStress) s.maxStress = st;
  }
  // Chassis: each vehicle's wheels stay a wheelbase apart.
  for (const v of s.vehicles) {
    const a = v.rear;
    const b = v.front;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1e-9;
    const k = (d - v.base) / (d * (a.w + b.w));
    a.x += dx * k * a.w;
    a.y += dy * k * a.w;
    b.x -= dx * k * b.w;
    b.y -= dy * k * b.w;
  }
  // Wheels on roads and ground.
  for (const v of s.vehicles) {
    for (const wh of [v.front, v.rear]) {
      for (const mb of s.members) if (!mb.broken && mb.m === "road") contact(wh, s.joints[mb.a], s.joints[mb.b], v.speed, h);
      for (const [p, q] of s.ground) contact(wh, staticPt(p), staticPt(q), v.speed, h);
    }
  }
  // Loose wreckage settles on the riverbed.
  for (const j of s.joints) {
    if (j.w > 0 && j.y < l.floor - 0.6) {
      j.y = l.floor - 0.6;
      j.py = j.y;
      j.px = j.x;
    }
  }
  s.t += h;
  s.steps++;
  if (s.status !== "running") return;
  // Results.
  let home = true;
  for (const v of s.vehicles) {
    if (v.front.y < l.floor + 0.1 || v.rear.y < l.floor + 0.1) {
      s.status = "lost";
      s.reason = "splash";
      return;
    }
    if (v.rear.x < finishX(l)) home = false;
    if (v.front.x > v.checkX + 0.4) {
      v.checkX = v.front.x;
      v.checkT = s.t;
    } else if (s.t - v.checkT > 6) {
      s.status = "lost";
      s.reason = "stuck";
      return;
    }
  }
  if (home) s.status = "won";
  else if (s.t >= TIME_LIMIT) {
    s.status = "lost";
    s.reason = "stuck";
  }
}

/** Runs a whole test to the end. */
export function simulate(level: Level, beams: Beam[], maxT = TIME_LIMIT): Sim {
  const s = createSim(level, beams);
  while (s.status === "running" && s.t < maxT) step(s);
  return s;
}

/** Stars for a finished test: crossed, at or under the target cost, nothing broke. */
export function starsFor(level: Level, cost: number, s: Sim): number {
  if (s.status !== "won") return 0;
  return 1 + (cost <= level.target ? 1 : 0) + (s.breaks.length === 0 ? 1 : 0);
}
