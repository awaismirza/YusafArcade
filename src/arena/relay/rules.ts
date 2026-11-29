import { clamp } from "../kit/math";

export const COURSES = [
  { name: "Cloud Orchard", count: 8, interval: 26, speed: 10, width: 4, radius: 3, wind: 0 },
  { name: "Copper Spires", count: 11, interval: 24, speed: 11, width: 5.6, radius: 2.65, wind: 0.9 },
  { name: "Aurora Pass", count: 14, interval: 24, speed: 12, width: 6.8, radius: 2.35, wind: 1.5 },
] as const;

export type FlightCourse = (typeof COURSES)[number];

export function gatesFor(c: FlightCourse) {
  return Array.from({ length: c.count }, (_, i) => ({
    x: i === 0 ? 0 : c.width * Math.sin(i * 1.19),
    y: i === 0 ? 4 : 4.4 + 2.2 * Math.sin(i * 1.61),
    distance: 24 + i * c.interval,
  }));
}

export function newFlight(c: FlightCourse) {
  return { course: c, gates: gatesFor(c), x: 0, y: 4, vx: 0, vy: 0, distance: 0, next: 0, chain: 0, longest: 0, hits: 0, score: 0 };
}
export type Flight = ReturnType<typeof newFlight>;

export function stepFlight(f: Flight, horizontal: number, climb: number, dt: number) {
  if (f.next >= f.gates.length) return;
  const response = 1 - Math.exp(-7 * dt);
  const wind = Math.sin(f.distance * 0.055) * f.course.wind;
  f.vx += (clamp(horizontal, -1, 1) * 10 + wind - f.vx) * response;
  f.vy += (clamp(climb, -1, 1) * 7 - f.vy) * response;
  f.x = clamp(f.x + f.vx * dt, -10, 10);
  f.y = clamp(f.y + f.vy * dt, 0.5, 9);
  f.distance += dt * f.course.speed;
  const gate = f.gates[f.next];
  if (f.distance < gate.distance) return;
  f.next++;
  const offset = Math.hypot(f.x - gate.x, f.y - gate.y);
  if (offset > f.course.radius) {
    f.chain = 0;
    return "miss";
  }
  f.hits++;
  f.chain++;
  f.longest = Math.max(f.longest, f.chain);
  const perfect = offset <= f.course.radius * 0.42;
  f.score += (perfect ? 150 : 100) + 20 * Math.min(5, f.chain - 1);
  return perfect ? "perfect" : "clear";
}

export function flightMedal(f: Flight) {
  return f.hits === f.course.count
    ? "Gold"
    : f.hits >= Math.ceil(f.course.count * 0.7)
      ? "Silver"
      : f.hits >= Math.ceil(f.course.count * 0.4)
        ? "Bronze"
        : "Flight complete";
}
