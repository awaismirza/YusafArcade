/** Moonbound Express flight model. Pure: no three.js, no DOM, no randomness. */
import { clamp } from "../kit/math";

/** A landing pad. A pad with sway slides from side to side: x is the middle of its track. */
export type Pad = { x: number; width: number; sway?: number; pace?: number };
export type Contract = {
  id: string;
  name: string;
  /** The world being landed on, for the picker and the colour of the ground. */
  body: string;
  cargo: string;
  /** One line for the stage picker. */
  hazard: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  startX: number;
  /** Deliveries in order. The run ends on the last pad. */
  pads: Pad[];
  gravity: number;
  fuel: number;
  /** Fuel that must be left in the tank for the third star. */
  par: number;
  ridge: number;
  /** Sideways push in m/s², with a gust that swells and fades over the period. */
  wind?: { push: number; gust: number; period: number };
  /** Rock walls rise this high on both sides of a slot this wide around each pad. */
  canyon?: { depth: number; gap: number };
  /** Fragile cargo: a much gentler touchdown, and no bouncing. */
  fragile?: boolean;
  /** Fuel taken on at each stop of a multi-stop run. */
  refuel?: number;
  ground: number;
};

export const CONTRACTS: Contract[] = [
  { id: "beacon", name: "Beacon Bay", body: "The Moon", cargo: "Radio batteries", hazard: "Wide pad · easy gravity", difficulty: 1, startX: -2, pads: [{ x: 1, width: 5.6 }], gravity: 1.05, fuel: 100, par: 50, ridge: 1, ground: 0x9a91a0 },
  { id: "lark", name: "Lark Observatory", body: "The Moon", cargo: "Telescope lens", hazard: "Long crossing · rough ridges", difficulty: 2, startX: 5, pads: [{ x: -5.5, width: 4.6 }], gravity: 1.2, fuel: 80, par: 35, ridge: 2, ground: 0x9a91a0 },
  { id: "feather", name: "Feather Rock", body: "Asteroid · low gravity", cargo: "Survey drones", hazard: "Floaty · tiny fuel tank", difficulty: 2, startX: -7, pads: [{ x: 5, width: 3.8 }], gravity: 0.5, fuel: 30, par: 12, ridge: 6, ground: 0x8f9bb0 },
  { id: "dust", name: "Dust Devil Flats", body: "Mars", cargo: "Water filters", hazard: "Gusting crosswind", difficulty: 3, startX: 6, pads: [{ x: -4, width: 4.4 }], gravity: 1.3, fuel: 75, par: 28, ridge: 3, wind: { push: 0.55, gust: 0.75, period: 5 }, ground: 0xb07a5e },
  { id: "glass", name: "Glass Garden", body: "The Moon", cargo: "Greenhouse panes", hazard: "Fragile · feather-soft landing", difficulty: 3, startX: -6, pads: [{ x: 5, width: 4.2 }], gravity: 1.3, fuel: 70, par: 25, ridge: 4, fragile: true, ground: 0x9a91a0 },
  { id: "rover", name: "Rover Rendezvous", body: "Mars", cargo: "Spare wheels", hazard: "The pad keeps moving", difficulty: 4, startX: 7, pads: [{ x: -3, width: 3.8, sway: 3, pace: 0.55 }], gravity: 1.35, fuel: 62, par: 22, ridge: 5, ground: 0xb07a5e },
  { id: "needle", name: "Needle Canyon", body: "Mars", cargo: "Drill bits", hazard: "A narrow slot between cliffs", difficulty: 4, startX: -8, pads: [{ x: 4, width: 3.3 }], gravity: 1.4, fuel: 72, par: 22, ridge: 7, canyon: { depth: 5.2, gap: 4.4 }, ground: 0xa56a52 },
  { id: "iron", name: "Iron Giant", body: "Heavy world · strong gravity", cargo: "Reactor core", hazard: "Falls fast · thirsty engine", difficulty: 5, startX: 6, pads: [{ x: -4.5, width: 3.6 }], gravity: 2.2, fuel: 70, par: 18, ridge: 8, ground: 0x75697d },
  {
    id: "tour", name: "Grand Tour", body: "Mars", cargo: "Three parcels", hazard: "Three stops · wind · one tank", difficulty: 5, startX: -9,
    pads: [{ x: -4.5, width: 3.6 }, { x: 2.2, width: 3.4, sway: 1.5, pace: 0.6 }, { x: 8.6, width: 3.2 }],
    gravity: 1.4, fuel: 76, par: 15, ridge: 9, wind: { push: -0.3, gust: 0.6, period: 6 }, refuel: 15, ground: 0xb07a5e,
  },
];

export const SAFE_FALL = 1.8,
  FRAGILE_FALL = 1.05,
  SAFE_DRIFT = 1.3,
  SAFE_TILT = 0.26,
  MAX_TILT = 0.36,
  CEILING = 14,
  EDGE = 13.7;
/** Half the width of the landing gear: leg spread plus the outer edge of each shoe. */
export const FOOT = 0.71 + 0.16;
const LIFT = 5.33,
  JETS = 2.6,
  FUEL_WEIGHT = 0.3;

export const safeFall = (c: Contract): number => (c.fragile ? FRAGILE_FALL : SAFE_FALL);
export const padX = (p: Pad, t: number): number => p.x + (p.sway ?? 0) * Math.sin((p.pace ?? 0) * t);
export const padSpeed = (p: Pad, t: number): number => (p.sway ?? 0) * (p.pace ?? 0) * Math.cos((p.pace ?? 0) * t);
export const windAt = (c: Contract, t: number): number => (c.wind ? c.wind.push + c.wind.gust * Math.sin((t * 2 * Math.PI) / c.wind.period) * Math.sin(t * 0.37 + 1) : 0);

export type Flight = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Lean in radians, positive to the right. The main engine pushes along it. */
  tilt: number;
  spin: number;
  fuel: number;
  t: number;
  /** Index of the next pad to deliver to. */
  stop: number;
  /** Sitting on a pad between deliveries: lift takes off again. */
  grounded: boolean;
  /** The pad the lander is sitting on, or -1. */
  on: number;
  bounces: number;
  /** Speed of the last soft touchdown, for the score. */
  impact: number;
  /** Landing gear compression and its speed: a damped spring the art squashes with. */
  gear: number;
  gearV: number;
  why: "" | "fast" | "drift" | "tilt" | "dry";
  result: "flying" | "landed" | "hard" | "rough" | "lost";
};
export type FlightEvent = "bounce" | "stop" | "wrong" | "landed" | "hard" | "rough" | "lost" | "liftoff";

export const spawn = (c: Contract): Flight => ({
  x: c.startX, y: 9.4, vx: 0, vy: -0.32, tilt: 0, spin: 0, fuel: c.fuel, t: 0, stop: 0, grounded: false, on: -1, bounces: 0, impact: 0, gear: 0, gearV: 0, why: "", result: "flying",
});

/** Height of the ground. Flat (zero) under every pad and along a sliding pad's track. */
export function terrain(c: Contract, x: number): number {
  let edge = 1,
    off = Infinity;
  for (const p of c.pads) {
    const d = Math.abs(x - p.x) - (p.sway ?? 0);
    edge = Math.min(edge, clamp((d - p.width / 2) / 1.7, 0, 1));
    off = Math.min(off, d);
  }
  const wall = c.canyon ? c.canyon.depth * clamp((off - c.canyon.gap / 2) / 0.8, 0, 1) : 0;
  return edge * (1 + 0.58 * Math.sin(x * 0.75 + c.ridge) + 0.32 * Math.cos(x * 1.4 - c.ridge)) + wall;
}

/** The highest ground under the hull and both feet. */
export const groundUnder = (c: Contract, x: number): number => Math.max(terrain(c, x - FOOT), terrain(c, x), terrain(c, x + FOOT));
/** Height of the feet above the ground. */
export const clearance = (c: Contract, s: Flight): number => Math.max(0, s.y - groundUnder(c, s.x));
/** The engine works harder against a full tank: 1 when empty. */
export const mass = (s: Flight): number => 1 + (FUEL_WEIGHT * s.fuel) / 100;

/** Lets the landing gear spring settle. Runs every frame, also after touchdown. */
export function settleGear(s: Flight, dt: number): void {
  s.gearV += (-s.gear * 260 - s.gearV * 13) * dt;
  s.gear = clamp(s.gear + s.gearV * dt, -0.12, 0.3);
}

/** Advances the flight by dt seconds. side is -1..1, lift is the main engine. */
export function fly(s: Flight, c: Contract, side: number, lift: boolean, dt: number): FlightEvent | undefined {
  if (s.result !== "flying") return;
  s.t += dt;
  if (s.grounded) {
    // Riding the pad between deliveries, upright, until the engine fires again.
    const p = c.pads[s.on];
    s.x += padX(p, s.t) - padX(p, s.t - dt);
    s.tilt = s.spin = 0;
    if (s.fuel <= 0) {
      // Stranded part-way through a run with an empty tank.
      s.why = "dry";
      s.result = "lost";
      return "lost";
    }
    if (!lift) return;
    s.grounded = false;
    s.on = -1;
    s.vy = 0.7;
    s.vx = padSpeed(p, s.t);
    return "liftoff";
  }
  side = clamp(side, -1, 1);
  const burn = (lift ? 5.5 : 0) + Math.abs(side) * 1.7;
  const power = burn > 0 && dt > 0 ? Math.min(1, s.fuel / (burn * dt)) : 0;
  s.fuel = Math.max(0, s.fuel - power * burn * dt);
  // The side jets tip the lander, so the main engine pushes it sideways too.
  s.spin += ((side * power * MAX_TILT - s.tilt) * 40 - s.spin * 11) * dt;
  s.tilt += s.spin * dt;
  const m = mass(s);
  const push = lift ? (power * LIFT) / m : 0;
  s.vx += (Math.sin(s.tilt) * push + (side * power * JETS) / m + windAt(c, s.t) - 0.4 * s.vx) * dt;
  s.vy += (Math.cos(s.tilt) * push - c.gravity) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (Math.abs(s.x) > EDGE || s.y > CEILING) {
    s.result = "lost";
    return "lost";
  }
  const ground = groundUnder(c, s.x);
  if (s.y > ground) return;
  s.y = ground;
  const down = -s.vy;
  const at = c.pads.findIndex((p) => Math.abs(s.x - padX(p, s.t)) + FOOT <= p.width / 2);
  if (at < 0) {
    s.result = "rough";
    return "rough";
  }
  const limit = safeFall(c);
  s.gearV += Math.min(down, 3) * 1.1;
  s.why = Math.abs(s.tilt) > SAFE_TILT ? "tilt" : Math.abs(s.vx - padSpeed(c.pads[at], s.t)) > SAFE_DRIFT ? "drift" : down > limit ? "fast" : "";
  if (s.why === "fast" && !c.fragile && down <= limit * 1.5 && s.bounces < 2) {
    // A firm landing: the gear soaks it up and springs the lander back off the pad.
    s.why = "";
    s.bounces++;
    s.vy = down * 0.42;
    s.vx *= 0.7;
    return "bounce";
  }
  if (s.why) {
    s.result = "hard";
    return "hard";
  }
  s.impact = down;
  s.vx = s.vy = 0;
  if (at !== s.stop) {
    s.grounded = true;
    s.on = at;
    return "wrong";
  }
  s.stop++;
  if (s.stop === c.pads.length) {
    s.result = "landed";
    return "landed";
  }
  s.grounded = true;
  s.on = at;
  s.fuel += c.refuel ?? 0;
  return "stop";
}

export const landingPoints = (s: Flight, c: Contract): number =>
  Math.max(10, Math.round(100 + 20 * c.difficulty + s.fuel + 35 * (1 - clamp(s.impact / safeFall(c), 0, 1)) - 15 * s.bounces));

/** One star for the delivery, one for a clean soft touchdown, one for fuel left in the tank. */
export function landingStars(s: Flight, c: Contract): number {
  if (s.result !== "landed") return 0;
  return 1 + (s.bounces === 0 && s.impact <= safeFall(c) * 0.75 ? 1 : 0) + (s.fuel >= c.par ? 1 : 0);
}
