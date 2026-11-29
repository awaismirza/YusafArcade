import { clamp } from "../kit/math";

export type Contract = { name: string; cargo: string; startX: number; padX: number; padWidth: number; gravity: number; fuel: number; ridge: number };
export const CONTRACTS: Contract[] = [
  { name: "Beacon Bay", cargo: "Radio batteries", startX: -2, padX: 1, padWidth: 5.6, gravity: 1.05, fuel: 100, ridge: 1 },
  { name: "Lark Observatory", cargo: "Telescope lens", startX: 4, padX: -5, padWidth: 4.8, gravity: 1.15, fuel: 94, ridge: 2 },
  { name: "Orchid Crater", cargo: "Greenhouse seeds", startX: -6, padX: 5, padWidth: 4.3, gravity: 1.3, fuel: 92, ridge: 3 },
  { name: "Polar Relay", cargo: "Antenna array", startX: 7, padX: -4, padWidth: 3.8, gravity: 1.45, fuel: 88, ridge: 4 },
  { name: "Far Side Station", cargo: "Oxygen tanks", startX: -7, padX: 6, padWidth: 3.4, gravity: 1.55, fuel: 87, ridge: 5 },
];
export const SAFE_FALL = 1.8, SAFE_DRIFT = 1.3;
const FOOTPRINT_RADIUS = 0.71 + 0.16; // leg spread plus the outer edge of each shoe
export type Flight = { x: number; y: number; vx: number; vy: number; fuel: number; result: "flying" | "landed" | "hard" | "rough" | "lost" };
export const spawn = (c: Contract): Flight => ({ x: c.startX, y: 9.4, vx: 0, vy: -0.32, fuel: c.fuel, result: "flying" });

export function terrain(c: Contract, x: number): number {
  const edge = clamp((Math.abs(x - c.padX) - c.padWidth / 2) / 1.7, 0, 1);
  return edge * (1 + 0.58 * Math.sin(x * 0.75 + c.ridge) + 0.32 * Math.cos(x * 1.4 - c.ridge));
}

export function fly(s: Flight, c: Contract, side: number, lift: boolean, dt: number): void {
  if (s.result !== "flying") return;
  const burn = (lift ? 5.5 : 0) + Math.abs(side) * 2.1;
  const power = burn > 0 && dt > 0 ? Math.min(1, s.fuel / (burn * dt)) : 0;
  s.fuel = Math.max(0, s.fuel - power * burn * dt);
  s.vx += (side * power * 3.5 - 0.56 * s.vx) * dt;
  s.vy += ((lift ? power * 4.1 : 0) - c.gravity) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (Math.abs(s.x) > 13.7 || s.y > 14) {
    s.result = "lost";
    return;
  }
  const ground = terrain(c, s.x);
  if (s.y > ground) return;
  s.y = ground;
  if (Math.abs(s.x - c.padX) + FOOTPRINT_RADIUS > c.padWidth / 2) s.result = "rough";
  else s.result = -s.vy <= SAFE_FALL && Math.abs(s.vx) <= SAFE_DRIFT ? "landed" : "hard";
}

export const landingPoints = (s: Flight): number => Math.round(100 + s.fuel + 35 * (1 - clamp(-s.vy / SAFE_FALL, 0, 1)));
