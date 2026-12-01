/** Tidal Drift rules and boat physics. Pure: no three.js, no DOM, no randomness. */
import { angleDiff, clamp } from "../kit/math";

export type WaterPoint = { x: number; z: number };
export type Circle = WaterPoint & { r: number };
/** A raft with a fuse sinks at that many seconds unless it is already in tow. */
export type Raft = WaterPoint & { fuse?: number };
export type Contract = {
  id: string;
  name: string;
  /** One line for the stage picker. */
  hazard: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  seconds: number;
  /** Tide strength, the compass angle it starts at, and how fast it swings round (radians per second). */
  current: number;
  tideDir: number;
  tideTurn: number;
  swell: number;
  port: WaterPoint;
  /** reefs[0] carries the lighthouse. */
  reefs: Circle[];
  whirlpools: Circle[];
  rafts: Raft[];
  /** Fog: how far the crew can see. */
  sight?: number;
  /** Night: only the searchlight, the harbour lamps and SOS flares show. */
  night?: boolean;
};

export const BOUNDS = { x: 13.4, z: 7.1 };
export const HULL = 0.42;
export const ROPE = 1.9;
const HOME_REEFS: Circle[] = [
  { x: -10.9, z: 0.8, r: 1.45 },
  { x: -3.1, z: -4, r: 1.55 },
  { x: 3.6, z: 2.2, r: 1.35 },
  { x: 11.6, z: -2.2, r: 1.45 },
];
const HOME = { x: -10, z: 4 };

export const CONTRACTS: Contract[] = [
  {
    id: "shelter",
    name: "Shelter Bay",
    hazard: "Gentle tide",
    difficulty: 1,
    seconds: 60,
    current: 0.32,
    tideDir: 0,
    tideTurn: 0,
    swell: 0.6,
    port: HOME,
    reefs: HOME_REEFS,
    whirlpools: [],
    rafts: [
      { x: -4, z: 2.6 },
      { x: 7, z: -3.3 },
    ],
  },
  {
    id: "beacon",
    name: "Beacon Sound",
    hazard: "Turning tide",
    difficulty: 2,
    seconds: 70,
    current: 0.9,
    tideDir: 0.6,
    tideTurn: 0.05,
    swell: 1,
    port: HOME,
    reefs: [...HOME_REEFS, { x: 5.6, z: -5.3, r: 1 }],
    whirlpools: [],
    rafts: [
      { x: 0, z: -6.3 },
      { x: 9, z: 4.9 },
      { x: -8, z: -4.7 },
    ],
  },
  {
    id: "maelstrom",
    name: "Maelstrom Gap",
    hazard: "Whirlpools",
    difficulty: 3,
    seconds: 75,
    current: 0.7,
    tideDir: 2.4,
    tideTurn: 0.04,
    swell: 1.1,
    port: { x: 10, z: -4 },
    reefs: [
      { x: 11.2, z: -0.7, r: 1.4 },
      { x: 1.6, z: 4.1, r: 1.45 },
      { x: -5.4, z: -3.4, r: 1.4 },
      { x: -11.4, z: 2.2, r: 1.25 },
    ],
    whirlpools: [
      { x: 3.6, z: -2.6, r: 2.3 },
      { x: -4.6, z: 2.4, r: 2.1 },
    ],
    rafts: [
      { x: -1, z: -5.9 },
      { x: -10.6, z: -5.2 },
      { x: -9.4, z: 5.8 },
    ],
  },
  {
    id: "fogbank",
    name: "Fogbank Shoals",
    hazard: "Fog · hidden rocks",
    difficulty: 3,
    seconds: 80,
    current: 0.6,
    tideDir: -1.2,
    tideTurn: 0.03,
    swell: 0.8,
    sight: 4.6,
    port: HOME,
    reefs: [
      HOME_REEFS[0],
      { x: -5, z: -2.6, r: 1.2 },
      { x: -1.2, z: 3.4, r: 1.1 },
      { x: 3.4, z: -4.3, r: 1.3 },
      { x: 6.4, z: 1.4, r: 1.2 },
      { x: 10.4, z: 5.3, r: 1.1 },
      { x: 10.2, z: -3.4, r: 1.1 },
    ],
    whirlpools: [],
    rafts: [
      { x: 1.2, z: -0.8 },
      { x: 8.6, z: -5.4 },
      { x: 12, z: 1.2 },
    ],
  },
  {
    id: "sinking",
    name: "Sinking Fast",
    hazard: "Rafts sink on a timer",
    difficulty: 4,
    seconds: 75,
    current: 0.8,
    tideDir: 3.4,
    tideTurn: -0.05,
    swell: 1.2,
    port: { x: 0.4, z: 5.6 },
    reefs: [
      { x: -3.3, z: 5.4, r: 1.2 },
      { x: -6.2, z: -0.8, r: 1.5 },
      { x: 5.2, z: 0.6, r: 1.4 },
      { x: 0.2, z: -3.4, r: 1.2 },
      { x: 11, z: -3.8, r: 1.3 },
    ],
    whirlpools: [{ x: -10.2, z: 2.6, r: 1.7 }],
    rafts: [
      { x: -10.4, z: -4.4, fuse: 18 },
      { x: 9.6, z: 4.6, fuse: 32 },
      { x: 3.4, z: -5.4, fuse: 46 },
      { x: 12.2, z: -0.6, fuse: 60 },
    ],
  },
  {
    id: "spring",
    name: "Spring Tide",
    hazard: "Racing, reversing tide",
    difficulty: 4,
    seconds: 80,
    current: 1.6,
    tideDir: 0,
    tideTurn: 0.09,
    swell: 1.7,
    port: HOME,
    reefs: HOME_REEFS,
    whirlpools: [{ x: -0.6, z: 0.4, r: 1.8 }],
    rafts: [
      { x: -7.5, z: -5 },
      { x: 6.5, z: 4.9 },
      { x: 9.6, z: -5.4 },
      { x: 1.3, z: -5.2 },
    ],
  },
  {
    id: "midnight",
    name: "Midnight Run",
    hazard: "Night · sinking rafts",
    difficulty: 5,
    seconds: 85,
    current: 1.15,
    tideDir: 1.2,
    tideTurn: 0.06,
    swell: 1.4,
    night: true,
    port: { x: 10, z: 4.6 },
    reefs: [
      { x: 11.3, z: 1.3, r: 1.35 },
      { x: 4, z: -2.2, r: 1.4 },
      { x: -2, z: 3.7, r: 1.3 },
      { x: -7.2, z: -3, r: 1.5 },
      { x: -11.6, z: 2.4, r: 1.2 },
      { x: 0.6, z: -6.3, r: 1 },
    ],
    whirlpools: [
      { x: -2.6, z: -1, r: 1.9 },
      { x: 5.4, z: 3.4, r: 1.6 },
    ],
    rafts: [
      { x: 1.6, z: 0.8, fuse: 24 },
      { x: -5.2, z: 6.2 },
      { x: -11.4, z: -5.6, fuse: 62 },
      { x: 8.4, z: -5.3 },
    ],
  },
];

export function launchRescue(c: Contract) {
  return {
    contract: c,
    x: c.port.x,
    z: c.port.z,
    vx: 0,
    vz: 0,
    heading: Math.atan2(-c.port.x, -c.port.z),
    /** Turn rate in radians per second: the art leans the hull into it. */
    spin: 0,
    elapsed: 0,
    left: c.seconds,
    cargo: -1,
    /** The raft on the rope: it has its own momentum and swings behind the tug. */
    tow: { x: 0, z: 0, vx: 0, vz: 0 },
    saved: [] as number[],
    lost: [] as number[],
    strikes: 0,
    safeFor: 0,
    ended: false,
  };
}
export type Rescue = ReturnType<typeof launchRescue>;
export type TugEvent = "timeout" | "bump" | "snag" | "whirl" | "pickup" | "delivered" | "lost";

/** Compass angle of the tide. It swings round over time on the harder contracts. */
export const tideAngle = (c: Contract, t: number): number => c.tideDir + c.tideTurn * t;

/** Height of the sea surface: the boat and rafts bob on it, and slide gently down its slopes. */
export function swell(c: Contract, x: number, z: number, t: number): number {
  return c.swell * (0.05 * Math.sin(t * 1.7 + x * 0.6) + 0.035 * Math.sin(t * 2.3 + z * 0.8));
}

/** How the water itself is moving at a point: tide, wave push and the pull of any whirlpool. */
export function waterFlow(c: Contract, x: number, z: number, t: number): WaterPoint {
  const a = tideAngle(c, t) + 0.35 * Math.sin(z * 0.21 + t * 0.11);
  const strength = c.current * (0.8 + 0.2 * Math.sin(x * 0.17 - t * 0.23));
  let fx = Math.cos(a) * strength - c.swell * 0.18 * Math.cos(t * 1.7 + x * 0.6);
  let fz = Math.sin(a) * strength - c.swell * 0.17 * Math.cos(t * 2.3 + z * 0.8);
  for (const w of c.whirlpools) {
    const dx = x - w.x,
      dz = z - w.z,
      d = Math.hypot(dx, dz);
    if (d >= w.r || d < 1e-6) continue;
    const f = 1 - d / w.r;
    fx += ((-dz / d) * 3.4 - (dx / d) * 2.3) * f;
    fz += ((dx / d) * 3.4 - (dz / d) * 2.3) * f;
  }
  return { x: fx, z: fz };
}
export const tidalFlow = (s: Rescue): WaterPoint => waterFlow(s.contract, s.x, s.z, s.elapsed);

export function rescueScore(s: Rescue): number {
  const bonus = s.saved.length === s.contract.rafts.length ? Math.ceil(s.left) * 5 : 0;
  return Math.max(0, s.saved.length * 300 + bonus - s.strikes * 20);
}
export function rescueMedal(s: Rescue): "Gold" | "Silver" | "Bronze" | "Time up" {
  if (s.saved.length < s.contract.rafts.length) return s.saved.length ? "Bronze" : "Time up";
  return s.left >= s.contract.seconds * 0.25 && s.strikes < 3 ? "Gold" : "Silver";
}
export const rescueStars = (s: Rescue): number => ({ Gold: 3, Silver: 2, Bronze: 1, "Time up": 0 })[rescueMedal(s)];

/** Seconds until raft i sinks, or Infinity when it has no fuse. */
export const fuseLeft = (s: Rescue, i: number): number => (s.contract.rafts[i].fuse ?? Infinity) - s.elapsed;

const THRUST = 9.9,
  DRAG_AHEAD = 1.7,
  DRAG_ABEAM = 3.6,
  TURN = 3.4,
  TOW_MASS = 0.45;

/** Advances the tug by dt seconds with the stick at (x, z). Returns what just happened, if anything. */
export function steerTug(s: Rescue, x: number, z: number, dt: number): TugEvent | undefined {
  if (s.ended) return;
  const c = s.contract;
  s.elapsed += dt;
  s.left = Math.max(0, s.left - dt);
  s.safeFor = Math.max(0, s.safeFor - dt);
  if (!s.left) {
    s.ended = true;
    return "timeout";
  }
  let event: TugEvent | undefined;

  // The engine pushes along the bow, so the tug has to come round before it gets going.
  const input = Math.hypot(x, z);
  let thrust = 0;
  s.spin = 0;
  if (input > 0.12) {
    const off = angleDiff(s.heading, Math.atan2(x, z));
    s.spin = clamp(off * 6, -TURN, TURN);
    s.heading += s.spin * dt;
    thrust = THRUST * Math.min(1, input) * (0.3 + 0.7 * Math.max(0, Math.cos(off)));
  }
  // Drag works against the water, not the sea bed: with the engine off the tug drifts with the tide.
  const flow = waterFlow(c, s.x, s.z, s.elapsed);
  const fx = Math.sin(s.heading),
    fz = Math.cos(s.heading);
  const rx = s.vx - flow.x,
    rz = s.vz - flow.z;
  const cruise = thrust / DRAG_AHEAD;
  const ahead = cruise + (rx * fx + rz * fz - cruise) * Math.exp(-DRAG_AHEAD * dt);
  const abeam = (rx * fz - rz * fx) * Math.exp(-DRAG_ABEAM * dt);
  s.vx = flow.x + fx * ahead + fz * abeam;
  s.vz = flow.z + fz * ahead - fx * abeam;
  s.x = clamp(s.x + s.vx * dt, -BOUNDS.x, BOUNDS.x);
  s.z = clamp(s.z + s.vz * dt, -BOUNDS.z, BOUNDS.z);

  const strike = (kind: TugEvent): void => {
    if (s.safeFor > 0) return;
    s.strikes++;
    s.safeFor = 2.5;
    event = kind;
  };
  for (const reef of c.reefs) {
    const dx = s.x - reef.x,
      dz = s.z - reef.z,
      dist = Math.hypot(dx, dz);
    if (dist >= reef.r + HULL) continue;
    const nx = dist ? dx / dist : 1,
      nz = dist ? dz / dist : 0;
    s.x = reef.x + nx * (reef.r + HULL + 0.01);
    s.z = reef.z + nz * (reef.r + HULL + 0.01);
    // Bounce off, keeping some of the slide along the rock.
    const into = s.vx * nx + s.vz * nz;
    s.vx -= nx * (into - 1.4);
    s.vz -= nz * (into - 1.4);
    s.vx *= 0.6;
    s.vz *= 0.6;
    strike("bump");
  }
  for (const w of c.whirlpools) {
    const dx = s.x - w.x,
      dz = s.z - w.z,
      dist = Math.hypot(dx, dz);
    if (dist >= 0.5) continue;
    // Sucked into the eye: the tug is spun round and thrown clear.
    s.x = w.x + Math.sin(s.heading) * w.r * 0.9;
    s.z = w.z + Math.cos(s.heading) * w.r * 0.9;
    s.vx = Math.sin(s.heading) * 3;
    s.vz = Math.cos(s.heading) * 3;
    s.heading += Math.PI * 0.75;
    strike("whirl");
  }

  if (s.cargo >= 0) {
    const tow = s.tow;
    const tf = waterFlow(c, tow.x, tow.z, s.elapsed);
    const ease = 1 - Math.exp(-1.4 * dt);
    tow.vx += (tf.x - tow.vx) * ease;
    tow.vz += (tf.z - tow.vz) * ease;
    tow.x += tow.vx * dt;
    tow.z += tow.vz * dt;
    for (const reef of c.reefs) {
      const rx2 = tow.x - reef.x,
        rz2 = tow.z - reef.z,
        d = Math.hypot(rx2, rz2);
      if (d >= reef.r + 0.4 || d === 0) continue;
      tow.x = reef.x + (rx2 / d) * (reef.r + 0.41);
      tow.z = reef.z + (rz2 / d) * (reef.r + 0.41);
      tow.vx = (rx2 / d) * 0.8;
      tow.vz = (rz2 / d) * 0.8;
      strike("snag");
    }
    const dx = s.x - tow.x,
      dz = s.z - tow.z,
      dist = Math.hypot(dx, dz);
    if (dist > ROPE) {
      // The rope snaps taut: the raft is yanked along and the tug feels its weight.
      const nx = dx / dist,
        nz = dz / dist;
      tow.x = s.x - nx * ROPE;
      tow.z = s.z - nz * ROPE;
      const apart = (s.vx - tow.vx) * nx + (s.vz - tow.vz) * nz;
      if (apart > 0) {
        s.vx -= (nx * apart * TOW_MASS) / (1 + TOW_MASS);
        s.vz -= (nz * apart * TOW_MASS) / (1 + TOW_MASS);
        tow.vx += (nx * apart) / (1 + TOW_MASS);
        tow.vz += (nz * apart) / (1 + TOW_MASS);
      }
    }
    if (Math.hypot(s.x - c.port.x, s.z - c.port.z) < 1.6 || Math.hypot(tow.x - c.port.x, tow.z - c.port.z) < 1.3) {
      s.saved.push(s.cargo);
      s.cargo = -1;
      event = "delivered";
    }
  } else {
    const found = c.rafts.findIndex((p, i) => !s.saved.includes(i) && !s.lost.includes(i) && Math.hypot(s.x - p.x, s.z - p.z) < 1.3);
    if (found >= 0) {
      s.cargo = found;
      Object.assign(s.tow, { x: c.rafts[found].x, z: c.rafts[found].z, vx: 0, vz: 0 });
      event = "pickup";
    }
  }
  for (let i = 0; i < c.rafts.length; i++) {
    if (i === s.cargo || s.saved.includes(i) || s.lost.includes(i) || fuseLeft(s, i) > 0) continue;
    s.lost.push(i);
    event ??= "lost";
  }
  if (s.cargo < 0 && s.saved.length + s.lost.length === c.rafts.length) s.ended = true;
  return event;
}
