/** Marble Summit levels: 24 hand-built courses in six worlds. No three.js, no DOM. */
import { rotation, v3, type Block, type Bumper, type Level, type Surf, type V3, type Waypoint, type Zone } from "./physics";

export const WORLDS = [
  { name: "Meadow Steps", sky: ["#7cc4ff", "#e7f6ff"], top: 0x7ccf6b, body: 0x8a6a4f },
  { name: "Sky Bridges", sky: ["#6aa6f8", "#fde7d0"], top: 0xf2c46d, body: 0x7c5a44 },
  { name: "Pinball Peaks", sky: ["#5b6fd8", "#f7d2f0"], top: 0x9aa6ff, body: 0x4f4a7a },
  { name: "Clockwork Cliffs", sky: ["#3f7f8f", "#f3e3c3"], top: 0xd9b26f, body: 0x5d4b3c },
  { name: "Frost & Fans", sky: ["#5f8fd0", "#e9f4ff"], top: 0xa9b4d8, body: 0x4b5878 },
  { name: "Summit Gauntlet", sky: ["#2b2350", "#f59e8b"], top: 0xf0a56b, body: 0x46334f },
];

const T = 0.6;

/** A flat slab whose top is at height y. */
const slab = (x0: number, z0: number, x1: number, z1: number, y = 0, o: Partial<Block> = {}): Block => ({
  c: v3((x0 + x1) / 2, y - T / 2, (z0 + z1) / 2),
  h: v3(Math.abs(x1 - x0) / 2, T / 2, Math.abs(z1 - z0) / 2),
  ...o,
});

/** A plank of width w whose top runs from (x0, y0, z0) to (x1, y1, z1): beams, ramps and diagonals. */
function beam(x0: number, z0: number, y0: number, x1: number, z1: number, y1: number, w: number, o: Partial<Block> = {}): Block {
  const lh = Math.hypot(x1 - x0, z1 - z0);
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const pitch = -Math.atan((y1 - y0) / lh);
  const m = rotation(pitch, yaw, 0);
  const n = v3(m[1], m[4], m[7]);
  return {
    c: v3((x0 + x1) / 2 - (n.x * T) / 2, (y0 + y1) / 2 - (n.y * T) / 2, (z0 + z1) / 2 - (n.z * T) / 2),
    h: v3(w / 2, T / 2, Math.hypot(lh, y1 - y0) / 2),
    pitch,
    yaw,
    ...o,
  };
}
/** Ramp along z between x0 and x1. */
const rampZ = (x0: number, x1: number, z0: number, y0: number, z1: number, y1: number, o: Partial<Block> = {}): Block =>
  beam((x0 + x1) / 2, z0, y0, (x0 + x1) / 2, z1, y1, Math.abs(x1 - x0), o);
/** Ramp along x between z0 and z1. */
const rampX = (z0: number, z1: number, x0: number, y0: number, x1: number, y1: number, o: Partial<Block> = {}): Block =>
  beam(x0, (z0 + z1) / 2, y0, x1, (z0 + z1) / 2, y1, Math.abs(z1 - z0), o);
/** A wall standing on height y. */
const wall = (x0: number, z0: number, x1: number, z1: number, y = 0, ht = 0.6, o: Partial<Block> = {}): Block => ({
  c: v3((x0 + x1) / 2, y + ht / 2, (z0 + z1) / 2),
  h: v3(Math.abs(x1 - x0) / 2, ht / 2, Math.abs(z1 - z0) / 2),
  surf: "wall",
  ...o,
});
/** Low rails just inside both long sides of a slab running along z. */
const railsZ = (x0: number, x1: number, z0: number, z1: number, y = 0): Block[] => [wall(x0, z0, x0 + 0.25, z1, y), wall(x1 - 0.25, z0, x1, z1, y)];
/** A row of crumbling tiles along z (or x when along = "x"). */
function tiles(n: number, x: number, z: number, y: number, size: number, w: number, along: "z" | "x" = "z", dir = -1): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < n; i++) {
    const a = dir * (i * size + size / 2);
    const gap = 0.04;
    out.push(
      along === "z"
        ? slab(x - w / 2, z + a - size / 2 + gap, x + w / 2, z + a + size / 2 - gap, y, { surf: "crumble" })
        : slab(x + a - size / 2 + gap, z - w / 2, x + a + size / 2 - gap, z + w / 2, y, { surf: "crumble" }),
    );
  }
  return out;
}

const gem = (x: number, z: number, y = 0): V3 => v3(x, y + 0.45, z);
const bump = (x: number, z: number, y = 0, r = 0.55): Bumper => ({ x, y, z, r });
const check = (x: number, z: number, y = 0, w = 2): Zone => ({ kind: "check", c: v3(x, y + 0.6, z), h: v3(w / 2, 0.6, 0.5) });
const button = (x: number, z: number, y: number, id: number): Zone => ({ kind: "switch", c: v3(x, y + 0.15, z), h: v3(0.4, 0.15, 0.4), id });
const wind = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, f: V3): Zone => ({
  kind: "wind",
  c: v3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
  h: v3(Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2),
  f,
});
const wp = (x: number, z: number, o: Partial<Waypoint> = {}): Waypoint => ({ x, z, ...o });
const S = (s: Surf): Partial<Block> => ({ surf: s });

type Def = Omit<Level, "bumpers" | "zones" | "gems"> & Partial<Pick<Level, "bumpers" | "zones" | "gems">>;
const def = (d: Def): Level => ({ bumpers: [], zones: [], gems: [], ...d });

export const LEVELS: Level[] = [
  // ------------------------------------------------------------------ World 1: Meadow Steps (rolling, rails, ramps)
  def({
    name: "First Roll",
    world: 0,
    par: 12,
    hint: "Tilt to roll. Reach the glowing ring!",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -21),
    blocks: [slab(-2, 3, 2, -24), ...railsZ(-2, 2, 3, -24), wall(-2, 3, 2, 2.75), wall(-2, -23.75, 2, -24)],
    gems: [gem(0, -8), gem(-1, -15)],
    route: [wp(0, -8), wp(-1, -15), wp(0, -21)],
  }),
  def({
    name: "Up the Hill",
    world: 0,
    par: 14,
    hint: "Roll up the ramp, then turn right.",
    start: v3(0, 0, 0),
    goal: v3(7.5, 1.5, -16.5),
    blocks: [
      slab(-2, 3, 2, -8),
      rampZ(-2, 2, -8, 0, -14, 1.5),
      slab(-2, -14, 9, -19, 1.5),
      ...railsZ(-2, 2, 3, -8),
      wall(-2, 3, 2, 2.75),
      wall(-2.25, -8, -2, -14, 0, 2.1),
      wall(2, -8, 2.25, -14, 0, 2.1),
      wall(-2, -14, -1.75, -19, 1.5),
      wall(2, -14, 9, -14.25, 1.5),
      wall(-2, -18.75, 9, -19, 1.5),
      wall(8.75, -14, 9, -19, 1.5),
    ],
    gems: [gem(0, -4), gem(0, -11, 0.75), gem(4.5, -16.5, 1.5)],
    route: [wp(0, -4), wp(0, -11), wp(0, -16.5), wp(4.5, -16.5), wp(7.5, -16.5)],
  }),
  def({
    name: "Open Edges",
    world: 0,
    par: 18,
    hint: "No walls now. Stay away from the edges!",
    start: v3(0, 0, 0),
    goal: v3(6.5, -1.5, -28.5),
    blocks: [slab(-1.5, 3, 1.5, -8), slab(-1.5, -8, 8, -11), slab(5, -11, 8, -19), rampZ(5, 8, -19, 0, -25, -1.5), slab(5, -25, 8, -30, -1.5)],
    gems: [gem(0, -4), gem(3, -9.5), gem(6.5, -15)],
    route: [wp(0, -4), wp(0, -9.5), wp(3, -9.5), wp(6.5, -9.5), wp(6.5, -15), wp(6.5, -22), wp(6.5, -28.5)],
  }),
  def({
    name: "Summit Steps",
    world: 0,
    par: 20,
    hint: "Climb the ramps to the top.",
    start: v3(0, 0, 0),
    goal: v3(9.5, 3.6, -22),
    blocks: [
      slab(-2, 3, 2, -5),
      rampZ(-2, 2, -5, 0, -10, 1.2),
      slab(-2, -10, 2, -13, 1.2),
      rampX(-10, -13, 2, 1.2, 8, 2.4),
      slab(8, -10, 11, -13, 2.4),
      rampZ(8, 11, -13, 2.4, -19, 3.6),
      slab(7, -19, 12, -25, 3.6),
      wall(-2.25, -5, -2, -10, 0, 1.8),
      wall(2, -5, 2.25, -10, 0, 1.8),
    ],
    gems: [gem(0, -7.5, 0.6), gem(5, -11.5, 1.8), gem(9.5, -16, 3)],
    route: [wp(0, -7.5), wp(0, -11.5), wp(5, -11.5), wp(9.5, -11.5), wp(9.5, -16), wp(9.5, -22)],
  }),

  // ------------------------------------------------------------------ World 2: Sky Bridges (beams, gaps, jump pads)
  def({
    name: "Plank Walk",
    world: 1,
    par: 22,
    hint: "Narrow planks: small tilts!",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -29.5),
    blocks: [slab(-2, 3, 2, -3), slab(-0.8, -3, 0.8, -13), slab(-2, -13, 2, -17), slab(-0.6, -17, 0.6, -27), slab(-2, -27, 2, -31)],
    zones: [check(0, -15)],
    gems: [gem(0, -8), gem(1.4, -14), gem(0, -22)],
    route: [wp(0, -3), wp(0, -8, { s: 3 }), wp(0, -13.5), wp(1.3, -14), wp(0, -16), wp(0, -22, { s: 3 }), wp(0, -29.5)],
  }),
  def({
    name: "Jump Pads",
    world: 1,
    par: 18,
    hint: "Orange pads launch you over the gaps.",
    start: v3(0, 0, 0),
    goal: v3(0, 1, -23),
    blocks: [
      slab(-2, 3, 2, -6),
      slab(-1.2, -6, 1.2, -7, 0, S("jump")),
      slab(-2, -9, 2, -15),
      slab(-1.2, -15, 1.2, -16, 0, S("jump")),
      slab(-2, -18, 2, -25, 1),
    ],
    zones: [check(0, -12)],
    gems: [v3(0, 1.6, -8.2), gem(0, -11), gem(1.5, -21, 1)],
    route: [wp(0, -6.5, { s: 4.5, pass: true }), wp(0, -11, { s: 4.5 }), wp(0, -13), wp(0, -15.5, { s: 4.5, pass: true }), wp(0, -20, { s: 4.5 }), wp(1.5, -21), wp(0, -23)],
  }),
  def({
    name: "Zig-Zag",
    world: 1,
    par: 24,
    hint: "Turn on the corner pads.",
    start: v3(0, 0, 0),
    goal: v3(3, 1.5, -28),
    blocks: [
      slab(-2, 3, 2, -2),
      beam(0, -2, 0, 4, -8, 0, 1.1),
      slab(3, -7, 5, -9),
      beam(4, -8, 0, -1, -14, 0, 1.1),
      slab(-2, -13, 0, -15),
      beam(-1, -14, 0, 3, -20, 0, 1.1),
      slab(2, -19, 4, -21),
      beam(3, -21, 0, 3, -26, 1.5, 1.2),
      slab(1, -26, 5, -30, 1.5),
    ],
    zones: [check(-1, -14)],
    gems: [gem(2, -5), gem(1.5, -11), gem(1, -17)],
    route: [wp(0, -1.5), wp(4, -8), wp(-1, -14), wp(3, -20), wp(3, -26), wp(3, -28)],
  }),
  def({
    name: "Gap Runner",
    world: 1,
    par: 22,
    hint: "Build speed and fly off the ramp!",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -37),
    blocks: [
      slab(-2, 3, 2, -10),
      rampZ(-1.5, 1.5, -10, 0, -13, 0.6),
      slab(-2, -14.5, 2, -22, -0.5),
      slab(-0.6, -22, 0.6, -30, -0.5),
      slab(-1, -30, 1, -31, -0.5, S("jump")),
      slab(-2.5, -33, 2.5, -39, 0),
    ],
    zones: [check(0, -18, -0.5)],
    gems: [v3(0, 1.1, -13.8), gem(0, -26, -0.5), gem(2, -36)],
    route: [wp(0, -14, { s: 9, pass: true }), wp(0, -18), wp(0, -22), wp(0, -26, { s: 3 }), wp(0, -30.5, { s: 4.5, pass: true }), wp(0, -35, { s: 4.5 }), wp(2, -36), wp(0, -37)],
  }),

  // ------------------------------------------------------------------ World 3: Pinball Peaks (bumpers, switches, gates)
  def({
    name: "Bumper Garden",
    world: 2,
    par: 20,
    hint: "Red bumpers bounce you hard.",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -18.8),
    blocks: [slab(-5, 3, 5, -21), ...railsZ(-5, 5, 3, -21), wall(-5, 3, 5, 2.75)],
    bumpers: [bump(-2.5, -6), bump(2.5, -6), bump(0, -10), bump(-3, -13), bump(3, -13), bump(0, -16.5)],
    gems: [gem(0, -7), gem(-1.8, -10), gem(1.7, -16.5)],
    route: [wp(0, -7), wp(-1.8, -10), wp(0, -13), wp(1.7, -16.5), wp(0, -18.8)],
  }),
  def({
    name: "Switch & Gate",
    world: 2,
    par: 22,
    hint: "Roll over the blue switch to open the gate.",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -18),
    blocks: [
      slab(-2, 3, 2, -20),
      slab(2, -4, 9, -7),
      wall(-2, 3, -1.75, -20),
      wall(-2, 3, 2, 2.75),
      { c: v3(0, 0.6, -10.2), h: v3(2, 0.6, 0.2), surf: "gate", gate: 0 },
    ],
    zones: [button(8, -5.5, 0, 0)],
    gems: [gem(5, -5.5), gem(0, -14), gem(1.5, -18)],
    route: [wp(0, -5.5), wp(8, -5.5, { s: 3 }), wp(0, -5.5), wp(0, -14), wp(1.5, -18), wp(0, -18)],
  }),
  def({
    name: "Pinball Alley",
    world: 2,
    par: 26,
    hint: "Weave between the bumpers.",
    start: v3(0, 0, 0),
    goal: v3(0, 1.5, -31),
    blocks: [slab(-2, 3, 2, -12), rampZ(-2, 2, -12, 0, -18, 1.5), slab(-2, -18, 2, -33, 1.5)],
    bumpers: [bump(-1.3, -4, 0, 0.5), bump(1.3, -7.5, 0, 0.5), bump(-1.3, -11, 0, 0.5), bump(1.3, -21, 1.5, 0.5), bump(-1.3, -24.5, 1.5, 0.5), bump(1.3, -28, 1.5, 0.5)],
    zones: [check(0, -19.5, 1.5)],
    gems: [gem(-0.8, -7.5), gem(-0.8, -21, 1.5), gem(0.8, -24.5, 1.5)],
    route: [
      wp(0.8, -4, { s: 2.5 }),
      wp(-0.8, -7.5, { s: 2.5 }),
      wp(0.8, -11, { s: 2.5 }),
      wp(0, -15),
      wp(-0.8, -21, { s: 2.5 }),
      wp(0.8, -24.5, { s: 2.5 }),
      wp(-0.8, -28, { s: 2.5 }),
      wp(0, -31),
    ],
  }),
  def({
    name: "Gatekeeper",
    world: 2,
    par: 36,
    hint: "Two switches, two gates.",
    start: v3(0, 0, 0),
    goal: v3(0, 1.5, -30.5),
    blocks: [
      slab(-2, 3, 2, -6),
      slab(-8, -3.5, -2, -4.5),
      slab(-10.5, -2.5, -8, -5.5),
      slab(-0.6, -6, 0.6, -16),
      { c: v3(0, 0.6, -6.3), h: v3(0.6, 0.6, 0.2), surf: "gate", gate: 0 },
      slab(-2, -16, 2, -20),
      slab(2, -17.5, 8, -18.5),
      slab(8, -16.5, 10.5, -19.5),
      { c: v3(0, 0.6, -19.8), h: v3(2, 0.6, 0.2), surf: "gate", gate: 1 },
      rampZ(-1, 1, -20, 0, -27, 1.5),
      slab(-2.5, -27, 2.5, -32, 1.5),
    ],
    bumpers: [bump(-1.4, -29, 1.5, 0.45), bump(1.4, -29, 1.5, 0.45)],
    zones: [button(-9.3, -4, 0, 0), button(9.3, -18, 0, 1), check(0, -17)],
    gems: [gem(-5, -4), gem(0, -11), gem(5, -18)],
    route: [wp(0, -4), wp(-9.3, -4, { s: 3 }), wp(0, -4, { s: 3 }), wp(0, -11, { s: 3 }), wp(0, -18), wp(9.3, -18, { s: 3 }), wp(0, -18, { s: 3 }), wp(0, -23), wp(0, -30.5)],
  }),

  // ------------------------------------------------------------------ World 4: Clockwork Cliffs (movers, belts, spinners)
  def({
    name: "The Ferry",
    world: 3,
    par: 24,
    hint: "Wait for the ferry, ride it across.",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -22),
    blocks: [slab(-2, 3, 2, -4), { c: v3(0, -0.3, -10), h: v3(1.5, 0.3, 1.5), move: { z: 4.5, period: 9, phase: Math.PI / 2 }, id: "ferry" }, slab(-2, -16, 2, -24)],
    gems: [gem(-1.4, 1), v3(0, 0.8, -10), gem(1.4, -20)],
    route: [
      wp(-1.4, 1),
      wp(0, -3),
      wp(0, 0.6, { ride: "ferry", r: 0.5, wait: { id: "ferry", z: -5.5, d: 0.6 } }),
      wp(0, -18, { wait: { id: "ferry", z: -14.5, d: 0.6 } }),
      wp(1.4, -20),
      wp(0, -22),
    ],
  }),
  def({
    name: "Conveyor Climb",
    world: 3,
    par: 30,
    hint: "Belts push you. Push back!",
    start: v3(0, 0, 0),
    goal: v3(0, 2, -30),
    blocks: [
      slab(-2, 3, 2, -3),
      slab(-2, -3, 2, -11, 0, { surf: "belt", belt: { x: 0, z: 1.2 } }),
      slab(-2, -11, 2, -13),
      slab(-2, -13, 2, -21, 0, { surf: "belt", belt: { x: -1.3, z: 0 } }),
      rampZ(-2, 2, -21, 0, -27, 2, { surf: "belt", belt: { x: 0, z: 1.6 } }),
      slab(-2.5, -27, 2.5, -32, 2),
    ],
    zones: [check(0, -12)],
    gems: [gem(0, -7), gem(-1.3, -17), gem(1.6, -30, 2)],
    route: [wp(0, -7), wp(0, -12), wp(-1.2, -17, { s: 2.5 }), wp(0, -20, { s: 2.5 }), wp(0, -28), wp(1.6, -30), wp(0, -30)],
  }),
  def({
    name: "Turntables",
    world: 3,
    par: 26,
    hint: "Spinning floors drag you sideways. The arm sweeps!",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -22.5),
    blocks: [
      slab(-2, 3, 2, -3.6),
      { c: v3(0, -0.3, -5.8), h: v3(2, 0.3, 2), spin: 0.9 },
      { c: v3(0, -0.3, -10.2), h: v3(2, 0.3, 2), spin: -0.9 },
      slab(-2.5, -12.4, 2.5, -24),
      ...railsZ(-2.5, 2.5, -12.4, -24),
      { c: v3(0, 0.35, -17.5), h: v3(2.2, 0.35, 0.2), spin: 1, surf: "wall", id: "arm" },
    ],
    zones: [check(0, -13.5)],
    gems: [gem(0, -5.8), gem(0, -10.2), gem(-1.6, -17.5)],
    route: [wp(0, -2), wp(0, -5.8, { r: 0.4 }), wp(0, -10.2, { r: 0.4 }), wp(0, -14), wp(-1.6, -17.5, { wait: { id: "arm", yaw: 0.35, d: 0.12 } }), wp(0, -22.5)],
  }),
  def({
    name: "Lift & Ferry",
    world: 3,
    par: 36,
    hint: "Ride the lift up, then catch the ferry.",
    start: v3(0, 0, 0),
    goal: v3(9.3, 3, -18.5),
    blocks: [
      slab(-2, 3, 2, -3),
      { c: v3(0, 1.2, -4.6), h: v3(1.5, 0.3, 1.5), move: { y: 1.5, period: 7, phase: -Math.PI / 2 }, id: "lift" },
      slab(-2, -6.2, 2, -12.4, 3),
      { c: v3(3, 2.7, -14), h: v3(1.5, 0.3, 1.5), move: { x: 3, period: 7, phase: -Math.PI / 2 }, id: "ferry" },
      slab(7.6, -11, 11, -20, 3),
    ],
    zones: [check(0, -9, 3)],
    gems: [v3(0, 2, -4.6), v3(3, 3.45, -14), gem(10, -13, 3)],
    route: [
      wp(0, -2.4),
      wp(0, 0, { ride: "lift", r: 0.5, wait: { id: "lift", y: -0.3, d: 0.05 } }),
      wp(0, -9, { wait: { id: "lift", y: 2.7, d: 0.1 } }),
      wp(0, -11.9),
      wp(0, 0, { ride: "ferry", r: 0.5, wait: { id: "ferry", x: 0, d: 0.1 } }),
      wp(9.3, -14, { wait: { id: "ferry", x: 6, d: 0.1 } }),
      wp(10, -13),
      wp(9.3, -18.5),
    ],
  }),

  // ------------------------------------------------------------------ World 5: Frost & Fans (ice, wind, crumble, sticky)
  def({
    name: "Ice Rink",
    world: 4,
    par: 20,
    hint: "Ice is slippery: tilt early to stop.",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -25),
    blocks: [
      slab(-4, 3, 4, -14, 0, S("ice")),
      ...railsZ(-4, 4, 3, -14),
      wall(-4, 3, 4, 2.75),
      slab(-1, -14, 1, -22, 0, S("ice")),
      slab(-2, -22, 2, -27),
    ],
    gems: [gem(-3, -4), gem(3, -9), gem(0, -18)],
    route: [wp(-3, -4, { s: 3 }), wp(3, -9, { s: 3 }), wp(0, -13, { s: 3 }), wp(0, -18, { s: 3 }), wp(0, -25)],
  }),
  def({
    name: "Wind Tunnel",
    world: 4,
    par: 24,
    hint: "Fans blow you around. The updraft lifts you!",
    start: v3(0, 0, 0),
    goal: v3(0, 0.5, -28.5),
    blocks: [slab(-1.2, 3, 1.2, -13.5), slab(-2, -19.5, 2, -30, 0.5)],
    zones: [wind(-1.2, -5, 1.2, -12, -1, 2, v3(-3, 0, 0)), wind(-2, -13.6, 2, -19.4, -3, 2.5, v3(0, 25, 0)), wind(-2, -22, 2, -27, 0, 4, v3(3, 0, 0)), check(0, -21, 0.5)],
    gems: [gem(0, -8.5), v3(0, 2.2, -17), gem(0, -24.5, 0.5)],
    route: [wp(0, -4), wp(0, -8.5, { s: 2.5 }), wp(0, -12.5, { s: 3 }), wp(0, -21, { s: 3 }), wp(0, -24.5, { s: 2.5 }), wp(0, -28.5)],
  }),
  def({
    name: "Crumble Bridge",
    world: 4,
    par: 22,
    hint: "Cracked tiles fall soon after you touch them. Keep rolling!",
    start: v3(0, 0, 0),
    goal: v3(8, 0, -24),
    blocks: [slab(-2, 3, 2, -3), ...tiles(8, 0, -3, 0, 1.5, 1.6), slab(-2, -15, 2, -19), ...tiles(5, 2, -17, 0, 1.5, 1.6, "x", 1), slab(9.5, -15, 6.5, -19), ...tiles(3, 8, -19, 0, 1.5, 1.6), slab(6, -23.5, 10, -26)],
    zones: [check(0, -17)],
    gems: [gem(0, -9), gem(5, -17), gem(8, -21)],
    route: [wp(0, -9, { s: 3.2, pass: true }), wp(0, -17, { s: 3 }), wp(5, -17, { s: 3.2, pass: true }), wp(8, -17.5, { s: 3 }), wp(8, -21, { s: 3.2, pass: true }), wp(8, -24)],
  }),
  def({
    name: "Sticky & Slick",
    world: 4,
    par: 24,
    hint: "Pink goo slows you down. Ice speeds you up.",
    start: v3(0, 3, 0),
    goal: v3(23, 1, -13),
    blocks: [
      slab(-2, 3, 2, -2, 3),
      rampZ(-1.5, 1.5, -2, 3, -10, 0, S("ice")),
      slab(-3, -10, 3, -14, 0, S("sticky")),
      slab(3, -11, 11, -13, 0, S("ice")),
      slab(11, -10, 15, -16, 0, S("sticky")),
      rampX(-12, -14, 15, 0, 21, 1, S("ice")),
      slab(21, -11, 25, -15, 1),
    ],
    gems: [gem(0, -6, 1.5), gem(7, -12), gem(18, -13, 0.5)],
    route: [wp(0, -6, { s: 3 }), wp(0, -12), wp(3.5, -12, { s: 2 }), wp(7, -12, { s: 3 }), wp(12, -12, { s: 3 }), wp(14, -13), wp(18, -13, { s: 4 }), wp(23, -13)],
  }),

  // ------------------------------------------------------------------ World 6: Summit Gauntlet (everything together)
  def({
    name: "Bumper Beams",
    world: 5,
    par: 22,
    hint: "Wind, bumpers and a thin beam. Steady!",
    start: v3(0, 0, 0),
    goal: v3(0, 1.5, -34),
    blocks: [
      slab(-2, 3, 2, -3),
      slab(-0.5, -3, 0.5, -15),
      slab(-2, -15, 2, -19),
      slab(-1.2, -19, 1.2, -20, 0, S("jump")),
      slab(-2, -22, 2, -25),
      beam(0, -25, 0, 0, -32, 1.5, 1.2),
      slab(-2, -32, 2, -36, 1.5),
    ],
    bumpers: [bump(1.15, -6, 0, 0.4), bump(-1.15, -9.5, 0, 0.4), bump(1.15, -13, 0, 0.4)],
    zones: [wind(-1, -8, 1, -12, -1, 2, v3(2.2, 0, 0)), check(0, -17), wind(-2, -26, 2, -30, 0, 4, v3(-2, 0, 0))],
    gems: [gem(0, -9), v3(0, 1.9, -21.3), gem(0, -28.5, 0.75)],
    route: [wp(0, -3), wp(0, -9, { s: 2.5 }), wp(0, -14.5, { s: 2.5 }), wp(0, -17), wp(0, -19.5, { s: 4.5, pass: true }), wp(0, -24, { s: 4.5 }), wp(0, -28.5, { s: 2.5 }), wp(0, -34)],
  }),
  def({
    name: "Frozen Clockwork",
    world: 5,
    par: 30,
    hint: "An icy ferry, a sideways belt and the sweeper arm.",
    start: v3(0, 0, 0),
    goal: v3(0, 0, -32.5),
    blocks: [
      slab(-2, 3, 2, -4, 0, S("ice")),
      { c: v3(0, -0.3, -9), h: v3(1.5, 0.3, 1.5), move: { z: 3.5, period: 6, phase: Math.PI / 2 }, surf: "ice", id: "ferry" },
      slab(-2, -14, 2, -18),
      slab(-2, -18, 2, -26, 0, { surf: "belt", belt: { x: 1.4, z: 0 } }),
      slab(-2.5, -26, 2.5, -35),
      ...railsZ(-2.5, 2.5, -26, -35),
      { c: v3(0, 0.35, -29.5), h: v3(2.2, 0.35, 0.2), spin: -1.2, surf: "wall", id: "arm" },
    ],
    zones: [check(0, -16)],
    gems: [gem(-1.4, -2), v3(0, 0.8, -9), gem(1.2, -22)],
    route: [
      wp(-1.4, -2, { s: 2 }),
      wp(0, -3.2, { s: 2 }),
      wp(0, 0, { ride: "ferry", r: 0.5, wait: { id: "ferry", z: -5.5, d: 0.3 } }),
      wp(0, -16, { wait: { id: "ferry", z: -12.5, d: 0.3 } }),
      wp(1.2, -22, { s: 2.5 }),
      wp(0, -26),
      wp(-1.6, -29.5, { wait: { id: "arm", yaw: 0.35, d: 0.12 } }),
      wp(0, -32.5),
    ],
  }),
  def({
    name: "Crumbling Sky",
    world: 5,
    par: 30,
    hint: "Open the gate, then the jump pad takes you up.",
    start: v3(0, 0, 0),
    goal: v3(0, 1.5, -24.5),
    blocks: [
      slab(-2, 3, 2, -3),
      ...tiles(6, 0, -3, 0, 1.5, 1.6),
      slab(-2, -12, 2, -16),
      ...tiles(4, 2, -13.4, 0, 1.5, 1.4, "x", 1),
      slab(8, -12, 11, -16.5),
      slab(2, -15.6, 8, -16.4),
      { c: v3(0, 0.6, -16.2), h: v3(2, 0.6, 0.2), surf: "gate", gate: 0 },
      slab(-1.2, -16.4, 1.2, -17.4, 0, S("jump")),
      slab(-2.5, -19.5, 2.5, -27, 1.5),
    ],
    bumpers: [bump(-1.4, -22.5, 1.5, 0.45), bump(1.4, -22.5, 1.5, 0.45)],
    zones: [check(0, -14.6, 0, 3), button(9.5, -14, 0, 0)],
    gems: [gem(0, -7.5), gem(10, -12.8), gem(0, -22.5, 1.5)],
    route: [
      wp(0, -7.5, { s: 3.2, pass: true }),
      wp(0, -13.4, { s: 3 }),
      wp(5, -13.4, { s: 3.2, pass: true }),
      wp(9.5, -14, { s: 3 }),
      wp(10, -12.8),
      wp(8.5, -16),
      wp(1.5, -16, { s: 2 }),
      wp(0, -14.5),
      wp(0, -16.9, { s: 4.5, pass: true }),
      wp(0, -21, { s: 4.5 }),
      wp(0, -22.5, { s: 2.5 }),
      wp(0, -24.5),
    ],
  }),
  def({
    name: "Marble Summit",
    world: 5,
    par: 50,
    hint: "The final climb. Everything you learned!",
    start: v3(0, 0, 0),
    goal: v3(0, 1.5, -60),
    blocks: [
      slab(-2, 3, 2, -2),
      rampZ(-1.2, 1.2, -2, 0, -9, -1.5, S("ice")),
      slab(-2.5, -9, 2.5, -13, -1.5, S("sticky")),
      slab(-0.6, -13, 0.6, -21, -1.5),
      slab(-2, -21, 2, -24, -1.5),
      { c: v3(0, -1.8, -28), h: v3(1.5, 0.3, 1.5), move: { z: 2.5, period: 7, phase: Math.PI / 2 }, id: "ferry" },
      slab(-2, -32, 2, -35, -1.5),
      ...tiles(4, 0, -35, -1.5, 1.5, 1.6),
      slab(-1.2, -41, 1.2, -42, -1.5, S("jump")),
      slab(-2.5, -44, 2.5, -50, -0.5),
      ...railsZ(-2.5, 2.5, -44, -50, -0.5),
      { c: v3(0, -0.15, -47.2), h: v3(2.0, 0.35, 0.2), spin: 0.9, surf: "wall", id: "arm" },
      rampZ(-2.5, 2.5, -50, -0.5, -58, 1.5, { surf: "belt", belt: { x: 0, z: 1.5 } }),
      slab(-2.5, -58, 2.5, -62, 1.5),
    ],
    bumpers: [bump(-1.5, -11, -1.5, 0.45), bump(1.5, -11, -1.5, 0.45)],
    zones: [wind(-1, -15, 1, -20, -2.5, 0.5, v3(2.4, 0, 0)), check(0, -22.5, -1.5), check(0, -33.5, -1.5), check(0, -45.5, -0.5, 4)],
    gems: [gem(0, -11, -1.5), gem(0, -17.5, -1.5), gem(0, -38, -1.5)],
    route: [
      wp(0, -6, { s: 3 }),
      wp(0, -11),
      wp(0, -17.5, { s: 2.5 }),
      wp(0, -23),
      wp(0, 0.6, { ride: "ferry", r: 0.5, wait: { id: "ferry", z: -25.5, d: 0.5 } }),
      wp(0, -33.5, { wait: { id: "ferry", z: -30.5, d: 0.5 } }),
      wp(0, -38, { s: 3.2, pass: true }),
      wp(0, -41.5, { s: 4.5, pass: true }),
      wp(0, -45.5, { s: 4.5 }),
      wp(-1.7, -47.2, { wait: { id: "arm", yaw: 0.35, d: 0.12 } }),
      wp(0, -50.5),
      wp(0, -60, { s: 4 }),
    ],
  }),
];
