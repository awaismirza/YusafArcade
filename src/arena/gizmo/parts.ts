/** Gizmo Lab parts: what each part is made of in the physics world, where it may go, and how a level becomes a world. Pure. */
import { ballBody, Body, boxBody, dofBody, Goal, newWorld, Sensor, Shape, shapeGap, simulate, staticBody, World } from "./sim";

export const BOARD_W = 20;
export const BOARD_H = 12;
export const SNAP = 0.5;

export type Kind =
  // parts the player can place
  | "ramp" | "beam" | "tramp" | "spring" | "fan" | "belt" | "seesaw" | "domino" | "magnet" | "pin" | "portal"
  // parts only levels use
  | "wall" | "ball" | "steel" | "heavy" | "rubber" | "balloon" | "basket" | "button" | "switch" | "trapdoor" | "gate"
  | "pulley" | "pendulum" | "lamp" | "crate" | "portalIn";

/**
 * A part on the board. x, y are its centre (pivot for hinged parts); r is the rotation step.
 * Levels may add: w/h (wall size, plank length), a (exact angle in degrees), id/link (switch wiring) and the
 * per-part numbers below.
 */
export type Placed = {
  k: Kind;
  x: number;
  y: number;
  r?: number;
  w?: number;
  h?: number;
  a?: number;
  id?: string;
  link?: string;
  /** pendulum start angle (degrees), gate period/open/phase, pulley span/counterweight/travel. */
  q?: number;
  period?: number;
  open?: number;
  phase?: number;
  span?: number;
  cw?: number;
  travel?: number;
};

export type PartInfo = { name: string; rots: number; tray: boolean; tip: string };

export const PARTS: Record<Kind, PartInfo> = {
  ramp: { name: "Ramp", rots: 8, tray: true, tip: "A short plank. Tap to tilt it." },
  beam: { name: "Long ramp", rots: 8, tray: true, tip: "A long plank. Tap to tilt it." },
  tramp: { name: "Trampoline", rots: 8, tray: true, tip: "Bounces things high." },
  spring: { name: "Spring", rots: 8, tray: true, tip: "Launches whatever touches it. Tap to aim." },
  fan: { name: "Fan", rots: 4, tray: true, tip: "Blows light things. Tap to turn it." },
  belt: { name: "Conveyor", rots: 2, tray: true, tip: "Carries things along. Tap to reverse." },
  seesaw: { name: "Seesaw", rots: 2, tray: true, tip: "Drop something heavy on one end." },
  domino: { name: "Domino", rots: 1, tray: true, tip: "Knock one, they all fall." },
  magnet: { name: "Magnet", rots: 1, tray: true, tip: "Pulls steel balls only." },
  pin: { name: "Pin", rots: 4, tray: true, tip: "Pops balloons. Tap to point it." },
  portal: { name: "Portal exit", rots: 1, tray: true, tip: "Whatever enters the blue portal comes out here." },
  wall: { name: "Wall", rots: 1, tray: false, tip: "" },
  ball: { name: "Ball", rots: 1, tray: false, tip: "" },
  steel: { name: "Steel ball", rots: 1, tray: false, tip: "" },
  heavy: { name: "Bowling ball", rots: 1, tray: false, tip: "" },
  rubber: { name: "Bouncy ball", rots: 1, tray: false, tip: "" },
  balloon: { name: "Balloon", rots: 1, tray: false, tip: "" },
  basket: { name: "Basket", rots: 1, tray: false, tip: "" },
  button: { name: "Button", rots: 1, tray: false, tip: "" },
  switch: { name: "Switch", rots: 1, tray: false, tip: "" },
  trapdoor: { name: "Trapdoor", rots: 2, tray: false, tip: "" },
  gate: { name: "Timed gate", rots: 1, tray: false, tip: "" },
  pulley: { name: "Pulley lift", rots: 1, tray: false, tip: "" },
  pendulum: { name: "Hammer", rots: 1, tray: false, tip: "" },
  lamp: { name: "Lamp", rots: 2, tray: false, tip: "" },
  crate: { name: "Crate", rots: 1, tray: false, tip: "" },
  portalIn: { name: "Portal", rots: 1, tray: false, tip: "" },
};

export const BALLS: Record<string, { r: number; m: number; e: number; f: number }> = {
  ball: { r: 0.32, m: 1, e: 0.45, f: 0.5 },
  steel: { r: 0.3, m: 2.5, e: 0.2, f: 0.4 },
  heavy: { r: 0.45, m: 5, e: 0.08, f: 0.6 },
  rubber: { r: 0.28, m: 0.6, e: 0.86, f: 0.7 },
};

const DEG = Math.PI / 180;

/** Plank angle (radians) for ramps, trampolines and the like. */
export function plankAngle(p: Placed): number {
  if (p.a !== undefined) return p.a * DEG;
  return (p.r ?? 0) * 22.5 * DEG;
}
export const plankLen = (p: Placed): number => p.w ?? (p.k === "beam" ? 5 : p.k === "tramp" ? 2 : p.k === "belt" ? 4 : 3);
/** Spring launch direction: r = 0 points up, each step turns 45° clockwise. */
export const springAngle = (p: Placed): number => (p.a !== undefined ? p.a * DEG : Math.PI / 2 - (p.r ?? 0) * (Math.PI / 4));
/** Fan and pin direction: r = 0 right for fans / up for pins, then quarter turns anticlockwise. */
export const fanAngle = (p: Placed): number => (p.r ?? 0) * (Math.PI / 2);
export const pinAngle = (p: Placed): number => Math.PI / 2 + (p.r ?? 0) * (Math.PI / 2);
export const SEESAW_TILT = 0.42;
export const seesawStart = (p: Placed): number => ((p.r ?? 0) === 0 ? SEESAW_TILT : -SEESAW_TILT);

function plank(p: Placed, extra: Partial<Shape> = {}): Shape {
  const a = plankAngle(p), h = plankLen(p) / 2;
  const c = Math.cos(a) * h, s = Math.sin(a) * h;
  return { t: "s", ax: p.x - c, ay: p.y - s, bx: p.x + c, by: p.y + s, r: 0.13, e: 0.15, f: 0.5, ...extra } as Shape;
}

/** Adds the bodies and sensors for one part. `i` is the part's index in the level (fixed parts first). */
export function addPart(w: World, p: Placed, i: number): void {
  const B = (b: Body): void => {
    w.bodies.push(b);
  };
  const S = (s: Sensor): void => {
    w.sensors.push(s);
  };
  switch (p.k) {
    case "ramp":
    case "beam":
      B(staticBody("plank", i, [plank(p)]));
      break;
    case "tramp":
      B(staticBody("tramp", i, [plank(p, { tramp: true, e: 0.9, f: 0.6, r: 0.16 })]));
      break;
    case "belt": {
      const dir = (p.r ?? 0) === 0 ? 1 : -1;
      B(staticBody("belt", i, [{ ...plank({ ...p, a: 0 }), r: 0.22, f: 0.95, surf: 4.2 * dir } as Shape]));
      break;
    }
    case "spring": {
      const a = springAngle(p), dx = Math.cos(a), dy = Math.sin(a);
      B(staticBody("spring", i, [{ t: "b", x: p.x - dx * 0.25, y: p.y - dy * 0.25, hw: 0.45, hh: 0.17, a: a - Math.PI / 2, e: 0.1, f: 0.6 }]));
      S({ t: "spring", part: i, x: p.x + dx * 0.2, y: p.y + dy * 0.2, dx, dy, r: 0.32, speed: 16, fired: -1 });
      break;
    }
    case "fan": {
      const a = fanAngle(p), dx = Math.cos(a), dy = Math.sin(a);
      B(staticBody("fan", i, [{ t: "b", x: p.x, y: p.y, hw: 0.45, hh: 0.45, a, e: 0.2, f: 0.5 }]));
      S({ t: "fan", part: i, x: p.x + dx * 0.45, y: p.y + dy * 0.45, dx, dy, len: 6, hw: 0.85, force: 34, on: !p.id, name: p.id });
      break;
    }
    case "seesaw":
      B(dofBody("seesaw", i, [
        { t: "s", ax: -2.5, ay: 0, bx: 2.5, by: 0, r: 0.14, e: 0.1, f: 0.7 },
        { t: "s", ax: -2.42, ay: 0, bx: -2.42, by: 0.5, r: 0.08, e: 0.1, f: 0.5 },
        { t: "s", ax: 2.42, ay: 0, bx: 2.42, by: 0.5, r: 0.08, e: 0.1, f: 0.5 },
      ], {
        px: p.x, py: p.y, q: seesawStart(p), lo: -SEESAW_TILT, hi: SEESAW_TILT, locked: false, damp: 0.2,
        masses: [{ x: -2.5, y: 0, m: 0.25, k: 1 }, { x: 2.5, y: 0, m: 0.25, k: 1 }], inertia: 0.6,
      }));
      break;
    case "domino":
      B(boxBody(i, p.x, p.y, 0.14, 0.65, 0, 0.6, "domino", 0.05, 0.6));
      break;
    case "crate":
      B(boxBody(i, p.x, p.y, 0.45, 0.45, 0, 1.6, "crate", 0.05, 0.6));
      break;
    case "magnet":
      B(staticBody("magnet", i, [{ t: "b", x: p.x, y: p.y, hw: 0.45, hh: 0.45, a: 0, e: 0.1, f: 0.6 }]));
      S({ t: "magnet", part: i, x: p.x, y: p.y, r: 4.5, force: 100 });
      break;
    case "pin": {
      const a = pinAngle(p), dx = Math.cos(a) * 0.4, dy = Math.sin(a) * 0.4;
      B(staticBody("pin", i, [{ t: "s", ax: p.x - dx, ay: p.y - dy, bx: p.x + dx, by: p.y + dy, r: 0.08, pin: true, e: 0.2, f: 0.5 }]));
      break;
    }
    case "portal":
      S({ t: "portal", part: i, x: p.x, y: p.y, r: 0.45, to: -1, used: 0 });
      break;
    case "portalIn":
      S({ t: "portal", part: i, x: p.x, y: p.y, r: 0.45, to: -2, used: 0 });
      break;
    case "wall":
      B(staticBody("wall", i, [{ t: "b", x: p.x, y: p.y, hw: (p.w ?? 1) / 2, hh: (p.h ?? 1) / 2, a: (p.a ?? 0) * DEG, e: 0.2, f: 0.6 }]));
      break;
    case "ball":
    case "steel":
    case "heavy":
    case "rubber": {
      const s = BALLS[p.k];
      // Bowling balls are too big for baskets: they are the hammer, never the goal.
      const b = ballBody(i, p.x, p.y, s.r, s.m, s.e, s.f, p.k === "heavy" ? "heavy" : "ball");
      b.steel = p.k === "steel";
      B(b);
      break;
    }
    case "balloon": {
      const b = ballBody(i, p.x, p.y, 0.45, 0.15, 0.3, 0.3, "balloon");
      b.gs = -0.5;
      b.drag = 1.4;
      b.adrag = 2;
      B(b);
      break;
    }
    case "basket":
      B(staticBody("basket", i, [
        { t: "b", x: p.x - 0.95, y: p.y + 0.05, hw: 0.12, hh: 0.7, a: 0, e: 0.1, f: 0.6 },
        { t: "b", x: p.x + 0.95, y: p.y + 0.05, hw: 0.12, hh: 0.7, a: 0, e: 0.1, f: 0.6 },
        { t: "b", x: p.x, y: p.y - 0.65, hw: 1.07, hh: 0.12, a: 0, e: 0.05, f: 0.8 },
      ]));
      S({ t: "basket", part: i, x: p.x, y: p.y - 0.05, hw: 0.83, hh: 0.5 });
      break;
    case "button":
    case "switch":
      B(staticBody(p.k, i, [{ t: "b", x: p.x, y: p.y, hw: 0.6, hh: 0.12, a: 0, e: 0.1, f: 0.6 }]));
      S({ t: "switch", part: i, x: p.x, y: p.y + 0.3, hw: 0.5, hh: 0.22, pressed: false, link: p.link, goal: p.k === "button" });
      break;
    case "lamp":
      B(staticBody("lamp", i, [{ t: "b", x: p.x, y: p.y, hw: 0.55, hh: 0.14, a: 0, e: 0.05, f: 0.8 }]));
      // r = 0: the contact plate faces up; r = 1: it hangs facing down.
      S({ t: "lamp", part: i, x: p.x, y: p.y + ((p.r ?? 0) === 1 ? -0.3 : 0.42), r: 0.3, lit: false });
      break;
    case "trapdoor": {
      const len = p.w ?? 2, dir = (p.r ?? 0) === 0 ? 1 : -1;
      B(Object.assign(dofBody("trapdoor", i, [{ t: "s", ax: 0, ay: 0, bx: len * dir, by: 0, r: 0.13, e: 0.1, f: 0.6 }], {
        px: p.x, py: p.y, q: 0, lo: dir > 0 ? -1.45 : 0, hi: dir > 0 ? 0 : 1.45, locked: true, damp: 0.5,
        masses: [{ x: (len / 2) * dir, y: 0, m: 0.6, k: 1 }],
      }), { name: p.id }));
      break;
    }
    case "gate": {
      const h = p.h ?? 2;
      B(dofBody("gate", i, [{ t: "s", ax: 0, ay: -h / 2, bx: 0, by: h / 2, r: 0.16, e: 0.1, f: 0.4 }], {
        px: p.x, py: p.y, slide: { dx: 0, dy: 1 }, q: 0, lo: 0, hi: h + 0.4, locked: true, damp: 0, masses: [],
        drive: { period: p.period ?? 4, open: p.open ?? 1.6, phase: p.phase ?? 0, dist: h + 0.4 },
      }));
      break;
    }
    case "pulley": {
      // Left platform at (x, y) goes down as q grows; the right platform, `span` along, comes up by the same amount.
      const span = p.span ?? 4, travel = p.travel ?? 2.5, dy = p.h ?? 0;
      B(dofBody("pulley", i, [
        { t: "s", ax: -0.8, ay: 0, bx: 0.8, by: 0, r: 0.13, e: 0.05, f: 0.8, k: 1 },
        { t: "s", ax: -0.8, ay: 0, bx: -0.8, by: 0.4, r: 0.08, e: 0.05, f: 0.5, k: 1 },
        { t: "s", ax: 0.8, ay: 0, bx: 0.8, by: 0.4, r: 0.08, e: 0.05, f: 0.5, k: 1 },
        { t: "s", ax: span - 0.8, ay: dy, bx: span + 0.8, by: dy, r: 0.13, e: 0.05, f: 0.8, k: -1 },
      ], {
        px: p.x, py: p.y, slide: { dx: 0, dy: -1 }, q: 0, lo: 0, hi: travel, locked: false, damp: 1.2,
        masses: [{ x: 0, y: 0, m: 0.4, k: 1 }, { x: span, y: dy, m: p.cw ?? 1.5, k: -1 }],
      }));
      break;
    }
    case "pendulum": {
      const len = p.w ?? 3;
      B(Object.assign(dofBody("pendulum", i, [{ t: "c", x: 0, y: -len, r: 0.5, e: 0.3, f: 0.4 }], {
        px: p.x, py: p.y, q: (p.q ?? 0) * DEG, lo: -3, hi: 3, locked: !!p.id, damp: 0.03,
        masses: [{ x: 0, y: -len, m: 3, k: 1 }], inertia: 0.2,
      }), { name: p.id }));
      break;
    }
  }
}

export type Level = {
  name: string;
  /** One line telling the player what to do. */
  tip: string;
  goal: Goal;
  fixed: Placed[];
  tray: Partial<Record<Kind, number>>;
  par: number;
  stars: [number, number][];
  /** Only this kind of ball counts for the basket (others are helpers). */
  target?: Kind;
  /** One part of a working machine, revealed by the hint button. */
  hint: Placed;
  time?: number;
};

export function frame(w: World): void {
  w.bodies.push(staticBody("frame", -1, [
    { t: "b", x: BOARD_W / 2, y: -0.5, hw: BOARD_W / 2 + 0.6, hh: 0.5, a: 0, e: 0.15, f: 0.7 },
    { t: "b", x: -0.3, y: BOARD_H / 2 + 0.5, hw: 0.3, hh: BOARD_H / 2 + 1.5, a: 0, e: 0.2, f: 0.5 },
    { t: "b", x: BOARD_W + 0.3, y: BOARD_H / 2 + 0.5, hw: 0.3, hh: BOARD_H / 2 + 1.5, a: 0, e: 0.2, f: 0.5 },
  ]));
}

export function buildWorld(level: Level, placed: Placed[]): World {
  const w = newWorld(level.goal, BOARD_W, BOARD_H);
  frame(w);
  const all = [...level.fixed, ...placed];
  // Build player parts in a fixed order so the same machine behaves the same however it was assembled.
  const key = (p: Placed): string => `${p.k}|${p.x.toFixed(2)}|${p.y.toFixed(2)}|${p.r ?? 0}`;
  const order = all.map((_, i) => i);
  const f = level.fixed.length;
  order.sort((a, b) => (a < f || b < f ? a - b : key(all[a]) < key(all[b]) ? -1 : key(all[a]) > key(all[b]) ? 1 : a - b));
  for (const i of order) addPart(w, all[i], i);
  if (level.target) for (const b of w.bodies) if (b.tag === "ball" && all[b.part]?.k !== level.target) b.tag = "helper";
  // Wire every entry portal to the first exit portal.
  const exit = w.sensors.findIndex((s) => s.t === "portal" && s.to === -1);
  for (const s of w.sensors) if (s.t === "portal" && s.to === -2) s.to = exit;
  for (const [x, y] of level.stars) w.sensors.push({ t: "star", part: -1, x, y, r: 0.32, got: false });
  return w;
}

/** Shapes a part occupies on the board (for placement checks and picking). */
export function footprint(p: Placed): Shape[] {
  const w = newWorld("basket", BOARD_W, BOARD_H);
  addPart(w, p, 0);
  const out: Shape[] = [];
  for (const b of w.bodies) {
    out.push(...b.world);
    if (b.kind === "dof" && !b.dof!.slide) out.push({ t: "c", x: b.dof!.px, y: b.dof!.py, r: 0.25 });
  }
  for (const s of w.sensors) {
    if (s.t === "portal") out.push({ t: "c", x: s.x, y: s.y, r: s.r });
    else if (s.t === "spring") out.push({ t: "c", x: s.x, y: s.y, r: 0.25 });
  }
  if (p.k === "pulley") {
    const span = p.span ?? 4, travel = p.travel ?? 2.5, dy = p.h ?? 0;
    // Keep the whole travel of both platforms clear.
    out.push({ t: "b", x: p.x, y: p.y - travel / 2, hw: 0.8, hh: travel / 2, a: 0 });
    out.push({ t: "b", x: p.x + span, y: p.y + dy + travel / 2, hw: 0.8, hh: travel / 2, a: 0 });
  }
  return out;
}

function bounds(shapes: Shape[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) {
    const pts: [number, number, number][] = s.t === "c" ? [[s.x, s.y, s.r]] : s.t === "s" ? [[s.ax, s.ay, s.r], [s.bx, s.by, s.r]] : [[s.x, s.y, Math.max(s.hw, s.hh)]];
    for (const [x, y, r] of pts) {
      x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
    }
  }
  return [x0, y0, x1, y1];
}

/** True when a part fits: inside the board and not touching any other part. `skip` is an index into `placed` to ignore. */
export function canPlace(level: Level, placed: Placed[], p: Placed, skip = -1): boolean {
  const mine = footprint(p);
  const [x0, y0, x1, y1] = bounds(mine);
  if (x0 < 0.05 || y0 < 0.05 || x1 > BOARD_W - 0.05 || y1 > BOARD_H + 0.6) return false;
  const others = [...level.fixed, ...placed.filter((_, i) => i !== skip)];
  for (const o of others) {
    for (const a of footprint(o)) for (const b of mine) if (shapeGap(a, b) < 0.04) return false;
  }
  for (const [sx, sy] of level.stars) for (const b of mine) if (shapeGap(b, { t: "c", x: sx, y: sy, r: 0.25 }) < 0) return false;
  return true;
}

/** Index of the placed part under a board point, or -1. */
export function pick(placed: Placed[], x: number, y: number): number {
  const probe: Shape = { t: "c", x, y, r: 0.3 };
  let best = -1, bestGap = Infinity;
  placed.forEach((p, i) => {
    for (const s of footprint(p)) {
      const g = shapeGap(s, probe);
      if (g < 0.05 && g < bestGap) {
        bestGap = g;
        best = i;
      }
    }
  });
  return best;
}

export const snap = (v: number): number => Math.round(v / SNAP) * SNAP;

export type Outcome = { won: boolean; t: number; bonus: number; stars: [boolean, boolean, boolean] };

export function grade(level: Level, w: World, used: number): Outcome {
  const got = w.sensors.filter((s) => s.t === "star" && s.got).length;
  const total = level.stars.length;
  return { won: w.won, t: w.t, bonus: got, stars: [w.won, w.won && used <= level.par, w.won && got === total] };
}

/** Plays a level to the end with the given parts. */
export function play(level: Level, placed: Placed[], maxT = level.time ?? 22): Outcome {
  const w = simulate(buildWorld(level, placed), maxT);
  return grade(level, w, placed.length);
}
