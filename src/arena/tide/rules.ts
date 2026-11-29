import { clamp } from "../kit/math";

export type WaterPoint = { x: number; z: number };
export const PORT = { x: -10, z: 4 };
export const REEFS = [
  { x: -10.9, z: 0.8, r: 1.45 },
  { x: -3.1, z: -4, r: 1.55 },
  { x: 3.6, z: 2.2, r: 1.35 },
  { x: 11.6, z: -2.2, r: 1.45 },
];
export const CONTRACTS = [
  {
    name: "Shelter Bay",
    seconds: 85,
    current: 0.32,
    rafts: [
      { x: -4, z: 2.6 },
      { x: 7, z: -3.3 },
    ],
  },
  {
    name: "Beacon Sound",
    seconds: 95,
    current: 0.85,
    rafts: [
      { x: 0, z: -6.5 },
      { x: 9, z: 4.9 },
      { x: -8, z: -4.7 },
    ],
  },
  {
    name: "Spring Tide",
    seconds: 105,
    current: 1.35,
    rafts: [
      { x: -7.5, z: -5 },
      { x: 6.5, z: 4.9 },
      { x: 10.2, z: -5.9 },
      { x: 1.3, z: -4.6 },
    ],
  },
];
export type Contract = (typeof CONTRACTS)[number];

export function launchRescue(c: Contract) {
  return {
    contract: c,
    x: PORT.x,
    z: PORT.z,
    vx: 0,
    vz: 0,
    heading: 1.5,
    elapsed: 0,
    left: c.seconds,
    cargo: -1,
    saved: [] as number[],
    strikes: 0,
    safeFor: 0,
    ended: false,
  };
}
export type Rescue = ReturnType<typeof launchRescue>;

export function tidalFlow(s: Rescue) {
  const phase = s.elapsed * 0.16 + s.z * 0.1;
  return { x: Math.cos(phase) * s.contract.current, z: Math.sin(phase * 1.4 + s.x * 0.13) * s.contract.current * 0.7 };
}

export function rescueScore(s: Rescue) {
  const bonus = s.saved.length === s.contract.rafts.length ? Math.ceil(s.left) * 5 : 0;
  return Math.max(0, s.saved.length * 300 + bonus - s.strikes * 20);
}
export function rescueMedal(s: Rescue) {
  if (s.saved.length < s.contract.rafts.length) return s.saved.length ? "Bronze" : "Time up";
  return s.left >= s.contract.seconds * 0.25 && s.strikes < 3 ? "Gold" : "Silver";
}

export function steerTug(s: Rescue, x: number, z: number, dt: number) {
  if (s.ended) return;
  s.elapsed += dt;
  s.left = Math.max(0, s.left - dt);
  s.safeFor = Math.max(0, s.safeFor - dt);
  if (!s.left) {
    s.ended = true;
    return "timeout";
  }
  const flow = tidalFlow(s);
  const mag = Math.max(1, Math.hypot(x, z));
  const speed = s.cargo < 0 ? 5.7 : 4.9;
  const response = 1 - Math.exp(-3.1 * dt);
  s.vx += ((x / mag) * speed + flow.x - s.vx) * response;
  s.vz += ((z / mag) * speed + flow.z - s.vz) * response;
  s.x = clamp(s.x + s.vx * dt, -13.4, 13.4);
  s.z = clamp(s.z + s.vz * dt, -7.1, 7.1);
  if (Math.hypot(x, z) > 0.12) {
    const turn = Math.atan2(x, z) - s.heading;
    s.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-6 * dt));
  }
  for (const reef of REEFS) {
    const dx = s.x - reef.x;
    const dz = s.z - reef.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= reef.r + 0.42) continue;
    const nx = dist ? dx / dist : 1;
    const nz = dist ? dz / dist : 0;
    s.x = reef.x + nx * (reef.r + 0.43);
    s.z = reef.z + nz * (reef.r + 0.43);
    s.vx = nx;
    s.vz = nz;
    if (s.safeFor === 0) {
      s.strikes++;
      s.safeFor = 2.5;
      return "bump";
    }
  }
  if (s.cargo >= 0) {
    if (Math.hypot(s.x - PORT.x, s.z - PORT.z) > 1.6) return;
    s.saved.push(s.cargo);
    s.cargo = -1;
    s.ended = s.saved.length === s.contract.rafts.length;
    return "delivered";
  }
  const passenger = s.contract.rafts.findIndex((p, i) => !s.saved.includes(i) && Math.hypot(s.x - p.x, s.z - p.z) < 1.3);
  if (passenger >= 0) {
    s.cargo = passenger;
    return "pickup";
  }
}
