/**
 * Sky Relay flight rules. Pure: no three.js, no DOM, no randomness, so a flight replays exactly.
 * The glider banks to turn, trades height for speed (dive to gain it, climb to spend it, stall if you spend too
 * much), and is pushed about by wind. Routes add sliding and pulsing gates, storm cells and boost rings.
 */
import { clamp } from "../kit/math";

/** A stretch of the route (by distance) where the air pushes sideways (x) or up and down (y). */
export type Gust = { from: number; to: number; x: number; y: number };
export type FlightCourse = {
  id: string;
  name: string;
  level: number;
  blurb: string;
  count: number;
  interval: number;
  /** Cruising speed. */
  speed: number;
  /** How far gates sit from the middle of the route. */
  width: number;
  radius: number;
  /** Strength of the steady crosswind swell. */
  wind: number;
  /** How far the moving gates slide from side to side (0: none move). */
  sway: number;
  /** How much gates shrink and grow, as a share of their radius (0: steady). */
  pulse: number;
  /** A storm cell sits in every n-th gap between gates (0: none). */
  storms: number;
  /** A boost ring sits in every n-th gap between gates (0: none). */
  boosts: number;
  gusts: Gust[];
  /** Time-attack targets in seconds: gold, silver, bronze. */
  medals: [number, number, number];
};

export const COURSES: FlightCourse[] = [
  { id: "orchard", name: "Cloud Orchard", level: 1, blurb: "calm air", count: 8, interval: 26, speed: 10, width: 4, radius: 3, wind: 0, sway: 0, pulse: 0, storms: 0, boosts: 3, gusts: [], medals: [19.5, 21.5, 28] },
  { id: "spires", name: "Copper Spires", level: 2, blurb: "crosswind, first storms", count: 11, interval: 24, speed: 11, width: 5.6, radius: 2.7, wind: 0.9, sway: 0, pulse: 0, storms: 4, boosts: 3,
    gusts: [{ from: 110, to: 150, x: 7, y: 0 }], medals: [22.8, 24.5, 31] },
  { id: "canyon", name: "Thermal Canyon", level: 3, blurb: "updrafts, pulsing gates", count: 12, interval: 24, speed: 11.5, width: 5, radius: 2.6, wind: 0.5, sway: 0, pulse: 0.25, storms: 3, boosts: 4,
    gusts: [{ from: 60, to: 95, x: 0, y: 7 }, { from: 150, to: 185, x: 0, y: -6 }, { from: 230, to: 262, x: -7, y: 4 }], medals: [24.2, 26.5, 33] },
  { id: "aurora", name: "Aurora Pass", level: 4, blurb: "sliding gates, strong wind", count: 14, interval: 24, speed: 12, width: 6.2, radius: 2.45, wind: 1.5, sway: 1.6, pulse: 0, storms: 3, boosts: 4,
    gusts: [{ from: 120, to: 160, x: -8, y: 0 }, { from: 260, to: 300, x: 8, y: -3 }], medals: [27.3, 29.8, 37] },
  { id: "tempest", name: "Tempest Run", level: 5, blurb: "everything at once", count: 16, interval: 22, speed: 13.5, width: 6.8, radius: 2.3, wind: 1.8, sway: 2, pulse: 0.3, storms: 2, boosts: 3,
    gusts: [{ from: 70, to: 100, x: 9, y: 0 }, { from: 160, to: 195, x: -6, y: 6 }, { from: 250, to: 285, x: 0, y: -7 }, { from: 320, to: 350, x: -9, y: 0 }], medals: [25, 27, 34] },
];

export const MISS_PENALTY = 3;
export const STORM_PENALTY = 2;
export const STORM_R = 2.2;
export const BOOST_R = 1.6;
export const MAX_ROLL = 0.95;
const TURN = 42;
const SIDE_DRAG = 3.2;
const CLIMB = 7;
/** Speed gained per unit of height lost (and spent per unit climbed). */
const ENERGY = 0.6;
const THRUST = 0.6;
const BOOST_SPEED = 6;
const BOOST_TIME = 1.6;

export type Gate = { x: number; y: number; distance: number; sway: number; rate: number; phase: number; radius: number };
type Spot = { x: number; y: number; distance: number };

export function gatesFor(c: FlightCourse): Gate[] {
  return Array.from({ length: c.count }, (_, i) => ({
    x: i === 0 ? 0 : c.width * Math.sin(i * 1.19),
    y: i === 0 ? 4 : 4.4 + 2.2 * Math.sin(i * 1.61),
    distance: 24 + i * c.interval,
    // every other gate from the third on slides from side to side
    sway: i >= 2 && i % 2 === 0 ? c.sway : 0,
    rate: 1.1 + (i % 3) * 0.25,
    phase: i * 2.1,
    radius: c.radius,
  }));
}

/** Where a gate is and how big its opening is at a moment of the flight. */
export function gateAt(g: Gate, pulse: number, time: number): { x: number; y: number; r: number } {
  return { x: g.x + g.sway * Math.sin(time * g.rate + g.phase), y: g.y, r: g.radius * (1 - pulse * (0.5 + 0.5 * Math.sin(time * 1.7 + g.phase))) };
}

/**
 * Storm cells sit beside the straight line between two gates, on the side you are coming from: turn for the next
 * gate early and you stay clear, turn late and you fly into it.
 */
export function stormsFor(c: FlightCourse, gates = gatesFor(c)): Spot[] {
  const out: Spot[] = [];
  if (!c.storms) return out;
  for (let i = 1; i + 1 < gates.length; i++) {
    if (i % c.storms !== c.storms - 1) continue;
    const a = gates[i];
    const b = gates[i + 1];
    const side = a.x === b.x ? (i % 2 ? 1 : -1) : Math.sign(a.x - b.x);
    out.push({ x: (a.x + b.x) / 2 + side * (STORM_R + 1.6 + a.sway + b.sway), y: (a.y + b.y) / 2, distance: (a.distance + b.distance) / 2 });
  }
  return out;
}

/** Boost rings hang a little below the line between two gates: dip through one for a burst of speed. */
export function boostsFor(c: FlightCourse, gates = gatesFor(c)): Spot[] {
  const out: Spot[] = [];
  if (!c.boosts) return out;
  for (let i = 0; i + 1 < gates.length; i++) {
    if (i % c.boosts !== 0 || (c.storms && i % c.storms === c.storms - 1)) continue;
    const a = gates[i];
    const b = gates[i + 1];
    out.push({ x: (a.x + b.x) / 2, y: Math.max(1.6, (a.y + b.y) / 2 - 1.1), distance: (a.distance + b.distance) / 2 });
  }
  return out;
}

/** The push of the air at a point along the route, as an acceleration. */
export function windAt(c: FlightCourse, distance: number): { x: number; y: number } {
  let x = Math.sin(distance * 0.055) * c.wind * 4;
  let y = 0;
  for (const g of c.gusts) {
    // ramps in and out over 5 units so a gust is a shove, not a wall
    const k = clamp(Math.min(distance - g.from, g.to - distance) / 5, 0, 1);
    x += g.x * k;
    y += g.y * k;
  }
  return { x, y };
}

export function newFlight(c: FlightCourse) {
  const gates = gatesFor(c);
  return {
    course: c,
    gates,
    storms: stormsFor(c, gates),
    boosts: boostsFor(c, gates),
    x: 0,
    y: 4,
    vx: 0,
    vy: 0,
    roll: 0,
    speed: c.speed,
    stalled: false,
    boost: 0,
    distance: 0,
    time: 0,
    penalty: 0,
    next: 0,
    nextStorm: 0,
    nextBoost: 0,
    stormsHit: 0,
    boostsHit: 0,
    chain: 0,
    longest: 0,
    hits: 0,
    score: 0,
  };
}
export type Flight = ReturnType<typeof newFlight>;
export type FlightEvent = "miss" | "clear" | "perfect" | "boost" | "storm" | "stall";

/** Speed below which the wings stop lifting. */
export const stallSpeed = (c: FlightCourse): number => c.speed * 0.68;

/**
 * Flies for dt seconds. `horizontal` banks (-1 left .. 1 right), `climb` pulls up (1) or pushes down (-1).
 * Returns what happened, if anything; a gate result wins over a boost, storm or stall in the same step.
 */
export function stepFlight(f: Flight, horizontal: number, climb: number, dt: number): FlightEvent | undefined {
  if (f.next >= f.gates.length) return;
  const c = f.course;
  let event: FlightEvent | undefined;
  f.time += dt;
  const lift = clamp(f.speed / c.speed, 0.4, 1.3);
  const wind = windAt(c, f.distance);
  // bank to turn: the stick rolls the wings and the tilted lift pulls the glider sideways
  f.roll += (clamp(horizontal, -1, 1) * MAX_ROLL - f.roll) * (1 - Math.exp(-9 * dt));
  f.vx += (Math.sin(f.roll) * TURN * lift - f.vx * SIDE_DRAG + wind.x) * dt;
  // stall: too slow to climb, so the nose drops until speed comes back
  if (!f.stalled && f.speed < stallSpeed(c)) {
    f.stalled = true;
    event = "stall";
  } else if (f.stalled && f.speed > stallSpeed(c) + 1.2) f.stalled = false;
  const want = f.stalled ? -4.5 : clamp(climb, -1, 1) * CLIMB * lift;
  f.vy += (want - f.vy) * (1 - Math.exp(-6 * dt)) + wind.y * dt;
  const x = f.x + f.vx * dt;
  const y = f.y + f.vy * dt;
  f.x = clamp(x, -12, 12);
  f.y = clamp(y, 0.6, 9.6);
  if (f.x !== x) f.vx = 0;
  if (f.y !== y) f.vy = 0;
  // energy: height is speed in the bank
  f.boost = Math.max(0, f.boost - dt);
  f.speed += (-f.vy * ENERGY + (c.speed + (f.boost > 0 ? BOOST_SPEED : 0) - f.speed) * THRUST) * dt;
  f.speed = clamp(f.speed, c.speed * 0.5, c.speed * 1.8);
  f.distance += f.speed * dt;

  const storm = f.storms[f.nextStorm];
  if (storm && f.distance >= storm.distance) {
    f.nextStorm++;
    if (Math.hypot(f.x - storm.x, f.y - storm.y) < STORM_R) {
      f.stormsHit++;
      f.penalty += STORM_PENALTY;
      f.speed = Math.max(c.speed * 0.5, f.speed * 0.6);
      f.boost = 0;
      f.chain = 0;
      event = "storm";
    }
  }
  const ring = f.boosts[f.nextBoost];
  if (ring && f.distance >= ring.distance) {
    f.nextBoost++;
    if (Math.hypot(f.x - ring.x, f.y - ring.y) < BOOST_R) {
      f.boostsHit++;
      f.boost = BOOST_TIME;
      f.score += 30;
      event = "boost";
    }
  }
  const gate = f.gates[f.next];
  if (f.distance < gate.distance) return event;
  f.next++;
  const at = gateAt(gate, c.pulse, f.time);
  const offset = Math.hypot(f.x - at.x, f.y - at.y);
  if (offset > at.r) {
    f.chain = 0;
    f.penalty += MISS_PENALTY;
    return "miss";
  }
  f.hits++;
  f.chain++;
  f.longest = Math.max(f.longest, f.chain);
  const perfect = offset <= at.r * 0.42;
  f.score += (perfect ? 150 : 100) + 20 * Math.min(5, f.chain - 1);
  return perfect ? "perfect" : "clear";
}

/** The time that counts: flying time plus penalties for missed gates and storms. */
export const finalTime = (f: Flight): number => f.time + f.penalty;

export type Medal = "Gold" | "Silver" | "Bronze" | "Flight complete";
export function medalFor(c: FlightCourse, seconds: number): Medal {
  return seconds <= c.medals[0] ? "Gold" : seconds <= c.medals[1] ? "Silver" : seconds <= c.medals[2] ? "Bronze" : "Flight complete";
}
export const flightMedal = (f: Flight): Medal => medalFor(f.course, finalTime(f));
