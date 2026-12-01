/** Orbit Slingshot campaign: 24 hand-made levels in six worlds. Pure data, no three.js, no DOM. */
import type { Belt, Body, Gate, Goal, Level, Point } from "./physics";

export type World = { name: string; blurb: string; color: string; levels: Level[] };

const planet = (x: number, y: number, r: number, mu: number, color: number, extra: Partial<Body> = {}): Body => ({ kind: "planet", x, y, r, mu, color, ...extra });
const star = (x: number, y: number, r: number, mu: number, color = 0xffc46b): Body => ({ kind: "star", x, y, r, mu, color });
const hole = (x: number, y: number, r: number, mu: number): Body => ({ kind: "hole", x, y, r, mu, color: 0x000000 });
const white = (x: number, y: number, r: number, mu: number): Body => ({ kind: "white", x, y, r, mu: -Math.abs(mu), color: 0xe0f2ff });
const moon = (around: number | Point, r: number, period: number, phase: number, size: number, mu: number, color = 0xcbd5e1): Body => ({
  kind: "moon", r: size, mu, color,
  rail: typeof around === "number" ? { around, r, period, phase } : { cx: around.x, cy: around.y, r, period, phase },
});
const reach = (x: number, y: number, r: number): Goal => ({ type: "reach", x, y, r });
const orbit = (body: number, rIn: number, rOut: number, hold: number): Goal => ({ type: "orbit", body, rIn, rOut, hold });
const belt = (cx: number, cy: number, r: number, width: number, count: number, gaps: [number, number][], spin = 0, seed = 7, size = 0.45): Belt => ({ cx, cy, r, width, count, gaps, spin, seed, size });
const gates = (...g: [number, number, number][]): Gate[] => g.map(([x, y, r]) => ({ x, y, r }));
const pts = (...p: [number, number][]): Point[] => p.map(([x, y]) => ({ x, y }));

type Draft = Partial<Level> & Pick<Level, "name" | "tip" | "probe" | "bodies" | "goal" | "stars" | "tol">;
const L = (d: Draft): Level => ({
  field: { w: 36, h: 20 }, vmax: 12, launches: 0, burns: 0, dv: 2.5, preview: 2, maxT: 14, belts: [], gates: [],
  par: { launches: 1, fuel: 0 }, ...d,
});

export const WORLDS: World[] = [
  {
    name: "First Flight",
    blurb: "One planet bends your path",
    color: "#2563eb",
    levels: [
      L({
        name: "First Hop", tip: "Drag back from the probe, let go, then press Launch. Reach the green station!",
        probe: { x: -13, y: 0 }, bodies: [planet(0, -6, 2, 25, 0x3b82f6)], goal: reach(13, 0, 2.6), stars: pts([0, 0.6]),
        preview: 3, par: { launches: 3, fuel: 0 }, tol: { deg: 3, pow: 0.08, t: 0 },
      }),
      L({
        name: "Around the Rock", tip: "The planet is in the way. Its gravity pulls you in, so aim to curve around it.",
        probe: { x: -14, y: -2 }, bodies: [planet(0, -1, 2.4, 40, 0xf97316)], goal: reach(14, -2, 2.8), stars: pts([0, 3.8]),
        preview: 2.6, par: { launches: 3, fuel: 0 }, tol: { deg: 1.75, pow: 0.045, t: 0 },
      }),
      L({
        name: "Double Bend", tip: "Two planets pull on you at once. Weave between them.",
        probe: { x: -15, y: -6 }, bodies: [planet(-5, 2, 2.2, 40, 0x22c55e), planet(5, -3, 2.2, 40, 0xa855f7)],
        goal: reach(15, 5, 2.6), stars: pts([0, -0.5], [9, 3]), preview: 2.2, par: { launches: 2, fuel: 0 }, tol: { deg: 1.6, pow: 0.05, t: 0 },
      }),
      L({
        name: "Hairpin", tip: "Swing right round the planet to come back the other way. Slow probes bend more.",
        probe: { x: -8, y: 5 }, vmax: 9, bodies: [planet(-8, 0, 2.4, 15, 0x64748b), planet(5, 0, 2.4, 150, 0xeab308)], goal: reach(-8, -5, 2.4), stars: pts([10.5, 0]),
        preview: 1.8, par: { launches: 2, fuel: 0 }, tol: { deg: 1.0, pow: 0.035, t: 0 },
      }),
    ],
  },
  {
    name: "Moon Dance",
    blurb: "Moving moons and slingshots",
    color: "#7c3aed",
    levels: [
      L({
        name: "Moonrise", tip: "Moons move! Watch the dotted path change as the moon swings round.",
        probe: { x: -15, y: -6 }, bodies: [planet(0, 0, 2.2, 70, 0x0ea5e9), moon(0, 6, 10, 200, 0.9, 12)],
        goal: reach(15, 6, 2.2), stars: pts([0, 4]), preview: 1.8, par: { launches: 2, fuel: 0 }, tol: { deg: 1.1, pow: 0.035, t: 0 },
      }),
      L({
        name: "Gravity Assist", tip: "Fly just behind a moving moon to steal some of its speed.",
        probe: { x: -15, y: -7 }, vmax: 10, bodies: [planet(-2, 0, 2.4, 80, 0x14b8a6), moon(0, 7, 9, 150, 1, 25, 0xfde68a)],
        goal: reach(15, 7, 2), stars: pts([6, -5]), preview: 1.6, par: { launches: 2, fuel: 0 }, tol: { deg: 0.95, pow: 0.028, t: 0 },
      }),
      L({
        name: "Two Moons", tip: "Two moons, two speeds. Time your shot between them.",
        probe: { x: -15, y: 0 }, bodies: [planet(0, 0, 2.2, 70, 0x6366f1), moon(0, 5, 7, 90, 0.8, 10), moon(0, 8.5, -12, 270, 1, 18, 0xfca5a5)],
        goal: reach(15, 0, 2), stars: pts([7, 2.6]), preview: 1.5, par: { launches: 2, fuel: 0 }, tol: { deg: 0.8, pow: 0.028, t: 0 },
      }),
      L({
        name: "Ring Road", tip: "Fly through the numbered rings in order before you reach the station.",
        probe: { x: -15, y: -7 }, vmax: 7, bodies: [planet(0, -2, 2.4, 150, 0xec4899), moon(0, 4.2, 9, 0, 0.7, 6)],
        gates: gates([-7, 4, 2], [6, 4, 2]), goal: reach(14.5, -7, 3), stars: pts([0, 6.2]), preview: 1.4,
        par: { launches: 2, fuel: 0 }, tol: { deg: 0.55, pow: 0.017, t: 0 },
      }),
    ],
  },
  {
    name: "Twin Suns",
    blurb: "Binary stars and asteroid belts",
    color: "#ea580c",
    levels: [
      L({
        name: "Binary Waltz", tip: "Two suns spin round each other. Their pull changes every moment.",
        probe: { x: -15, y: -5 }, bodies: [moonStar({ x: 0, y: 0 }, 2.6, 7, 0, 1.2, 55), moonStar({ x: 0, y: 0 }, 2.6, 7, 180, 1.2, 55, 0xff8a65)],
        goal: reach(15, 5, 2), stars: pts([0, 6]), preview: 1.4, par: { launches: 2, fuel: 0 }, tol: { deg: 1.0, pow: 0.035, t: 0 },
      }),
      L({
        name: "Rock Ring", tip: "Thread the gap in the asteroid belt. Rocks are deadly!",
        probe: { x: -15, y: 0 }, bodies: [planet(0, -0.5, 2, 30, 0x84cc16)], belts: [belt(0, -0.5, 6.5, 1.2, 70, [[138, 180], [0, 40]], 0, 7, 0.4)],
        goal: reach(15, -3, 2.4), stars: pts([0, 2.6]), preview: 1.4, par: { launches: 2, fuel: 0 }, tol: { deg: 0.5, pow: 0.017, t: 0 },
      }),
      L({
        name: "Turning Belt", tip: "This belt turns. Launch so the gap is there when you arrive.",
        probe: { x: -15, y: -6 }, bodies: [planet(2, 0, 2.2, 70, 0x06b6d4)], belts: [belt(2, 0, 7.5, 1.6, 80, [[150, 172]], 14, 11)],
        goal: reach(0, 3.6, 1.6), stars: pts([-9.5, -2.6]), preview: 1.3, par: { launches: 2, fuel: 0 }, tol: { deg: 0.9, pow: 0.03, t: 0 },
      }),
      L({
        name: "Sun Gate", tip: "Pass the rings, dodge the rocks, ride the twin suns.",
        probe: { x: -15, y: 0 }, bodies: [moonStar({ x: 2, y: 0 }, 1.8, 6, 90, 0.9, 30), moonStar({ x: 2, y: 0 }, 1.8, 6, 270, 0.9, 30, 0xff8a65)],
        belts: [belt(2, 0, 7.5, 1.2, 70, [[158, 202], [338, 360], [0, 22]], 0, 5, 0.4)], gates: gates([2, 4.4, 1.5]),
        goal: reach(15, -2, 2), stars: pts([-3, 3]), preview: 1.2, par: { launches: 1, fuel: 0 }, tol: { deg: 0.55, pow: 0.017, t: 0 },
      }),
    ],
  },
  {
    name: "Deep Gravity",
    blurb: "Black holes and white repulsors",
    color: "#0f172a",
    levels: [
      L({
        name: "Event Horizon", tip: "A black hole! Its pull is huge. Skim past the edge to whip around it.",
        probe: { x: -15, y: 5 }, bodies: [hole(0, 0, 0.7, 160), planet(-9, -1.5, 2.4, 20, 0x64748b)], goal: reach(-4, -8, 1.8), stars: pts([1.9, -0.5]),
        preview: 1.2, par: { launches: 2, fuel: 0 }, tol: { deg: 0.8, pow: 0.025, t: 0 },
      }),
      L({
        name: "Bounce House", tip: "White repulsors push you away. Use them like bumpers.",
        probe: { x: -15, y: -6 }, bodies: [white(-3, -3, 1.1, 30), white(6, 3, 1.1, 30)], goal: reach(12, -6, 2), stars: pts([-1.6, -4.9]),
        preview: 1.2, launches: 5, par: { launches: 2, fuel: 0 }, tol: { deg: 0.8, pow: 0.025, t: 0 },
      }),
      L({
        name: "Push and Pull", tip: "A black hole pulls, a repulsor pushes. Thread the needle between them.",
        probe: { x: -15, y: 0 }, bodies: [hole(-1, 4, 0.6, 130), white(3, -4, 1.1, 90)], goal: reach(15, 2, 1.9), stars: pts([0.3, 6.9]),
        preview: 1.1, launches: 5, par: { launches: 1, fuel: 0 }, tol: { deg: 0.7, pow: 0.022, t: 0 },
      }),
      L({
        name: "Photon Sphere", tip: "Loop all the way around the black hole and out the far side.",
        probe: { x: -15, y: -7 }, vmax: 5, maxT: 22, bodies: [hole(2, 0, 0.6, 200)], gates: gates([3.3, -0.4, 1.2]),
        goal: reach(-12, 2.6, 2), stars: pts([-4.5, 3.1]), preview: 1, launches: 4, par: { launches: 1, fuel: 0 }, tol: { deg: 0.6, pow: 0.02, t: 0 },
      }),
    ],
  },
  {
    name: "Orbit School",
    blurb: "Thrusters, capture and aerobraking",
    color: "#059669",
    levels: [
      L({
        name: "First Burn", tip: "You have a thruster! Tap Boost during the flight to speed up along your path.",
        probe: { x: -10.5, y: 0 }, vmax: 8, burns: 1, dv: 3, bodies: [planet(-14, 0, 2.5, 120, 0x38bdf8)], goal: reach(13, 2, 2.6), stars: pts([1, 1.2]), hint: { angle: 4, power: 0.9, burns: [{ t: 0.5, dir: 1 }] },
        preview: 1.2, par: { launches: 2, fuel: 1 }, tol: { deg: 0.8, pow: 0.03, t: 0.15 },
      }),
      L({
        name: "Parking Orbit", tip: "Get into orbit: stay inside the green ring for 6 seconds. Tap Brake near the planet to slow down.",
        probe: { x: -15, y: -6 }, vmax: 8, burns: 2, dv: 3, bodies: [planet(4, 0, 2.2, 90, 0x60a5fa)], goal: orbit(0, 2.9, 7.5, 6), stars: pts([4, 5]), hint: { angle: 38, power: 0.59, burns: [{ t: 3.95, dir: -1 }] },
        preview: 1.1, maxT: 30, par: { launches: 2, fuel: 1 }, tol: { deg: 0.7, pow: 0.025, t: 0.15 },
      }),
      L({
        name: "Aerobrake", tip: "No brakes this time. Dip into the hazy atmosphere to slow down, then stay in the ring.",
        probe: { x: -15, y: 5 }, vmax: 12, bodies: [planet(4, 0, 2, 120, 0xfb923c, { atmo: 4.2, drag: 2 })], goal: orbit(0, 2.4, 6, 7), stars: pts([-2, 3]),
        preview: 1, maxT: 30, par: { launches: 2, fuel: 0 }, tol: { deg: 0.7, pow: 0.025, t: 0 },
      }),
      L({
        name: "Fuel Budget", tip: "Two rings, then orbit the moon's planet. You only have 2 burns of fuel.",
        probe: { x: -15, y: -6 }, vmax: 8, burns: 2, dv: 3, launches: 4, bodies: [planet(5, 0, 2.2, 90, 0xa78bfa), moon(0, 8.5, 14, 90, 0.8, 8)],
        gates: gates([-5, -2, 1.5]), goal: orbit(0, 2.9, 7, 5), stars: pts([0, 1.9]), hint: { angle: 29.5, power: 0.69, burns: [{ t: 3.5, dir: -1 }] }, preview: 0.9, maxT: 32,
        par: { launches: 1, fuel: 1 }, tol: { deg: 0.6, pow: 0.02, t: 0.12 },
      }),
    ],
  },
  {
    name: "Grand Tour",
    blurb: "Everything at once",
    color: "#be123c",
    levels: [
      L({
        name: "Moonshot Maze", tip: "Slingshot the moon, slip through the belt, hit every ring.",
        probe: { x: -15, y: -7 }, launches: 4, bodies: [planet(4, 0, 2, 70, 0x2dd4bf), moon(0, 5, 9, 160, 0.8, 14)],
        belts: [belt(4, 0, 8.5, 1.3, 80, [[150, 188], [10, 50]], 0, 3, 0.4)], gates: gates([-8, -3.5, 1.5]),
        goal: reach(15, 6, 2.6), stars: pts([1.5, 3.5]), preview: 0.9, par: { launches: 1, fuel: 0 }, tol: { deg: 0.4, pow: 0.012, t: 0.1 },
      }),
      L({
        name: "Dark Harbour", tip: "Orbit the planet that circles the black hole. Brake at the right moment.",
        probe: { x: -15, y: 6 }, vmax: 9, burns: 2, dv: 3, launches: 4, bodies: [hole(-2, 0, 0.6, 120), moon(0, 7, 30, 0, 1.6, 60, 0x34d399)],
        goal: orbit(1, 2.2, 6, 4), stars: pts([-11.4, -3.5]), hint: { angle: 278, power: 0.46, burns: [{ t: 3.8, dir: -1 }] }, preview: 0.9, maxT: 30, par: { launches: 1, fuel: 1 }, tol: { deg: 0.5, pow: 0.018, t: 0.12 },
      }),
      L({
        name: "Binary Bumper", tip: "Twin suns spin, a repulsor guards the station. Only 3 launches.",
        probe: { x: -15, y: -7 }, launches: 3, bodies: [moonStar({ x: -2, y: 1 }, 2.2, 6, 0, 1, 45), moonStar({ x: -2, y: 1 }, 2.2, 6, 180, 1, 45, 0xff8a65), white(9, -1, 1, 25)],
        gates: gates([-2, -5.5, 1.6]), goal: reach(14, 4, 2.1), stars: pts([3.5, -2.2]), preview: 0.8, par: { launches: 1, fuel: 0 }, tol: { deg: 0.5, pow: 0.016, t: 0 },
      }),
      L({
        name: "Grand Tour", tip: "The final mission: skim the black hole through the ring, dodge the repulsor, slip through the rocks and finish in orbit.",
        probe: { x: -15, y: 6 }, vmax: 12, burns: 2, dv: 3, launches: 3, bodies: [hole(-5, 0, 0.5, 60), planet(8, 1, 2, 80, 0x22d3ee, { atmo: 4.4, drag: 1.2 }), white(2, 7, 0.9, 25)],
        belts: [belt(8, 1, 6.6, 1, 60, [[150, 222]], 0, 9, 0.4)], gates: gates([-3.5, 4.4, 1.6]),
        goal: orbit(1, 2.3, 6.2, 4), stars: pts([-1, 2.4]), hint: { angle: 358.75, power: 0.41, burns: [{ t: 3.1, dir: -1 }] }, preview: 0.8, maxT: 34, par: { launches: 1, fuel: 1 }, tol: { deg: 0.5, pow: 0.015, t: 0.1 },
      }),
    ],
  },
];

function moonStar(c: Point, r: number, period: number, phase: number, size: number, mu: number, color = 0xffc46b): Body {
  return { ...star(0, 0, size, mu, color), rail: { cx: c.x, cy: c.y, r, period, phase } };
}

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);
export const worldOf = (i: number): number => {
  let n = 0;
  for (let w = 0; w < WORLDS.length; w++) {
    n += WORLDS[w].levels.length;
    if (i < n) return w;
  }
  return WORLDS.length - 1;
};
