import { int, pickOf } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export interface AngleTask {
  prompt: string;
  /** Degrees, measured anticlockwise from the fixed ray, 1 to 359. */
  target: number;
  tolerance: number;
  /** Spacing in degrees of the faint guide ticks; 0 for none. */
  guide: number;
  why: string;
}

/** How far the shot is from the target, from -180 to 180. Positive means the angle is too big. */
export const offBy = (angle: number, t: AngleTask): number => ((angle - t.target + 540) % 360) - 180;
export const hits = (angle: number, t: AngleTask): boolean => Math.abs(offBy(angle, t)) <= t.tolerance;

const kind = (a: number): string => a < 90 ? "acute (less than 90°)" : a === 90 ? "a right angle" : a < 180 ? "obtuse (between 90° and 180°)" : a === 180 ? "a straight line" : "reflex (more than 180°)";
const stepped = (rng: Rng, from: number, to: number, step: number, skip: number): number => {
  const all: number[] = [];
  for (let a = from; a <= to; a += step) if (a % skip) all.push(a);
  return pickOf(rng, all);
};

export function makeAngle(tier: Tier, round: number, rng: Rng): AngleTask {
  const plain = (target: number, guide: number): AngleTask => ({ prompt: `Make an angle of ${target}°`, target, tolerance: tier ? 4 : 8, guide, why: `${target}° is ${kind(target)}.` });
  const task = (prompt: string, target: number, why: string, guide = 0): AngleTask => ({ prompt, target, tolerance: tier ? 4 : 8, guide, why });
  if (tier === 0) {
    switch (round) {
      case 0: return task("Make a RIGHT ANGLE", 90, "A right angle is a square corner: 90°, a quarter turn.", 90);
      case 1: return rng() < 0.5
        ? task("Make HALF of a right angle", 45, "Half of 90° is 45°.", 45)
        : { ...plain(135, 45), why: "135° is a right angle plus half of one: 90° + 45°." };
      case 2: return plain(pickOf(rng, [30, 60, 120, 150]), 30);
      case 3: return pickOf(rng, [
        task("Turn the arrow HALF a full turn", 180, "A full turn is 360°, so half a turn is 180°: a straight line.", 90),
        task("Turn the arrow THREE quarter turns", 270, "Each quarter turn is 90°. 3 × 90° = 270°.", 90),
      ]);
      case 4: return plain(stepped(rng, 30, 330, 30, 90), 30);
      case 5: {
        const a = stepped(rng, 15, 165, 30, 45);
        return task(`Make an angle of ${a}°`, a, `${a}° is halfway between ${a - 15}° and ${a + 15}°.`, 30);
      }
      case 6: return plain(stepped(rng, 20, 170, 10, 30), 90);
      default: return plain(stepped(rng, 195, 345, 30, 90), 45);
    }
  }
  switch (round) {
    case 0: return plain(stepped(rng, 20, 170, 5, 45), 90);
    case 1: return plain(int(rng, 95, 175), 0);
    case 2: return plain(int(rng, 190, 345), 0);
    case 3: {
      const a = int(rng, 35, 80), b = int(rng, 30, 70);
      return task(`A triangle has angles of ${a}° and ${b}°.\nMake its missing angle.`, 180 - a - b, `Angles in a triangle add to 180°. 180 − ${a} − ${b} = ${180 - a - b}°.`);
    }
    case 4: {
      const a = int(rng, 60, 140), b = int(rng, 60, 140);
      return task(`Three angles meet at a point.\nTwo are ${a}° and ${b}°. Make the third.`, 360 - a - b, `Angles around a point add to 360°. 360 − ${a} − ${b} = ${360 - a - b}°.`);
    }
    case 5: {
      const [n, d] = pickOf(rng, [[1, 3], [2, 3], [3, 8], [5, 8], [5, 6], [1, 5], [2, 5], [7, 12]]);
      return task(`Turn the arrow ${n}/${d} of a full turn`, 360 * n / d, `A full turn is 360°. 360 ÷ ${d} = ${360 / d}, and ${n} × ${360 / d} = ${360 * n / d}°.`);
    }
    case 6: {
      const a = int(rng, 70, 110), b = int(rng, 70, 110), c = int(rng, 70, 110);
      return task(`A four-sided shape has angles of\n${a}°, ${b}° and ${c}°. Make the fourth.`, 360 - a - b - c, `Angles in a quadrilateral add to 360°. 360 − ${a} − ${b} − ${c} = ${360 - a - b - c}°.`);
    }
    default: {
      const pick = int(rng, 0, 2);
      if (pick === 0) {
        const top = 2 * int(rng, 10, 50);
        return task(`An isosceles triangle has a top angle\nof ${top}°. Make one of its two equal angles.`, (180 - top) / 2, `180 − ${top} = ${180 - top}, shared equally: ${180 - top} ÷ 2 = ${(180 - top) / 2}°.`);
      }
      if (pick === 1) {
        const a = int(rng, 35, 75), b = int(rng, 40, 80);
        return task(`A triangle has angles of ${a}° and ${b}°.\nMake the OUTSIDE angle at its third corner.`, a + b, `Third angle: 180 − ${a} − ${b} = ${180 - a - b}°. Outside angle on the straight line: 180 − ${180 - a - b} = ${a + b}°.`);
      }
      const a = int(rng, 35, 80), b = int(rng, 30, 70);
      return task(`A triangle has angles of ${a}° and ${b}°.\nMake the REFLEX angle around its third corner.`, 180 + a + b, `Third angle: 180 − ${a} − ${b} = ${180 - a - b}°. Reflex angle: 360 − ${180 - a - b} = ${180 + a + b}°.`);
    }
  }
}
