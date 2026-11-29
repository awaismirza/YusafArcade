/** Math Rocket questions, including short word problems. Pure: no Phaser. */
import { int, pickOf } from "./rng";
import type { Rng } from "./types";

export type Q = { text: string; answer: number; explain: string; model?: string[] };

/** A short word problem for levels 2 to 6. Answers are whole numbers from 1 to 200. */
export function wordProblem(level: number, rng: Rng): Q {
  const kind = pickOf(rng, ["change", "groups", "share", "minutes", "perimeter"] as const);
  const big = level >= 4;
  switch (kind) {
    case "change": {
      const pay = pickOf(rng, big ? [50, 100] : [20, 50]);
      const cost = int(rng, 5, pay - 1);
      return { text: `You pay ${pay} for a ${cost} toy. How much change?`, answer: pay - cost, explain: `Take the cost from your payment: ${pay} − ${cost} = ${pay - cost}.` };
    }
    case "groups": {
      const [box, thing] = pickOf(rng, [["bags", "apples"], ["boxes", "crayons"], ["nests", "eggs"], ["teams", "players"], ["packs", "cards"]]);
      const a = int(rng, 2, big ? 9 : 5);
      const b = int(rng, 2, big ? 12 : 6);
      return { text: `${a} ${box} with ${b} ${thing} each. How many ${thing}?`, answer: a * b, explain: `${a} groups of ${b} make ${a * b}.` };
    }
    case "share": {
      const thing = pickOf(rng, ["sweets", "stickers", "marbles", "biscuits"]);
      const friends = int(rng, 2, big ? 9 : 5);
      const each = int(rng, 2, big ? 12 : 6);
      return { text: `${friends * each} ${thing} shared equally by ${friends} friends. How many each?`, answer: each, explain: `Share ${friends * each} equally: ${friends * each} ÷ ${friends} = ${each}.` };
    }
    case "minutes": {
      const h = int(rng, 2, 3);
      return { text: `How many minutes are in ${h} hours?`, answer: h * 60, explain: `Each hour holds 60 minutes. ${h} × 60 = ${h * 60}.` };
    }
    default: {
      const s = int(rng, 2, big ? 20 : 10);
      return { text: `A square has sides of ${s}. What is its perimeter?`, answer: s * 4, explain: `All four sides are ${s} long. 4 × ${s} = ${s * 4}.` };
    }
  }
}

function sum(level: number, rng: Rng): Q {
  switch (level) {
    case 1: {
      const a = int(rng, 2, 12);
      const b = int(rng, 2, 12);
      return rng() < 0.5 ? { text: `${a} + ${b} = ?`, answer: a + b, explain: `Start at ${a} and count on ${b} to reach ${a + b}.` } : { text: `${a + b} − ${a} = ?`, answer: b, explain: `Count up from ${a} to ${a + b}. The difference is ${b}.` };
    }
    case 2: {
      if (rng() < 0.5) {
        const a = int(rng, 12, 80);
        const b = int(rng, 11, 99 - a);
        return { text: `${a} + ${b} = ?`, answer: a + b, explain: `Start at ${a} and count on ${b} to reach ${a + b}.` };
      }
      const a = int(rng, 30, 99);
      const b = int(rng, 11, a - 1);
      return { text: `${a} − ${b} = ?`, answer: a - b, explain: `You can check by adding back: ${a - b} + ${b} = ${a}.` };
    }
    case 3: {
      const a = int(rng, 2, 10);
      const b = int(rng, 2, 10);
      return { text: `${a} × ${b} = ?`, answer: a * b, explain: `${a} groups of ${b} make ${a * b}.` };
    }
    case 4: {
      if (rng() < 0.5) {
        const b = int(rng, 2, 10);
        const q = int(rng, 2, 10);
        return { text: `${b * q} ÷ ${b} = ?`, answer: q, explain: `Check with multiplication: ${b} groups of ${q} make ${b * q}.` };
      }
      const a = int(rng, 6, 12);
      const b = int(rng, 6, 12);
      return { text: `${a} × ${b} = ?`, answer: a * b, explain: `${a} groups of ${b} make ${a * b}.` };
    }
    case 5: {
      if (rng() < 0.5) {
        const x = int(rng, 5, 60);
        const a = int(rng, 5, 40);
        return { text: `□ + ${a} = ${x + a}`, answer: x, explain: `Undo the addition: ${x + a} − ${a} = ${x}.` };
      }
      const a = int(rng, 2, 9);
      const x = int(rng, 2, 10);
      return { text: `${a} × □ = ${a * x}`, answer: x, explain: `Undo the multiplication: ${a * x} ÷ ${a} = ${x}.` };
    }
    default: {
      const a = int(rng, 2, 20);
      const b = int(rng, 2, 9);
      const c = int(rng, 2, 9);
      return rng() < 0.5 ? { text: `${a} + ${b} × ${c} = ?`, answer: a + b * c, explain: `Multiply first: ${b} × ${c} = ${b * c}. Add ${a} to make ${a + b * c}.` } : { text: `(${a} + ${b}) × ${c} = ?`, answer: (a + b) * c, explain: `Brackets first: ${a} + ${b} = ${a + b}. Multiply by ${c} to make ${(a + b) * c}.` };
    }
  }
}

/** A question for a level from 1 to 6: from level 2, about one in three is a word problem. */
export function mathQuestion(level: number, rng: Rng): Q {
  if (level >= 2 && rng() < 0.3) return wordProblem(level, rng);
  return sum(level, rng);
}

/** Every third successful launch asks the pilot to apply the current maths to a supply job. */
export function supplyMission(stop: number, tier: 0 | 1, rng: Rng): Q {
  const groups = int(rng, 2, tier ? 9 : 5);
  const units = int(rng, 3, tier ? 12 : 6);
  const spare = int(rng, 2, tier ? 12 : 5);
  const total = groups * units;
  switch (stop) {
    case 1:
      return { text: "How many fuel cells are packed?", model: [`${groups} full cases`, "10 cells per case", `${spare} loose cells`],
        answer: groups * 10 + spare, explain: `${groups} tens make ${groups * 10} cells. Add the ${spare} loose ones to get ${groups * 10 + spare}.` };
    case 2:
      return { text: "Pack every pod equally. How many cells per pod?", model: [`${total} cells`, `${groups} pods`],
        answer: units, explain: `Share ${total} among ${groups} pods: ${total} ÷ ${groups} = ${units} each.` };
    case 3:
      return { text: "How many cells are left after takeoff?", model: [`${total + spare} cells loaded`, `${groups} engines`, `${units} per engine`],
        answer: spare, explain: `The engines use ${groups} × ${units} = ${total}. Take that from ${total + spare} to leave ${spare}.` };
    case 4:
      return { text: "How far is the whole route?", model: [`${groups} short legs`, `${units} km each`, `Final leg: ${spare} km`],
        answer: total + spare, explain: `The short legs cover ${groups} × ${units} = ${total} km. Add ${spare} km for ${total + spare} km.` };
    default:
      return { text: "How far do we fly to the Moon and back?", model: [`Base → Relay: ${units} km`, `Relay → Moon: ${spare} km`],
        answer: (units + spare) * 2, explain: `One way is ${units} + ${spare} = ${units + spare} km. Double it for the return trip: ${2 * (units + spare)} km.` };
  }
}
