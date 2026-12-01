/**
 * Gizmo Lab physics: a small deterministic 2D rigid-body engine (fixed timestep, sequential impulses).
 * No three.js and no DOM, so it runs the same in Node tests and in the browser.
 *
 * Bodies are static, rigid (balls and boxes with 3 degrees of freedom) or "dof": a jointed part with ONE degree of
 * freedom q — a hinge (seesaw, pendulum, trapdoor) or a slider (pulley, timed gate). y points up.
 */

export const DT = 1 / 120;
export const GRAVITY = 20;
const ITER = 10;
const SLOP = 0.006;

export type Mat = { e?: number; f?: number; surf?: number; pin?: boolean; tramp?: boolean; k?: number };
export type Circle = { t: "c"; x: number; y: number; r: number } & Mat;
export type Seg = { t: "s"; ax: number; ay: number; bx: number; by: number; r: number } & Mat;
export type Box = { t: "b"; x: number; y: number; hw: number; hh: number; a: number } & Mat;
export type Shape = Circle | Seg | Box;

export type Drive = { period: number; open: number; phase: number; dist: number };
export type Dof = {
  /** Pivot (hinge) or origin (slider) in world space. Shapes are stored relative to it at q = 0. */
  px: number;
  py: number;
  /** Slider direction; hinges leave it undefined. */
  slide?: { dx: number; dy: number };
  q: number;
  qd: number;
  invI: number;
  lo: number;
  hi: number;
  /** Held still until a switch releases it. */
  locked: boolean;
  damp: number;
  masses: { x: number; y: number; m: number; k: number }[];
  /** Timed gates follow a schedule instead of forces. */
  drive?: Drive;
  limitJ: number;
};

export type Body = {
  n: number;
  kind: "static" | "rigid" | "dof";
  tag: string;
  /** Index of the level part that made this body. */
  part: number;
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  w: number;
  m: number;
  invM: number;
  invI: number;
  /** Bounding radius for sensors. */
  r: number;
  gs: number;
  drag: number;
  adrag: number;
  steel: boolean;
  shapes: Shape[];
  world: Shape[];
  alive: boolean;
  dof?: Dof;
  /** Name a switch can release. */
  name?: string;
  cool: number;
  box: [number, number, number, number];
  /** Seconds spent almost still; a body that stays still long enough sleeps until something touches it. */
  still: number;
  asleep: boolean;
};

export type Sensor =
  | { t: "spring"; part: number; x: number; y: number; dx: number; dy: number; r: number; speed: number; fired: number }
  | { t: "fan"; part: number; x: number; y: number; dx: number; dy: number; len: number; hw: number; force: number; on: boolean; name?: string }
  | { t: "magnet"; part: number; x: number; y: number; r: number; force: number }
  | { t: "portal"; part: number; x: number; y: number; r: number; to: number; used: number }
  | { t: "switch"; part: number; x: number; y: number; hw: number; hh: number; pressed: boolean; link?: string; goal: boolean }
  | { t: "basket"; part: number; x: number; y: number; hw: number; hh: number }
  | { t: "lamp"; part: number; x: number; y: number; r: number; lit: boolean }
  | { t: "star"; part: number; x: number; y: number; r: number; got: boolean };

export type Ev = { type: "hit" | "bounce" | "spring" | "portal" | "switch" | "pop" | "star" | "goal" | "release"; x: number; y: number; speed: number; part: number; body?: number; other?: number };

export type Goal = "basket" | "pop" | "button" | "lamp";

export type World = {
  bodies: Body[];
  sensors: Sensor[];
  t: number;
  steps: number;
  goal: Goal;
  won: boolean;
  wonAt: number;
  events: Ev[];
  /** Board size; bodies that leave it are removed. */
  w: number;
  h: number;
  quietFor: number;
};

type Contact = {
  a: Body;
  b: Body;
  sa: Shape;
  sb: Shape;
  px: number;
  py: number;
  nx: number;
  ny: number;
  depth: number;
  kn: number;
  kt: number;
  bias: number;
  f: number;
  jn: number;
  jt: number;
};

// ---------- small maths ----------

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

function closestOnSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return [ax + dx * t, ay + dy * t];
}

function segSegDist(a: Seg, b: Seg): number {
  // Proper crossing first.
  const d1x = a.bx - a.ax, d1y = a.by - a.ay, d2x = b.bx - b.ax, d2y = b.by - b.ay;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) > 1e-9) {
    const s = ((b.ax - a.ax) * d2y - (b.ay - a.ay) * d2x) / den;
    const u = ((b.ax - a.ax) * d1y - (b.ay - a.ay) * d1x) / den;
    if (s >= 0 && s <= 1 && u >= 0 && u <= 1) return 0;
  }
  const pd = (px: number, py: number, s: Seg): number => {
    const [qx, qy] = closestOnSeg(px, py, s.ax, s.ay, s.bx, s.by);
    return Math.hypot(px - qx, py - qy);
  };
  return Math.min(pd(a.ax, a.ay, b), pd(a.bx, a.by, b), pd(b.ax, b.ay, a), pd(b.bx, b.by, a));
}

export function boxCorners(s: Box): [number, number][] {
  const c = Math.cos(s.a), n = Math.sin(s.a);
  const out: [number, number][] = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lx = sx * s.hw, ly = sy * s.hh;
    out.push([s.x + lx * c - ly * n, s.y + lx * n + ly * c]);
  }
  return out;
}

function inBox(s: Box, px: number, py: number): boolean {
  const c = Math.cos(s.a), n = Math.sin(s.a);
  const dx = px - s.x, dy = py - s.y;
  return Math.abs(dx * c + dy * n) <= s.hw && Math.abs(-dx * n + dy * c) <= s.hh;
}

const asSeg = (s: Circle): Seg => ({ t: "s", ax: s.x, ay: s.y, bx: s.x, by: s.y, r: s.r });

/** Gap between two shapes' surfaces (≤ 0 when they overlap). Used for placement checks, picking and switch zones. */
export function shapeGap(a: Shape, b: Shape): number {
  if (a.t === "b" && b.t === "b") {
    for (const [x, y] of boxCorners(a)) if (inBox(b, x, y)) return -1;
    for (const [x, y] of boxCorners(b)) if (inBox(a, x, y)) return -1;
    if (inBox(a, b.x, b.y) || inBox(b, a.x, a.y)) return -1;
    let m = Infinity;
    for (const ea of boxEdges(a)) for (const eb of boxEdges(b)) m = Math.min(m, segSegDist(ea, eb));
    return m;
  }
  if (a.t === "b" || b.t === "b") {
    const box = (a.t === "b" ? a : b) as Box;
    const o = (a.t === "b" ? b : a) as Circle | Seg;
    const s = o.t === "c" ? asSeg(o) : o;
    if (inBox(box, s.ax, s.ay) || inBox(box, s.bx, s.by)) return -1;
    let m = Infinity;
    for (const e of boxEdges(box)) m = Math.min(m, segSegDist(e, s));
    return m - s.r;
  }
  const sa = a.t === "c" ? asSeg(a) : a;
  const sb = b.t === "c" ? asSeg(b) : b;
  return segSegDist(sa, sb) - sa.r - sb.r;
}

function boxEdges(s: Box): Seg[] {
  const c = boxCorners(s);
  return c.map(([x, y], i) => ({ t: "s", ax: x, ay: y, bx: c[(i + 1) % 4][0], by: c[(i + 1) % 4][1], r: 0 }));
}

// ---------- transforms ----------

function place(s: Shape, ox: number, oy: number, ang: number): Shape {
  const c = Math.cos(ang), n = Math.sin(ang);
  if (s.t === "c") return { ...s, x: ox + s.x * c - s.y * n, y: oy + s.x * n + s.y * c };
  if (s.t === "s") return { ...s, ax: ox + s.ax * c - s.ay * n, ay: oy + s.ax * n + s.ay * c, bx: ox + s.bx * c - s.by * n, by: oy + s.bx * n + s.by * c };
  return { ...s, x: ox + s.x * c - s.y * n, y: oy + s.x * n + s.y * c, a: s.a + ang };
}

function refresh(b: Body): void {
  if (b.kind === "rigid") b.world = b.shapes.map((s) => place(s, b.x, b.y, b.a));
  else if (b.kind === "dof") {
    const d = b.dof!;
    if (d.slide) {
      b.world = b.shapes.map((s) => {
        const k = (s.k ?? 1) * d.q;
        return place(s, d.px + d.slide!.dx * k, d.py + d.slide!.dy * k, 0);
      });
    } else b.world = b.shapes.map((s) => place(s, d.px, d.py, d.q));
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of b.world) {
    if (s.t === "c") {
      x0 = Math.min(x0, s.x - s.r); x1 = Math.max(x1, s.x + s.r); y0 = Math.min(y0, s.y - s.r); y1 = Math.max(y1, s.y + s.r);
    } else if (s.t === "s") {
      x0 = Math.min(x0, s.ax - s.r, s.bx - s.r); x1 = Math.max(x1, s.ax + s.r, s.bx + s.r);
      y0 = Math.min(y0, s.ay - s.r, s.by - s.r); y1 = Math.max(y1, s.ay + s.r, s.by + s.r);
    } else {
      const e = Math.hypot(s.hw, s.hh);
      x0 = Math.min(x0, s.x - e); x1 = Math.max(x1, s.x + e); y0 = Math.min(y0, s.y - e); y1 = Math.max(y1, s.y + e);
    }
  }
  b.box = [x0, y0, x1, y1];
}

// ---------- body helpers ----------

let counter = 0;
function base(kind: Body["kind"], tag: string, part: number, shapes: Shape[]): Body {
  return { n: counter++, kind, tag, part, x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, m: 0, invM: 0, invI: 0, r: 0, gs: 1, drag: 0.02, adrag: 0.35, steel: false, shapes, world: shapes, alive: true, cool: -1, box: [0, 0, 0, 0], still: 0, asleep: false };
}

export function staticBody(tag: string, part: number, shapes: Shape[]): Body {
  const b = base("static", tag, part, shapes);
  refresh(b);
  return b;
}

export function ballBody(part: number, x: number, y: number, r: number, m: number, e: number, f: number, tag = "ball"): Body {
  const b = base("rigid", tag, part, [{ t: "c", x: 0, y: 0, r, e, f }]);
  Object.assign(b, { x, y, m, invM: 1 / m, invI: 1 / (0.4 * m * r * r), r });
  refresh(b);
  return b;
}

export function boxBody(part: number, x: number, y: number, hw: number, hh: number, a: number, m: number, tag: string, e = 0.1, f = 0.6): Body {
  const b = base("rigid", tag, part, [{ t: "b", x: 0, y: 0, hw, hh, a: 0, e, f }]);
  Object.assign(b, { x, y, a, m, invM: 1 / m, invI: 1 / ((m * (4 * hw * hw + 4 * hh * hh)) / 12), r: Math.hypot(hw, hh), adrag: 0.05 });
  refresh(b);
  return b;
}

export function dofBody(tag: string, part: number, shapes: Shape[], dof: Omit<Dof, "qd" | "invI" | "limitJ"> & { inertia?: number }): Body {
  const b = base("dof", tag, part, shapes);
  let inertia = dof.inertia ?? 0;
  for (const p of dof.masses) inertia += dof.slide ? p.m : p.m * (p.x * p.x + p.y * p.y);
  b.dof = { ...dof, qd: 0, invI: inertia > 0 ? 1 / inertia : 0, limitJ: 0 };
  refresh(b);
  return b;
}

const dynamicDof = (d: Dof): boolean => !d.locked && !d.drive;

/** Velocity of the body's material at a world point (conveyor belts move their surface). */
function velAt(b: Body, s: Shape, px: number, py: number): [number, number] {
  if (b.kind === "rigid" && b.asleep) return [0, 0];
  if (b.kind === "rigid") return [b.vx - b.w * (py - b.y), b.vy + b.w * (px - b.x)];
  if (b.kind === "dof") {
    const [jx, jy] = jac(b.dof!, s, px, py);
    return [jx * b.dof!.qd, jy * b.dof!.qd];
  }
  if (s.t === "s" && s.surf) {
    const dx = s.bx - s.ax, dy = s.by - s.ay, l = Math.hypot(dx, dy) || 1;
    return [(dx / l) * s.surf, (dy / l) * s.surf];
  }
  return [0, 0];
}

function jac(d: Dof, s: Shape, px: number, py: number): [number, number] {
  if (d.slide) {
    const k = s.k ?? 1;
    return [d.slide.dx * k, d.slide.dy * k];
  }
  return [-(py - d.py), px - d.px];
}

function invMassAlong(b: Body, s: Shape, px: number, py: number, dx: number, dy: number): number {
  if (b.kind === "rigid" && !b.asleep) {
    const rx = px - b.x, ry = py - b.y;
    const rn = rx * dy - ry * dx;
    return b.invM + b.invI * rn * rn;
  }
  if (b.kind === "dof" && dynamicDof(b.dof!)) {
    const [jx, jy] = jac(b.dof!, s, px, py);
    const j = jx * dx + jy * dy;
    return j * j * b.dof!.invI;
  }
  return 0;
}

function push(b: Body, s: Shape, px: number, py: number, ix: number, iy: number): void {
  if (b.kind === "rigid" && !b.asleep) {
    b.vx += ix * b.invM;
    b.vy += iy * b.invM;
    b.w += b.invI * ((px - b.x) * iy - (py - b.y) * ix);
  } else if (b.kind === "dof" && dynamicDof(b.dof!)) {
    const [jx, jy] = jac(b.dof!, s, px, py);
    b.dof!.qd += (jx * ix + jy * iy) * b.dof!.invI;
  }
}

function nudge(b: Body, s: Shape, px: number, py: number, ix: number, iy: number): void {
  if (b.kind === "rigid" && !b.asleep) {
    b.x += ix * b.invM;
    b.y += iy * b.invM;
    b.a += b.invI * ((px - b.x) * iy - (py - b.y) * ix);
  } else if (b.kind === "dof" && dynamicDof(b.dof!)) {
    const d = b.dof!;
    const [jx, jy] = jac(d, s, px, py);
    d.q = clamp(d.q + (jx * ix + jy * iy) * d.invI, d.lo, d.hi);
  }
}

// ---------- narrow phase: normals point from shape a to shape b ----------

type Hit = { px: number; py: number; nx: number; ny: number; depth: number };

function circleCircle(a: Circle, b: Circle, out: Hit[]): void {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d >= a.r + b.r) return;
  const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : 1;
  out.push({ px: b.x - nx * b.r, py: b.y - ny * b.r, nx, ny, depth: a.r + b.r - d });
}

function segCircle(a: Seg, b: Circle, out: Hit[]): void {
  const [qx, qy] = closestOnSeg(b.x, b.y, a.ax, a.ay, a.bx, a.by);
  const dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy);
  if (d >= a.r + b.r) return;
  let nx: number, ny: number;
  if (d > 1e-9) {
    nx = dx / d;
    ny = dy / d;
  } else {
    const l = Math.hypot(a.bx - a.ax, a.by - a.ay) || 1;
    nx = -(a.by - a.ay) / l;
    ny = (a.bx - a.ax) / l;
  }
  out.push({ px: b.x - nx * b.r, py: b.y - ny * b.r, nx, ny, depth: a.r + b.r - d });
}

function boxCircle(a: Box, b: Circle, out: Hit[]): void {
  const c = Math.cos(a.a), n = Math.sin(a.a);
  const dx = b.x - a.x, dy = b.y - a.y;
  const lx = dx * c + dy * n, ly = -dx * n + dy * c;
  const qx = clamp(lx, -a.hw, a.hw), qy = clamp(ly, -a.hh, a.hh);
  let nlx: number, nly: number, depth: number;
  if (qx !== lx || qy !== ly) {
    const ex = lx - qx, ey = ly - qy, d = Math.hypot(ex, ey);
    if (d >= b.r) return;
    nlx = ex / d;
    nly = ey / d;
    depth = b.r - d;
  } else {
    const px = a.hw - Math.abs(lx), py = a.hh - Math.abs(ly);
    if (px < py) {
      nlx = Math.sign(lx) || 1;
      nly = 0;
      depth = px + b.r;
    } else {
      nlx = 0;
      nly = Math.sign(ly) || 1;
      depth = py + b.r;
    }
  }
  const nx = nlx * c - nly * n, ny = nlx * n + nly * c;
  out.push({ px: b.x - nx * b.r, py: b.y - ny * b.r, nx, ny, depth });
}

function boxSeg(a: Box, b: Seg, out: Hit[]): void {
  // Box corners against the capsule…
  for (const [x, y] of boxCorners(a)) {
    const [qx, qy] = closestOnSeg(x, y, b.ax, b.ay, b.bx, b.by);
    const dx = qx - x, dy = qy - y, d = Math.hypot(dx, dy);
    if (d >= b.r) continue;
    if (d > 1e-9 && !inBox(a, qx, qy)) out.push({ px: x, py: y, nx: dx / d, ny: dy / d, depth: b.r - d });
    else {
      // Corner went through the capsule's core: push out along the capsule normal facing the box centre.
      const l = Math.hypot(b.bx - b.ax, b.by - b.ay) || 1;
      let nx = -(b.by - b.ay) / l, ny = (b.bx - b.ax) / l;
      if ((a.x - qx) * nx + (a.y - qy) * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      out.push({ px: x, py: y, nx, ny, depth: b.r + d });
    }
  }
  // …and the capsule's rounded ends against the box.
  const tmp: Hit[] = [];
  boxCircle(a, { t: "c", x: b.ax, y: b.ay, r: b.r }, tmp);
  boxCircle(a, { t: "c", x: b.bx, y: b.by, r: b.r }, tmp);
  for (const h of tmp) out.push(h);
}

function boxBox(a: Box, b: Box, out: Hit[]): void {
  const into = (host: Box, other: Box, flip: boolean): void => {
    const c = Math.cos(host.a), n = Math.sin(host.a);
    for (const [x, y] of boxCorners(other)) {
      const dx = x - host.x, dy = y - host.y;
      const lx = dx * c + dy * n, ly = -dx * n + dy * c;
      const px = host.hw - Math.abs(lx), py = host.hh - Math.abs(ly);
      if (px <= 0 || py <= 0) continue;
      let nlx = 0, nly = 0, depth: number;
      if (px < py) {
        nlx = Math.sign(lx) || 1;
        depth = px;
      } else {
        nly = Math.sign(ly) || 1;
        depth = py;
      }
      let nx = nlx * c - nly * n, ny = nlx * n + nly * c;
      if (flip) {
        nx = -nx;
        ny = -ny;
      }
      out.push({ px: x, py: y, nx, ny, depth });
    }
  };
  into(a, b, false);
  into(b, a, true);
}

function collide(a: Shape, b: Shape, out: Hit[]): void {
  const start = out.length;
  let flip = false;
  if (a.t === "c" && b.t === "c") circleCircle(a, b, out);
  else if (a.t === "s" && b.t === "c") segCircle(a, b, out);
  else if (a.t === "c" && b.t === "s") {
    segCircle(b, a, out);
    flip = true;
  } else if (a.t === "b" && b.t === "c") boxCircle(a, b, out);
  else if (a.t === "c" && b.t === "b") {
    boxCircle(b, a, out);
    flip = true;
  } else if (a.t === "b" && b.t === "s") boxSeg(a, b, out);
  else if (a.t === "s" && b.t === "b") {
    boxSeg(b, a, out);
    flip = true;
  } else if (a.t === "b" && b.t === "b") boxBox(a, b, out);
  if (flip) for (let i = start; i < out.length; i++) {
    out[i].nx = -out[i].nx;
    out[i].ny = -out[i].ny;
  }
}

function pairs(w: World, cb: (a: Body, b: Body) => void): void {
  const bs = w.bodies;
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < bs.length; j++) {
      const b = bs[j];
      if (!b.alive) continue;
      if (a.kind !== "rigid" && b.kind !== "rigid") continue; // static/dof bodies never touch each other
      if (a.box[0] > b.box[2] + 0.05 || b.box[0] > a.box[2] + 0.05 || a.box[1] > b.box[3] + 0.05 || b.box[1] > a.box[3] + 0.05) continue;
      cb(a, b);
    }
  }
}

function gather(w: World, ev: boolean): Contact[] {
  const list: Contact[] = [];
  const hits: Hit[] = [];
  pairs(w, (a, b) => {
    for (const sa of a.world) for (const sb of b.world) {
      hits.length = 0;
      collide(sa, sb, hits);
      for (const h of hits) {
        if (ev && (sa.pin || sb.pin)) {
          const victim = sa.pin ? b : a;
          if (victim.tag === "balloon" && victim.alive) {
            victim.alive = false;
            w.events.push({ type: "pop", x: victim.x, y: victim.y, speed: 1, part: victim.part, body: victim.n });
            if (w.goal === "pop") win(w);
          }
        }
        list.push({ a, b, sa, sb, px: h.px, py: h.py, nx: h.nx, ny: h.ny, depth: h.depth, kn: 0, kt: 0, bias: 0, f: 0, jn: 0, jt: 0 });
      }
    }
  });
  return list.filter((c) => c.a.alive && c.b.alive);
}

function win(w: World): void {
  if (w.won) return;
  w.won = true;
  w.wonAt = w.t;
}

// ---------- the step ----------

function driveQ(d: Drive, t: number): number {
  const c = (((t + d.phase) % d.period) + d.period) % d.period;
  const ramp = 0.35;
  let s: number;
  if (c < ramp) s = c / ramp;
  else if (c < d.open) s = 1;
  else if (c < d.open + ramp) s = 1 - (c - d.open) / ramp;
  else s = 0;
  s = s * s * (3 - 2 * s);
  return s * d.dist;
}

function fanReach(s: Extract<Sensor, { t: "fan" }>, x: number, y: number): number {
  const rx = x - s.x, ry = y - s.y;
  const along = rx * s.dx + ry * s.dy;
  const side = Math.abs(-rx * s.dy + ry * s.dx);
  if (along < 0 || along > s.len || side > s.hw) return 0;
  return 1 - 0.55 * (along / s.len);
}

export function step(w: World): void {
  const dt = DT;
  const t = w.t;
  // 1. forces
  for (const b of w.bodies) {
    if (!b.alive) continue;
    if (b.kind === "rigid") {
      if (b.asleep && (b.vx !== 0 || b.vy !== 0 || b.w !== 0)) wake(b);
      let ax = 0, ay = -GRAVITY * b.gs;
      for (const s of w.sensors) {
        if (s.t === "fan" && s.on) {
          const k = fanReach(s, b.x, b.y);
          if (k > 0) {
            const acc = Math.min(s.force * b.invM, 42) * k;
            ax += s.dx * acc;
            ay += s.dy * acc;
          }
        } else if (s.t === "magnet" && b.steel) {
          const dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy);
          if (d < s.r && d > 0.05) {
            const acc = s.force * b.invM * (1 - d / s.r) * Math.min(1, d / 0.6);
            ax += (dx / d) * acc;
            ay += (dy / d) * acc;
          }
        }
      }
      if (b.asleep) {
        if (Math.hypot(ax, ay + GRAVITY * b.gs) > 0.5) wake(b);
        else continue;
      }
      b.vx += ax * dt;
      b.vy += ay * dt;
      const lin = 1 / (1 + b.drag * dt), ang = 1 / (1 + b.adrag * dt);
      b.vx *= lin;
      b.vy *= lin;
      b.w *= ang;
    } else if (b.kind === "dof") {
      const d = b.dof!;
      d.limitJ = 0;
      if (d.drive) {
        d.qd = (driveQ(d.drive, t + dt) - d.q) / dt;
      } else if (!d.locked) {
        let qf = 0;
        for (const p of d.masses) {
          let jy: number;
          if (d.slide) jy = d.slide.dy * p.k;
          else {
            const c = Math.cos(d.q), n = Math.sin(d.q);
            jy = p.x * c - p.y * n; // d(world y)/dq for a point rotating about the pivot
          }
          qf += -GRAVITY * p.m * jy;
        }
        d.qd += qf * d.invI * dt;
        d.qd *= 1 / (1 + d.damp * dt);
      }
    }
  }

  // Moving joints wake anything sleeping on or near them (a trapdoor swinging away, a lift starting up).
  for (const d of w.bodies) {
    if (!d.alive || d.kind !== "dof" || Math.abs(d.dof!.qd) < 0.02) continue;
    for (const b of w.bodies) {
      if (!b.asleep || !b.alive) continue;
      if (b.box[0] > d.box[2] + 0.3 || d.box[0] > b.box[2] + 0.3 || b.box[1] > d.box[3] + 0.3 || d.box[1] > b.box[3] + 0.3) continue;
      wake(b);
    }
  }

  // 2. contacts
  const contacts = gather(w, true);
  for (const c of contacts) {
    if (c.a.asleep !== c.b.asleep) {
      // Something moving touches a sleeper: wake it.
      const [ax, ay] = velAt(c.a, c.sa, c.px, c.py);
      const [bx, by] = velAt(c.b, c.sb, c.px, c.py);
      if (Math.hypot(bx - ax, by - ay) > 0.2) wake(c.a.asleep ? c.a : c.b);
    }
  }
  for (const c of contacts) {
    const tx = -c.ny, ty = c.nx;
    c.kn = invMassAlong(c.a, c.sa, c.px, c.py, c.nx, c.ny) + invMassAlong(c.b, c.sb, c.px, c.py, c.nx, c.ny);
    c.kt = invMassAlong(c.a, c.sa, c.px, c.py, tx, ty) + invMassAlong(c.b, c.sb, c.px, c.py, tx, ty);
    const [ax, ay] = velAt(c.a, c.sa, c.px, c.py);
    const [bx, by] = velAt(c.b, c.sb, c.px, c.py);
    const vn = (bx - ax) * c.nx + (by - ay) * c.ny;
    const e = Math.max(c.sa.e ?? 0.3, c.sb.e ?? 0.3);
    c.f = Math.sqrt((c.sa.f ?? 0.5) * (c.sb.f ?? 0.5));
    if (c.sa.tramp || c.sb.tramp) c.bias = vn < -0.6 ? Math.min(Math.max(-vn * 1.05, 11), 17) : 0;
    else c.bias = vn < -1.2 ? -e * vn : 0;
    if (vn < -2.2) {
      const who = c.b.kind === "rigid" ? c.b : c.a;
      const other = who === c.b ? c.a : c.b;
      w.events.push({ type: c.sa.tramp || c.sb.tramp ? "bounce" : "hit", x: c.px, y: c.py, speed: -vn, part: who.part, body: who.n, other: other.part });
    }
  }

  // 3. velocity iterations
  for (let it = 0; it < ITER; it++) {
    for (const c of contacts) {
      if (c.kn <= 0) continue;
      const tx = -c.ny, ty = c.nx;
      let [ax, ay] = velAt(c.a, c.sa, c.px, c.py);
      let [bx, by] = velAt(c.b, c.sb, c.px, c.py);
      const vn = (bx - ax) * c.nx + (by - ay) * c.ny;
      const old = c.jn;
      c.jn = Math.max(0, old + (c.bias - vn) / c.kn);
      const dn = c.jn - old;
      push(c.a, c.sa, c.px, c.py, -c.nx * dn, -c.ny * dn);
      push(c.b, c.sb, c.px, c.py, c.nx * dn, c.ny * dn);
      if (c.kt <= 0) continue;
      [ax, ay] = velAt(c.a, c.sa, c.px, c.py);
      [bx, by] = velAt(c.b, c.sb, c.px, c.py);
      const vt = (bx - ax) * tx + (by - ay) * ty;
      const oldT = c.jt;
      const lim = c.f * c.jn;
      c.jt = clamp(oldT - vt / c.kt, -lim, lim);
      const dtj = c.jt - oldT;
      push(c.a, c.sa, c.px, c.py, -tx * dtj, -ty * dtj);
      push(c.b, c.sb, c.px, c.py, tx * dtj, ty * dtj);
    }
    // joint limits
    for (const b of w.bodies) {
      const d = b.dof;
      if (!d || !b.alive || !dynamicDof(d)) continue;
      if (d.q <= d.lo + 1e-4 && d.qd < 0) {
        const old = d.limitJ;
        d.limitJ = Math.max(0, old - d.qd / d.invI);
        d.qd += (d.limitJ - old) * d.invI;
      } else if (d.q >= d.hi - 1e-4 && d.qd > 0) {
        const old = d.limitJ;
        d.limitJ = Math.min(0, old - d.qd / d.invI);
        d.qd += (d.limitJ - old) * d.invI;
      }
    }
  }

  // 4. integrate
  for (const b of w.bodies) {
    if (!b.alive) continue;
    if (b.kind === "rigid") {
      if (b.asleep) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.w * dt;
      refresh(b);
    } else if (b.kind === "dof") {
      const d = b.dof!;
      if (d.drive) d.q = driveQ(d.drive, t + dt);
      else if (!d.locked) {
        d.q += d.qd * dt;
        if (d.q < d.lo) {
          d.q = d.lo;
          if (d.qd < 0) d.qd = 0;
        } else if (d.q > d.hi) {
          d.q = d.hi;
          if (d.qd > 0) d.qd = 0;
        }
      }
      refresh(b);
    }
  }

  // 5. position correction
  for (let it = 0; it < 2; it++) {
    const cs = gather(w, false);
    for (const c of cs) {
      if (c.depth <= SLOP) continue;
      const k = invMassAlong(c.a, c.sa, c.px, c.py, c.nx, c.ny) + invMassAlong(c.b, c.sb, c.px, c.py, c.nx, c.ny);
      if (k <= 0) continue;
      const p = Math.min(0.45 * (c.depth - SLOP), 0.08) / k;
      nudge(c.a, c.sa, c.px, c.py, -c.nx * p, -c.ny * p);
      nudge(c.b, c.sb, c.px, c.py, c.nx * p, c.ny * p);
    }
    for (const b of w.bodies) if (b.alive && b.kind !== "static") refresh(b);
  }

  // 6. sensors and housekeeping
  w.t += dt;
  w.steps++;
  sense(w);
  let fast = 0;
  for (const b of w.bodies) {
    if (!b.alive || b.kind === "static") continue;
    if (b.kind === "rigid") {
      if (b.x < -3 || b.x > w.w + 3 || b.y < -4 || b.y > w.h + 8) {
        b.alive = false;
        continue;
      }
      const v = Math.hypot(b.vx, b.vy), spin = Math.abs(b.w) * b.r * 0.5;
      fast = Math.max(fast, v, spin);
      if (!b.asleep) {
        b.still = v < 0.08 && spin < 0.05 ? b.still + dt : 0;
        if (b.still > 0.5 && b.tag !== "balloon") {
          b.asleep = true;
          b.vx = b.vy = b.w = 0;
        }
      }
    } else if (b.dof && !b.dof.drive) fast = Math.max(fast, Math.abs(b.dof.qd));
  }
  w.quietFor = fast < 0.12 ? w.quietFor + dt : 0;
}

function sense(w: World): void {
  const t = w.t;
  for (const s of w.sensors) {
    if (s.t === "fan" || s.t === "magnet") continue;
    for (const b of w.bodies) {
      if (!b.alive) continue;
      if (s.t === "switch") {
        if (s.pressed || b.kind === "static" || b.tag === "balloon") continue;
        const zone: Box = { t: "b", x: s.x, y: s.y, hw: s.hw, hh: s.hh, a: 0 };
        if (b.world.some((sh) => shapeGap(sh, zone) < 0)) {
          s.pressed = true;
          w.events.push({ type: "switch", x: s.x, y: s.y, speed: 1, part: s.part });
          if (s.goal && w.goal === "button") win(w);
          if (s.link) release(w, s.link);
        }
        continue;
      }
      if (b.kind !== "rigid") continue;
      const dx = b.x - s.x, dy = b.y - s.y;
      if (s.t === "spring") {
        if (Math.hypot(dx, dy) < s.r + b.r && t - s.fired > 0.3) {
          b.vx = s.speed * s.dx;
          b.vy = s.speed * s.dy;
          s.fired = t;
          wake(b);
          w.events.push({ type: "spring", x: s.x, y: s.y, speed: s.speed, part: s.part, body: b.n });
        }
      } else if (s.t === "portal") {
        if (s.to >= 0 && Math.hypot(dx, dy) < s.r && t - b.cool > 0.5) {
          const out = w.sensors[s.to];
          b.x = out.x;
          b.y = out.y;
          b.cool = t;
          wake(b);
          refresh(b);
          w.events.push({ type: "portal", x: out.x, y: out.y, speed: 1, part: s.part, body: b.n });
        }
      } else if (s.t === "basket") {
        if (b.tag === "ball" && Math.abs(dx) < s.hw && Math.abs(dy) < s.hh && w.goal === "basket" && !w.won) {
          win(w);
          w.events.push({ type: "goal", x: b.x, y: b.y, speed: 1, part: s.part, body: b.n });
        }
      } else if (s.t === "lamp") {
        if (b.steel && Math.hypot(dx, dy) < s.r + b.r && !s.lit) {
          s.lit = true;
          w.events.push({ type: "goal", x: s.x, y: s.y, speed: 1, part: s.part, body: b.n });
          if (w.goal === "lamp") win(w);
        }
      } else if (s.t === "star") {
        if (!s.got && (b.tag === "ball" || b.tag === "heavy" || b.tag === "helper" || b.tag === "balloon") && Math.hypot(dx, dy) < s.r + b.r) {
          s.got = true;
          w.events.push({ type: "star", x: s.x, y: s.y, speed: 1, part: s.part, body: b.n });
        }
      }
    }
  }
}

function wake(b: Body): void {
  b.asleep = false;
  b.still = 0;
}

function release(w: World, name: string): void {
  for (const b of w.bodies) if (b.name === name && b.dof) {
    b.dof.locked = false;
    w.events.push({ type: "release", x: b.dof.px, y: b.dof.py, speed: 1, part: b.part });
  }
  for (const s of w.sensors) if (s.t === "fan" && s.name === name) s.on = true;
}

export function newWorld(goal: Goal, width: number, height: number): World {
  return { bodies: [], sensors: [], t: 0, steps: 0, goal, won: false, wonAt: -1, events: [], w: width, h: height, quietFor: 0 };
}

/** Runs until the goal is reached, everything stops, or time runs out. */
export function simulate(w: World, maxT = 25, each?: (w: World) => void): World {
  while (!w.won && w.t < maxT && !(w.quietFor > 1.5 && w.t > 1)) {
    step(w);
    w.events.length = 0;
    each?.(w);
  }
  return w;
}
