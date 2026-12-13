/** Swing Circuit levels. Pure data: no three.js, no DOM. */
import { R, type Block, type BlockKind, type Box, type Level } from "./physics";

/** A platform from x0 to x1 whose top is at `top`. */
const P = (x0: number, x1: number, top: number, kind?: BlockKind, thick = 8): Block => ({ x: x0, y: top - thick, w: x1 - x0, h: thick, kind });
/** A box by its corners. */
const B = (x0: number, y0: number, x1: number, y1: number, kind?: BlockKind): Block => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, kind });
const gate = (x: number, top: number): Box => ({ x, y: top, w: 1.6, h: 3.2 });
const on = (x: number, top: number) => ({ x, y: top + R });

export const WORLDS = ["Workshop Yard", "Pulley Works", "Spring Park", "Storm Docks", "Forge Depths", "Upside Lab"];

export const LEVELS: Level[] = [
  // ---- World 1: Workshop Yard. Hold to grab, let go to fly.
  {
    name: "First Swing", world: 0, par: 8,
    hint: "Hold anywhere to grab the glowing hook. Let go to fly!",
    start: on(-1.5, 0), goal: gate(16, -3.5),
    blocks: [P(-10, 0, 0), P(5, 22, -3.5)],
    anchors: [{ x: 3, y: 5 }],
    bolts: [{ x: 3, y: -2.2 }],
  },
  {
    name: "Two Hooks", world: 0, par: 10,
    hint: "Let go, then hold again to catch the next hook.",
    start: on(-4, 0), goal: gate(27, -4),
    blocks: [P(-10, 0, 0), P(20, 34, -4)],
    anchors: [{ x: 4, y: 5 }, { x: 13, y: 5 }],
    bolts: [{ x: 4, y: -2.5 }, { x: 13, y: -2.5 }],
  },
  {
    name: "Bolt Trail", world: 0, par: 14,
    hint: "Swing low to scoop the bolts.",
    start: on(-4, 0), goal: gate(32, -2),
    // Softer than before: shorter gaps, normal mid ledge (no tall wall), bolts on the swing arcs.
    blocks: [P(-10, 0, 0), P(11, 17, -2.5), P(25, 40, -2)],
    anchors: [{ x: 5, y: 6 }, { x: 14, y: 6.5 }, { x: 21, y: 6 }],
    bolts: [{ x: 5, y: -2 }, { x: 14, y: -1 }, { x: 21, y: -1.5 }],
  },
  {
    name: "Long Drop", world: 0, par: 16,
    hint: "Flags are checkpoints. Falling sends you back to the last one.",
    start: on(-4, 3), goal: gate(51, -1),
    blocks: [P(-10, 0, 3), P(14, 20, -2), P(34, 37, 0, undefined, 14), P(44, 58, -1)],
    anchors: [{ x: 6, y: 7 }, { x: 26, y: 6 }, { x: 31, y: 7 }, { x: 40, y: 6 }],
    checkpoints: [{ x: 17, y: -2 + R }],
    bolts: [{ x: 6, y: -1 }, { x: 28, y: -1 }, { x: 40, y: 0 }],
  },

  // ---- World 2: Pulley Works. Reel in to swing faster and higher; hooks that move.
  {
    name: "Reel It In", world: 1, par: 8, reel: true,
    hint: "Hold the reel button (or Up) at the bottom of a swing to speed up.",
    start: on(-3, 0), goal: gate(19, 2.5),
    blocks: [P(-10, 0, 0), P(11, 26, 2.5)],
    anchors: [{ x: 5, y: 6 }],
    bolts: [{ x: 5, y: -2 }, { x: 9, y: 5 }],
  },
  {
    name: "Pump Station", world: 1, par: 10, reel: true,
    hint: "Pump twice: reel in on each hook to climb to the high ledge.",
    start: on(-3, 0), goal: gate(27, 5),
    blocks: [P(-10, 0, 0), B(9, -12, 10.5, -3), P(20, 32, 5)],
    anchors: [{ x: 5, y: 7 }, { x: 14, y: 8 }],
    bolts: [{ x: 5, y: -2 }, { x: 14, y: -1 }, { x: 18, y: 8 }],
  },
  {
    name: "Sliding Hooks", world: 1, par: 10, reel: true,
    hint: "These hooks slide. Watch the glow and time your grab.",
    start: on(-3, 0), goal: gate(39, -1),
    blocks: [P(-10, 0, 0), P(31, 44, -1)],
    anchors: [
      { x: 6, y: 6, move: { dx: 3, dy: 0, period: 3 } },
      { x: 16, y: 6, move: { dx: 0, dy: 2, period: 2.5 } },
      { x: 25, y: 6, move: { dx: 3, dy: 0, period: 3, phase: Math.PI } },
    ],
    bolts: [{ x: 6, y: -2 }, { x: 16, y: -2 }, { x: 25, y: -2 }],
  },
  {
    name: "Gear Train", world: 1, par: 10, reel: true,
    hint: "Spinning hooks fling you. Let go as they swing forward.",
    start: on(-3, 0), goal: gate(38, 1),
    blocks: [P(-10, 0, 0), B(10, -12, 11, -1), B(19.5, -12, 20.5, 0), P(30, 44, 1)],
    anchors: [
      { x: 6, y: 5, spin: { r: 2, period: 4 } },
      { x: 15, y: 6, spin: { r: 2.5, period: -3.5 } },
      { x: 24, y: 5, spin: { r: 2, period: 4, phase: 1 } },
    ],
    bolts: [{ x: 10.5, y: 1 }, { x: 15, y: -2 }, { x: 20, y: 2.5 }],
  },

  // ---- World 3: Spring Park. Bounce pads and stretchy bungee hooks.
  {
    name: "Boing!", world: 2, par: 10,
    hint: "Pink pads bounce you high. Grab the hook at the top of a bounce.",
    start: on(-3, 0), goal: gate(24, -1.5),
    blocks: [P(-10, 0, 0), P(1, 9, -6, "bounce", 2), P(16, 30, -1.5)],
    anchors: [{ x: 11, y: 6 }],
    bolts: [{ x: 3, y: -1 }, { x: 11, y: -2 }],
  },
  {
    name: "Bungee Jump", world: 2, par: 12,
    hint: "Green hooks are bungees: they stretch and fling you up.",
    start: on(-3, 0), goal: gate(29, -2),
    blocks: [P(-10, 0, 0), P(22, 34, -2)],
    anchors: [{ x: 6, y: 4, kind: "bungee" }, { x: 15, y: 5, kind: "bungee" }],
    bolts: [{ x: 6, y: -4 }, { x: 15, y: -3 }, { x: 19, y: 6 }],
  },
  {
    name: "Pad Chain", world: 2, par: 17,
    hint: "Bounce, swing, bounce again.",
    start: on(-3, 0), goal: gate(43, 2),
    blocks: [P(-10, 0, 0), P(3, 8, -5, "bounce", 2), P(15, 20, -4, "bounce", 2), P(35, 48, 2)],
    anchors: [{ x: 11, y: 5 }, { x: 23, y: 6 }, { x: 30, y: 5, kind: "bungee" }],
    bolts: [{ x: 5.5, y: 3 }, { x: 17.5, y: 3 }, { x: 30, y: -1 }],
  },
  {
    name: "Spring Tower", world: 2, par: 30, reel: true,
    hint: "Climb! Mix bounces, bungees and reeling.",
    start: on(-3, 0), goal: gate(34, 9),
    blocks: [P(-10, 0, 0), P(2, 7, -3, "bounce", 2), P(12, 16, 4), P(18, 22, 1, "bounce", 2), P(27, 42, 9)],
    anchors: [{ x: 9, y: 7, kind: "bungee" }, { x: 20, y: 11 }, { x: 25, y: 13, kind: "bungee" }],
    checkpoints: [{ x: 14, y: 4 + R }],
    bolts: [{ x: 4.5, y: 4 }, { x: 20, y: 6 }, { x: 25, y: 9 }],
  },

  // ---- World 4: Storm Docks. Wind, ropes that snap, hooks that break.
  {
    name: "Windy Gap", world: 3, par: 11,
    hint: "Blue wind lifts you up. Ride it, then grab.",
    start: on(-3, 0), goal: gate(29, 2),
    blocks: [P(-10, 0, 0), P(20, 34, 2)],
    anchors: [{ x: 14, y: 9 }],
    wind: [{ x: 1, y: -14, w: 7, h: 20, fx: 2, fy: 32 }],
    bolts: [{ x: 4.5, y: 4 }, { x: 14, y: 2 }],
  },
  {
    name: "Frayed Ropes", world: 3, par: 12,
    hint: "Orange ropes snap after a moment. Do not dawdle!",
    start: on(-3, 0), goal: gate(36, -1),
    blocks: [P(-10, 0, 0), P(29, 42, -1)],
    anchors: [{ x: 5, y: 6, kind: "timed", life: 1.6 }, { x: 14, y: 6, kind: "timed", life: 1.4 }, { x: 23, y: 6, kind: "timed", life: 1.4 }],
    bolts: [{ x: 5, y: -2 }, { x: 14, y: -2 }, { x: 23, y: -2 }],
  },
  {
    name: "One-Shot Hooks", world: 3, par: 16,
    hint: "Cracked hooks work only once. No second tries mid-air!",
    start: on(-3, 0), goal: gate(38, -3),
    blocks: [P(-10, 0, 0), B(13.5, -12, 15, -1), P(31, 44, -3)],
    anchors: [{ x: 4, y: 6, kind: "once" }, { x: 11, y: 7, kind: "once" }, { x: 18, y: 6, kind: "once" }, { x: 25, y: 7, kind: "once" }],
    bolts: [{ x: 4, y: -2 }, { x: 14.2, y: 1 }, { x: 25, y: -1.5 }],
  },
  {
    name: "Gale Run", world: 3, par: 13,
    hint: "Tailwinds, downdrafts and fraying ropes all at once.",
    start: on(-3, 0), goal: gate(42, 1),
    blocks: [P(-10, 0, 0), P(15, 18, -1), P(35, 48, 1)],
    anchors: [{ x: 5, y: 6, kind: "once" }, { x: 13, y: 7, kind: "timed", life: 1.3 }, { x: 22, y: 6 }, { x: 30, y: 7, kind: "once" }],
    wind: [{ x: 3, y: -12, w: 9, h: 20, fx: 9, fy: 0 }, { x: 20, y: -12, w: 7, h: 22, fx: 0, fy: -12 }],
    checkpoints: [{ x: 16.5, y: -1 + R }],
    bolts: [{ x: 9, y: 0 }, { x: 22, y: -2 }, { x: 30, y: -1 }],
  },

  // ---- World 5: Forge Depths. Lava, spikes, low ceilings, keys and doors.
  {
    name: "Hot Floor", world: 4, par: 15, lava: -9,
    hint: "Lava below and spikes on top. Land on the plain metal.",
    start: on(-3, 0), goal: gate(45, -5.5),
    blocks: [P(-10, 0, 0), P(9, 15, -2), B(9, -2, 11.5, -1.4, "spike"), P(23, 30, -3.5), B(23, -3.5, 23.8, -2.9, "spike"), P(39, 50, -5.5)],
    anchors: [{ x: 5, y: 6 }, { x: 19, y: 5 }, { x: 34, y: 4 }],
    checkpoints: [{ x: 28.5, y: -3.5 + R }],
    bolts: [{ x: 5, y: -1.5 }, { x: 19, y: -2.5 }, { x: 34, y: -3.5 }],
  },
  {
    name: "Low Ceiling", world: 4, par: 9, reel: true, lava: -7,
    hint: "A low roof means short ropes. Reel in to pump speed.",
    start: on(-3, 0), goal: gate(39, -1),
    blocks: [P(-10, 0, 0), B(2, 4, 30, 9), P(32, 44, -1)],
    anchors: [{ x: 5, y: 3.4 }, { x: 11, y: 3.4 }, { x: 17, y: 3.4 }, { x: 23, y: 3.4 }, { x: 29, y: 3.4 }],
    bolts: [{ x: 8, y: -2 }, { x: 14, y: -2 }, { x: 20, y: -2 }, { x: 26, y: -2 }],
  },
  {
    name: "Key Ring", world: 4, par: 15, lava: -7,
    hint: "Swing low to grab the key. It opens the gold door.",
    start: on(-3, 0), goal: gate(38, -1),
    blocks: [P(-10, 0, 0), P(28, 44, -1), B(29, 6, 32, 16)],
    anchors: [{ x: 5, y: 6 }, { x: 14, y: 7 }, { x: 23, y: 6 }],
    keys: [{ x: 14, y: -1.2 }],
    doors: [{ x: 30, y: -1, w: 1, h: 40 }],
    bolts: [{ x: 5, y: -2 }, { x: 23, y: 4 }],
  },
  {
    name: "Forge Gauntlet", world: 4, par: 18, lava: -7, reel: true,
    hint: "Everything the forge has. Use the flags!",
    start: on(-3, 0), goal: gate(66, 0),
    blocks: [
      P(-10, 0, 0), B(4, 5, 22, 10), P(19, 24, -1), B(19, -1, 20.5, -0.4, "spike"),
      P(36, 40, 0), B(42, 6, 52, 12), P(56, 72, 0), B(57.5, 0, 58.5, 2, "spike"),
    ],
    anchors: [
      { x: 7, y: 4.4 }, { x: 13, y: 4.4, kind: "timed", life: 1.4 }, { x: 18, y: 4.4 },
      { x: 28, y: 6, move: { dx: 2.5, dy: 0, period: 3 } }, { x: 33, y: 7, kind: "once" },
      { x: 45, y: 5.4 }, { x: 51, y: 5.4, kind: "timed", life: 1.3 },
    ],
    keys: [{ x: 47, y: -1 }],
    doors: [{ x: 60, y: 0, w: 1, h: 40 }],
    checkpoints: [{ x: 22.5, y: -1 + R }, { x: 38, y: R }],
    bolts: [{ x: 10, y: -2 }, { x: 30, y: 0 }, { x: 51, y: -1.5 }],
  },

  // ---- World 6: Upside Lab. Gravity flips, then the final circuit.
  {
    name: "Flip Side", world: 5, par: 14,
    hint: "Purple fields flip gravity. Walk on the ceiling!",
    start: on(-3, 0), goal: gate(33, -1),
    blocks: [P(-10, 0, 0), B(-1, 8, 20, 11), P(27, 40, -1)],
    anchors: [{ x: 23, y: 6 }],
    flips: [{ x: 0.6, y: -8, w: 17.4, h: 16 }],
    bolts: [{ x: 9, y: 7 }, { x: 23, y: -2 }],
  },
  {
    name: "Ceiling Swing", world: 5, par: 15,
    hint: "Upside down, hooks hang below you. Swing up-side down!",
    start: on(-3, 0), goal: gate(41, -1),
    blocks: [P(-10, 0, 0), B(-1, 8, 10, 11), B(22, 8, 30, 11), P(35, 48, -1)],
    anchors: [{ x: 13, y: 2 }, { x: 19, y: 2 }, { x: 31, y: 6 }],
    flips: [{ x: 0.6, y: -6, w: 27.4, h: 14 }],
    bolts: [{ x: 13, y: 8 }, { x: 19, y: 8 }, { x: 31, y: -1 }],
  },
  {
    name: "Mixed Signals", world: 5, par: 12, reel: true, lava: -8,
    hint: "Flip, bounce, ride the wind. Keep your head!",
    start: on(-3, 0), goal: gate(52, 2),
    blocks: [P(-10, 0, 0), B(9, 7, 20, 10), P(24, 28, -3, "bounce", 2), P(45, 58, 2)],
    anchors: [{ x: 5, y: 6 }, { x: 22, y: 3 }, { x: 33, y: 7, kind: "bungee" }, { x: 40, y: 7, kind: "timed", life: 1.3 }],
    flips: [{ x: 8, y: -4, w: 12, h: 11 }],
    wind: [{ x: 29, y: -8, w: 6, h: 14, fx: 0, fy: 26 }],
    checkpoints: [{ x: 26, y: -3 + R }],
    bolts: [{ x: 14, y: 6.5 }, { x: 26, y: 4 }, { x: 40, y: 1 }],
  },
  {
    name: "Swing Circuit", world: 5, par: 20, reel: true, lava: -8,
    hint: "The final circuit. Every trick you know.",
    start: on(-3, 0), goal: gate(86, 1),
    blocks: [
      P(-10, 0, 0), B(10, -2, 13, -1.4, "spike"), P(10, 16, -2), P(26, 30, -2, "bounce", 2),
      P(38, 42, 0), B(44, 8, 60, 11), P(64, 68, -1), B(64, -1, 65.5, -0.4, "spike"), P(80, 92, 1),
    ],
    anchors: [
      { x: 5, y: 6, kind: "timed", life: 1.4 }, { x: 20, y: 6, move: { dx: 0, dy: 2, period: 2.5 } }, { x: 34, y: 7, kind: "bungee" },
      { x: 52, y: 1 }, { x: 72, y: 6, spin: { r: 2, period: 4 } }, { x: 77, y: 7, kind: "once" },
    ],
    flips: [{ x: 43, y: -6, w: 18, h: 14 }],
    wind: [{ x: 60, y: -8, w: 4, h: 12, fx: 4, fy: 26 }],
    keys: [{ x: 52, y: 5 }],
    doors: [{ x: 83, y: 1, w: 1, h: 40 }],
    checkpoints: [{ x: 14, y: -2 + R }, { x: 40, y: R }, { x: 66.5, y: -1 + R }],
    bolts: [{ x: 5, y: -2 }, { x: 34, y: -1 }, { x: 56, y: 7 }, { x: 72, y: 0 }],
  },
];
