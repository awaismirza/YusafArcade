/** Shape Detective: flat shapes, 3D solids and the questions about them. Pure: no Phaser. */
import { int, pickOf, shuffled, withCorrect } from "./rng";
import type { RoundData, Rng } from "./types";

export type Pt = { x: number; y: number };

export function regular(n: number, r: number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
}

function star(r: number): Pt[] {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.42;
    return { x: Math.cos(a) * rad, y: Math.sin(a) * rad };
  });
}

/** How to draw a flat shape: a polygon, or one of the round outlines. */
export type FlatShape = { pts?: Pt[]; round?: "circle" | "oval" | "semicircle"; fact: string; sides: number };

const c = 22; // half the arm width of the cross
export const SHAPES: Record<string, FlatShape> = {
  Triangle: { pts: regular(3, 66), fact: "A triangle has 3 sides and 3 corners.", sides: 3 },
  Square: { pts: [{ x: -50, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 50 }, { x: -50, y: 50 }], fact: "A square has 4 equal sides.", sides: 4 },
  Rectangle: { pts: [{ x: -75, y: -42 }, { x: 75, y: -42 }, { x: 75, y: 42 }, { x: -75, y: 42 }], fact: "A rectangle has 4 sides and 4 square corners.", sides: 4 },
  Circle: { round: "circle", fact: "A circle is round with no corners and no straight sides.", sides: 0 },
  Oval: { round: "oval", fact: "An oval is like a stretched circle, the shape of an egg.", sides: 0 },
  Semicircle: { round: "semicircle", fact: "A semicircle is half a circle: one curved side and one straight side.", sides: 1 },
  Pentagon: { pts: regular(5, 62), fact: "A pentagon has 5 sides.", sides: 5 },
  Hexagon: { pts: regular(6, 62), fact: "A hexagon has 6 sides. Honeycomb cells are hexagons!", sides: 6 },
  Heptagon: { pts: regular(7, 62), fact: "A heptagon has 7 sides.", sides: 7 },
  Octagon: { pts: regular(8, 62), fact: "An octagon has 8 sides. A stop sign is an octagon!", sides: 8 },
  Nonagon: { pts: regular(9, 62), fact: "A nonagon has 9 sides.", sides: 9 },
  Decagon: { pts: regular(10, 62), fact: "A decagon has 10 sides.", sides: 10 },
  Star: { pts: star(66), fact: "This star has 10 sides and 10 corners.", sides: 10 },
  Rhombus: { pts: [{ x: 0, y: -62 }, { x: 48, y: 0 }, { x: 0, y: 62 }, { x: -48, y: 0 }], fact: "A rhombus has 4 equal sides, like a squashed square.", sides: 4 },
  Trapezoid: { pts: [{ x: -42, y: -40 }, { x: 42, y: -40 }, { x: 78, y: 40 }, { x: -78, y: 40 }], fact: "A trapezoid has 4 sides and exactly one pair of parallel sides.", sides: 4 },
  Parallelogram: { pts: [{ x: -34, y: -40 }, { x: 80, y: -40 }, { x: 34, y: 40 }, { x: -80, y: 40 }], fact: "A parallelogram has 4 sides, and opposite sides are parallel.", sides: 4 },
  Cross: {
    pts: [
      { x: -c, y: -62 }, { x: c, y: -62 }, { x: c, y: -c }, { x: 62, y: -c }, { x: 62, y: c }, { x: c, y: c },
      { x: c, y: 62 }, { x: -c, y: 62 }, { x: -c, y: c }, { x: -62, y: c }, { x: -62, y: -c }, { x: -c, y: -c },
    ],
    fact: "This cross has 12 sides and 12 corners.",
    sides: 12,
  },
};
export const SHAPE_NAMES_2D = Object.keys(SHAPES);

export const SOLIDS: Record<string, { faces: number; edges: number; vertices: number; fact: string }> = {
  Cube: { faces: 6, edges: 12, vertices: 8, fact: "A cube has 6 square faces, like a dice." },
  Cuboid: { faces: 6, edges: 12, vertices: 8, fact: "A cuboid is a box shape with 6 rectangle faces." },
  Pyramid: { faces: 5, edges: 8, vertices: 5, fact: "This pyramid has a square base and 4 triangle faces: 5 faces." },
  "Triangular prism": { faces: 5, edges: 9, vertices: 6, fact: "A triangular prism has 2 triangle ends and 3 rectangle sides." },
  Cylinder: { faces: 3, edges: 2, vertices: 0, fact: "A cylinder has 2 flat circle faces and 1 curved face, like a tin can." },
  Cone: { faces: 2, edges: 1, vertices: 1, fact: "A cone has a flat circle base, a curved face and 1 point, like an ice-cream cone." },
  Sphere: { faces: 1, edges: 0, vertices: 0, fact: "A sphere is perfectly round, like a ball. It has 1 curved face." },
};
const EASY_SOLIDS = ["Cube", "Sphere", "Cone", "Cylinder", "Pyramid"];
const EASY = ["Triangle", "Square", "Rectangle", "Circle", "Oval", "Semicircle", "Pentagon", "Hexagon", "Star"];
const HARD = ["Pentagon", "Hexagon", "Heptagon", "Octagon", "Nonagon", "Rhombus", "Trapezoid", "Parallelogram", "Decagon", "Cross"];

type Grid = { columns: number; rows: number; side: number; missingSide: boolean };
export type ShapeRound = RoundData & { drawing: { kind: "flat" | "solid"; name: string; grid?: Grid } };

function measuredRectangle(tier: 0 | 1, round: number, rng: Rng): ShapeRound {
  const columns = int(rng, 4, 7);
  const rows = int(rng, 2, columns - 1);
  const side = tier ? pickOf(rng, [2, 3, 5]) : 1;
  const width = columns * side;
  const height = rows * side;
  const perimeter = 2 * (width + height);
  const area = width * height;
  const missingSide = tier === 1 && round === 15;
  const boundary = round % 2 === 0;
  const answer = missingSide ? height : boundary ? perimeter : area;
  const prompt = missingSide ? `The perimeter is ${perimeter} cm. How tall is this rectangle?`
    : boundary ? "How many centimetres around the outside?" : "What area does the rectangle cover in cm²?";
  const explain = missingSide ? `Half the perimeter is ${perimeter / 2} cm. Take away the ${width} cm width to get ${height} cm.`
    : boundary ? `Trace all four edges: ${width} + ${height} + ${width} + ${height} = ${perimeter} cm.`
      : `Area counts square centimetres. ${width} cm across × ${height} cm tall = ${area} cm².`;
  const wrong = [area, perimeter, width + height, answer + side, answer + 2 * side, answer + 3 * side].map(String);
  return { prompt, explain, ...withCorrect(rng, String(answer), shuffled(rng, wrong)), cols: 4, w: 190, fontSize: 40,
    drawing: { kind: "flat", name: "Rectangle", grid: { columns, rows, side, missingSide } } };
}

export function shapeRound(tier: 0 | 1, rng: Rng, round = int(rng, 1, 15)): ShapeRound {
  if (round > 10) return measuredRectangle(tier, round, rng);
  if (round <= 5) {
    const solid = round % 2 === 0;
    const pool = solid ? (tier ? Object.keys(SOLIDS) : EASY_SOLIDS) : (tier ? HARD : EASY);
    const name = pickOf(rng, pool);
    // A square is also a rectangle. A rhombus is also a parallelogram and a cube is a cuboid.
    const includesShape: Record<string, string> = { Square: "Rectangle", Rhombus: "Parallelogram", Cube: "Cuboid", Circle: "Oval" };
    const o = withCorrect(rng, name, shuffled(rng, pool.filter(x => x !== includesShape[name])));
    return { prompt: solid ? "What is the name of this 3D shape?" : "What is the name of this shape?",
      ...o, explain: solid ? SOLIDS[name].fact : SHAPES[name].fact, cols: 2, w: 340, fontSize: 30, drawing: { kind: solid ? "solid" : "flat", name } };
  }
  if (round % 2 === 0 && tier === 1) {
    const name = pickOf(rng, ["Cube", "Cuboid", "Triangular prism", "Pyramid"]);
    const feature = round === 6 ? "faces" : round === 8 ? "edges" : "vertices";
    const count = SOLIDS[name][feature];
    const guide = feature === "faces" ? SOLIDS[name].fact : feature === "edges"
      ? (name === "Pyramid" ? "Count 4 edges around the base and 4 up to the tip." : name === "Triangular prism" ? "Each triangle has 3 edges. Three more join the ends." : "Count 4 edges on top, 4 underneath and 4 joining them.")
      : (name === "Pyramid" ? "The four corners of the base and the tip make five vertices." : name === "Triangular prism" ? "Each triangular end has 3 corners. Count both ends." : "Count 4 corners on top and 4 underneath.");
    return { prompt: `How many ${feature} does this ${name.toLowerCase()} have?`,
      ...withCorrect(rng, String(count), shuffled(rng, [count - 2, count - 1, count + 1, count + 2]).map(String)),
      explain: guide, cols: 4, w: 190, fontSize: 40, drawing: { kind: "solid", name } };
  }
  const name = pickOf(rng, tier ? ["Pentagon", "Hexagon", "Heptagon", "Octagon", "Nonagon", "Decagon"] : ["Triangle", "Square", "Rectangle", "Pentagon", "Hexagon"]);
  const n = SHAPES[name].sides;
  const corners = round % 2 === 0;
  return { prompt: corners ? "How many corners does this shape have?" : "How many sides does this shape have?",
    ...withCorrect(rng, String(n), shuffled(rng, [n - 2, n - 1, n + 1, n + 2]).map(String)),
    explain: `Trace once around the ${name.toLowerCase()}. Its ${n} straight sides meet at ${n} corners.`,
    cols: 4, w: 190, fontSize: 40, drawing: { kind: "flat", name } };
}
