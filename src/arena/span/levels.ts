/** Span Works campaign: 24 hand-made gaps in six worlds. Pure data, no three.js, no DOM. */
import type { Beam, Level, Mat, P } from "./sim";

export type World = { name: string; blurb: string; sky: [string, string]; water: number; rock: number; grass: number };

export const WORLDS: World[] = [
  { name: "Meadow Creek", blurb: "Wood and road", sky: ["#7cc4f5", "#e6f6ff"], water: 0x3fa7d6, rock: 0x8a6a4c, grass: 0x6fbf4a },
  { name: "Steel Valley", blurb: "Steel, piers, uneven banks", sky: ["#8fb4e8", "#fde7c9"], water: 0x3c8fc0, rock: 0x7b6f68, grass: 0x8fb859 },
  { name: "Heavy Haulage", blurb: "Vans, trucks and convoys", sky: ["#f6b27a", "#fde9d0"], water: 0x3d86a8, rock: 0x9a6a4a, grass: 0xa4b45a },
  { name: "Harbour Lights", blurb: "Boat channels and cables", sky: ["#5d8fd8", "#cfe8ff"], water: 0x2a7bb8, rock: 0x6b7686, grass: 0x6aa86b },
  { name: "Windy Gorge", blurb: "Gusts and suspension bridges", sky: ["#6f86b8", "#dfe7f2"], water: 0x2f6f8f, rock: 0x7a6457, grass: 0x7fa06a },
  { name: "Pivot Works", blurb: "Few joints, few anchors", sky: ["#3d4f8a", "#f3b98a"], water: 0x285f8a, rock: 0x5e5560, grass: 0x6c8f5c },
];

const p = (x: number, y: number): P => ({ x, y });
const beams = (m: Mat, ...pts: number[]): Beam[] => {
  const r: Beam[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) r.push({ a: p(pts[i], pts[i + 1]), b: p(pts[i + 2], pts[i + 3]), m });
  return r;
};

type Spec = Partial<Level> & Pick<Level, "name" | "hint" | "budget" | "target"> & { world: number; gap: number };
export type CampaignLevel = Level & { world: number };

function lv(s: Spec): CampaignLevel {
  const left = s.left ?? p(0, 0);
  const right = s.right ?? p(left.x + s.gap, 0);
  const floor = s.floor ?? -4;
  const top = Math.max(left.y, right.y, ...(s.piers ?? []).map((q) => q.y), ...(s.anchors ?? []).map((q) => q.y));
  return {
    left,
    right,
    floor,
    grid: s.grid ?? { x0: left.x - 2, x1: right.x + 2, y0: floor + 1, y1: Math.max(top, 0) + 4 },
    anchors: [],
    piers: [],
    mats: ["road", "wood"],
    vehicles: ["car"],
    pre: [],
    clear: [],
    wind: 0,
    maxJoints: 0,
    ...s,
  };
}

const ALL: Mat[] = ["road", "wood", "steel", "cable"];
const NO_CABLE: Mat[] = ["road", "wood", "steel"];

export const LEVELS: CampaignLevel[] = [
  // ---------------------------------------------------------------- 1 Meadow Creek: wood and road
  lv({
    world: 0, gap: 4, name: "First Planks", budget: 90, target: 60,
    hint: "Drag from each red anchor up to the middle joint of the road.",
    anchors: [p(0, -2), p(4, -2)],
    pre: beams("road", 0, 0, 2, 0, 4, 0),
  }),
  lv({
    world: 0, gap: 4, name: "Triangle Trick", budget: 240, target: 160,
    hint: "No anchors below this time. Build triangles above the road.",
  }),
  lv({
    world: 0, gap: 6, name: "Creek Crossing", budget: 410, target: 280,
    hint: "Lay road joint to joint, then brace it with wooden triangles.",
    anchors: [p(0, -2), p(6, -2)],
  }),
  lv({
    world: 0, gap: 6, name: "Penny Bridge", budget: 370, target: 250,
    hint: "Money is tight. Short beams are cheap, and one row of triangles is enough.",
  }),
  // ---------------------------------------------------------------- 2 Steel Valley
  lv({
    world: 1, gap: 8, name: "Steel Arrives", budget: 630, target: 480, mats: NO_CABLE,
    hint: "Wood alone is too weak for 8 metres. Steel is strong but costs more: use it where the stress is red.",
  }),
  lv({
    world: 1, gap: 12, name: "Middle Pier", budget: 650, target: 500, mats: NO_CABLE,
    hint: "The pier in the river is an anchor. Two short bridges are easier than one long one.",
    piers: [p(6, -1)],
  }),
  lv({
    world: 1, gap: 8, name: "Uneven Banks", budget: 470, target: 360, mats: NO_CABLE,
    left: p(0, 2), right: p(8, 0), floor: -4,
    hint: "The far bank is lower. Let the road slope gently down.",
    anchors: [p(0, 0), p(8, -2)],
  }),
  lv({
    world: 1, gap: 18, name: "Twin Piers", budget: 980, target: 760, mats: NO_CABLE,
    hint: "Three spans, two piers. Brace every span.",
    piers: [p(6, -1), p(12, -1)],
  }),
  // ---------------------------------------------------------------- 3 Heavy Haulage
  lv({
    world: 2, gap: 8, name: "Delivery Van", budget: 500, target: 400, mats: NO_CABLE, vehicles: ["van"],
    hint: "The van is almost twice as heavy as the car.",
    anchors: [p(0, -2), p(8, -2)],
  }),
  lv({
    world: 2, gap: 8, name: "Convoy", budget: 600, target: 480, mats: NO_CABLE, vehicles: ["car", "car", "car"],
    hint: "Three cars at once. The whole bridge is loaded together.",
  }),
  lv({
    world: 2, gap: 10, name: "Big Rig", budget: 1170, target: 940, mats: NO_CABLE, vehicles: ["truck"],
    hint: "A truck weighs as much as three cars. Use the anchors under the banks.",
    anchors: [p(0, -2), p(10, -2)],
  }),
  lv({
    world: 2, gap: 12, name: "Rush Hour", budget: 1110, target: 890, mats: NO_CABLE, vehicles: ["truck", "van", "car"],
    hint: "A truck, a van and a car, nose to tail.",
    piers: [p(6, -2)],
  }),
  // ---------------------------------------------------------------- 4 Harbour Lights
  lv({
    world: 3, gap: 10, name: "Mast Clearance", budget: 550, target: 480, mats: NO_CABLE,
    hint: "Boats need the shaded channel. Lift the road over it in a gentle hump.",
    clear: [{ x0: 3, x1: 7, y0: -6, y1: 1.4 }],
  }),
  lv({
    world: 3, gap: 12, name: "Cable Stay", budget: 890, target: 770, mats: ALL,
    hint: "Nothing may stand in the channel. Hang the road from the tall towers with cables.",
    piers: [p(-1, 6), p(13, 6)],
    clear: [{ x0: 0.5, x1: 11.5, y0: -6, y1: -0.6 }],
  }),
  lv({
    world: 3, gap: 14, name: "Ferry Lane", budget: 1330, target: 1160, mats: ALL, vehicles: ["van"],
    hint: "The pier helps on the left, but the ferry lane on the right must stay open.",
    piers: [p(4, -1)],
    clear: [{ x0: 6.5, x1: 13.5, y0: -6, y1: -0.6 }],
  }),
  lv({
    world: 3, gap: 16, name: "Harbour Mouth", budget: 1680, target: 1460, mats: ALL, vehicles: ["car", "van"],
    hint: "A wide mouth and a busy channel. Towers and cables can carry the middle.",
    piers: [p(-1, 6), p(17, 6)],
    clear: [{ x0: 2.5, x1: 13.5, y0: -6, y1: -0.6 }],
  }),
  // ---------------------------------------------------------------- 5 Windy Gorge
  lv({
    world: 4, gap: 8, name: "Breezy", budget: 540, target: 480, mats: NO_CABLE, wind: 0.75, floor: -6,
    hint: "Gusts push the bridge sideways and shake it up and down. Brace it both ways.",
  }),
  lv({
    world: 4, gap: 16, name: "Suspension", budget: 1120, target: 1000, mats: ALL, floor: -6,
    hint: "Too wide for one truss. Drape a main cable from tower to tower and hang the road from it.",
    piers: [p(-1, 6), p(17, 6)],
  }),
  lv({
    world: 4, gap: 12, name: "Gale Haul", budget: 990, target: 880, mats: ALL, vehicles: ["truck"], wind: 0.8, floor: -6,
    hint: "A truck in a gale. The pier is low, so build down to it.",
    piers: [p(6, -3)],
  }),
  lv({
    world: 4, gap: 20, name: "Long Drop", budget: 1720, target: 1540, mats: ALL, vehicles: ["car", "car"], wind: 0.6, floor: -7,
    hint: "The longest gap yet, with wind. A suspension bridge needs a stiff deck too.",
    piers: [p(-1, 7), p(21, 7)],
  }),
  // ---------------------------------------------------------------- 6 Pivot Works
  lv({
    world: 5, gap: 8, name: "Four Pivots", budget: 730, target: 680, mats: NO_CABLE, maxJoints: 4,
    hint: "Only four new joints! Every joint must hold the road and a triangle.",
    anchors: [p(0, -2), p(8, -2)],
  }),
  lv({
    world: 5, gap: 12, name: "Bascule", budget: 540, target: 500, mats: ALL, maxJoints: 7, vehicles: ["van"],
    hint: "Like a drawbridge: the piers are your pivots, and you only get seven joints.",
    piers: [p(3, -1), p(9, -1)],
  }),
  lv({
    world: 5, gap: 10, name: "Lonely Anchors", budget: 990, target: 910, mats: NO_CABLE, maxJoints: 9, vehicles: ["van"],
    left: p(0, 1), right: p(10, -1),
    hint: "Just the two bank edges to hold on to, and nine joints to spend.",
  }),
  lv({
    world: 5, gap: 16, name: "Grand Finale", budget: 1700, target: 1570, mats: ALL, vehicles: ["truck", "bus", "car"], wind: 0.6, maxJoints: 22, floor: -6,
    hint: "Everything at once: heavy convoy, wind, a boat channel and limited joints. Good luck, engineer!",
    piers: [p(-1, 7), p(17, 7), p(4, -2), p(12, -2)],
    clear: [{ x0: 5.5, x1: 10.5, y0: -7, y1: -0.6 }],
  }),
];
