/** Fraction Pizza questions. Pure: no Phaser. */
import { int, pickOf, shuffled, withCorrect } from "./rng";
import type { RoundData, Rng } from "./types";

type SliceBar = { filled: number; total: number; label: string };
type FractionRound = RoundData & { bars?: SliceBar[] };
const bar = (filled: number, total: number): SliceBar => ({ filled, total, label: `${filled}/${total}` });

export const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const equal = (a: [number, number], b: [number, number]): boolean => a[0] * b[1] === b[0] * a[1];
const parse = (s: string): [number, number] => s.split("/").map(Number) as [number, number];

/** Wrong fraction answers: keeps only fractions whose value differs from the answer's. */
function wrongFractions(answer: string, candidates: string[]): string[] {
  const a = parse(answer);
  return [...new Set(candidates)].filter((c) => {
    const f = parse(c);
    return f[0] > 0 && f[1] > 0 && !equal(f, a);
  });
}

function nameShaded(tier: 0 | 1, rng: Rng): FractionRound {
  const n = tier === 0 ? pickOf(rng, [2, 3, 4, 5, 6, 8]) : pickOf(rng, [5, 6, 8, 9, 10, 12]);
  const k = int(rng, 1, n - 1);
  const wrong = [`${Math.min(n - 1, k + 1)}/${n}`, `${Math.max(1, k - 1)}/${n}`, `${n - k}/${n}`, `${k}/${n + 1}`, `${k}/${Math.max(2, n - 1)}`, `${k}/${n + 2}`, `${k + 1}/${n + 1}`, ...Array.from({ length: n - 1 }, (_, j) => `${j + 1}/${n}`)];
  const o = withCorrect(rng, `${k}/${n}`, shuffled(rng, wrongFractions(`${k}/${n}`, wrong)));
  return { prompt: "What fraction of the pizza is orange?", visual: { kind: "pizza", k, n }, ...o, explain: `${k} of the ${n} equal slices are orange, so the fraction is ${k}/${n}.`, cols: 4, w: 190, fontSize: 38 };
}

function equivalent(rng: Rng): FractionRound {
  const base = pickOf<[number, number]>(rng, [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5]]);
  const m = pickOf(rng, [2, 3, 4]);
  const right = `${base[0] * m}/${base[1] * m}`;
  const wrong: string[] = [];
  for (let guard = 0; wrong.length < 6 && guard < 60; guard++) {
    const d = int(rng, 2, 12);
    const nn = int(rng, 1, d - 1);
    if (nn * base[1] !== d * base[0]) wrong.push(`${nn}/${d}`);
  }
  const o = withCorrect(rng, right, [...wrong, ...wrongFractions(right, ["1/7", "2/7", "3/7", "4/7"])]);
  return { prompt: `Which fraction is equal to ${base[0]}/${base[1]}?`, bars: [bar(...base)], ...o, explain: `Multiply the top and bottom of ${base[0]}/${base[1]} by ${m} to get ${right}.`, cols: 4, w: 190, fontSize: 38 };
}

function bigger(rng: Rng): FractionRound {
  let a: [number, number] = [1, 2];
  let b: [number, number] = [1, 3];
  for (let guard = 0; guard < 80; guard++) {
    const d1 = int(rng, 2, 10);
    const d2 = int(rng, 2, 10);
    const first: [number, number] = [int(rng, 1, d1 - 1), d1];
    const second: [number, number] = [int(rng, 1, d2 - 1), d2];
    if (!equal(first, second) && gcd(...first) === 1 && gcd(...second) === 1) {
      a = first;
      b = second;
      break;
    }
  }
  const fa = `${a[0]}/${a[1]}`;
  const fb = `${b[0]}/${b[1]}`;
  const big = a[0] * b[1] > b[0] * a[1] ? fa : fb;
  const options = [fa, fb];
  return {
    prompt: "Which fraction is bigger?",
    bars: [bar(...a), bar(...b)],
    options,
    correct: options.indexOf(big),
    explain: `${big} is bigger. Both bars are one pizza long. The filled part of ${big} reaches farther.`,
    cols: 2,
    w: 260,
    fontSize: 40,
  };
}

function addSame(tier: 0 | 1, rng: Rng): FractionRound {
  const n = tier === 0 ? pickOf(rng, [4, 5, 6, 8, 10]) : pickOf(rng, [3, 4, 5, 6, 7, 8, 9]);
  let a = 1;
  let b = 1;
  for (let guard = 0; guard < 50; guard++) {
    a = int(rng, 1, n - 1);
    b = int(rng, 1, n - 1);
    if (tier === 0 ? a + b < n : a + b <= n + 3) break;
  }
  if (tier === 0 && a + b >= n) {
    a = 1;
    b = 1;
  }
  const answer = `${a + b}/${n}`;
  const wrong = wrongFractions(answer, [`${a + b}/${n + n}`, `${a + b + 1}/${n}`, `${Math.max(1, a + b - 1)}/${n}`, `${a * b}/${n}`, `${a + b}/${n + 1}`, `${a + b + 2}/${n}`]);
  const o = withCorrect(rng, answer, shuffled(rng, wrong));
  return { prompt: `What is ${a}/${n} + ${b}/${n}?`, bars: [bar(a, n), bar(b, n)], ...o, explain: `The bottoms match, so add the tops: ${a} + ${b} = ${a + b}. The answer is ${answer}.`, cols: 4, w: 190, fontSize: 38 };
}

const SIMPLE: [number, number][] = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [1, 6], [5, 6], [3, 8], [1, 5], [4, 5]];

function simplify(rng: Rng): FractionRound {
  const [p, q] = pickOf(rng, SIMPLE);
  const m = int(rng, 2, 4);
  const answer = `${p}/${q}`;
  const wrong = wrongFractions(answer, [...shuffled(rng, SIMPLE).map(([x, y]) => `${x}/${y}`), `${p * m}/${q}`, `${p}/${q * m}`]);
  const o = withCorrect(rng, answer, wrong);
  return { prompt: `What is ${p * m}/${q * m} in its simplest form?`, bars: [bar(p * m, q * m)], ...o, explain: `Divide the top and bottom of ${p * m}/${q * m} by ${m} to get ${answer}.`, cols: 4, w: 190, fontSize: 38 };
}

function ofNumber(tier: 0 | 1, rng: Rng): FractionRound {
  const d = pickOf(rng, tier === 0 ? [2, 3, 4, 5] : [3, 4, 5, 6, 8]);
  const k = tier === 0 ? 1 : int(rng, 1, d - 1);
  const n = d * int(rng, 2, tier === 0 ? 10 : 12);
  const answer = (n / d) * k;
  const wrong = [answer + 1, answer - 1, answer + (n / d), n - answer, n / d + k, answer * 2].filter((v) => v > 0 && v !== answer).map(String);
  const o = withCorrect(rng, String(answer), shuffled(rng, wrong));
  return { prompt: `What is ${k}/${d} of ${n}?`, visual: { kind: "text", text: `${k}/${d} of ${n} = ?` }, ...o, explain: `${n} ÷ ${d} = ${n / d}${k > 1 ? `, and ${n / d} × ${k} = ${answer}` : ""}. So ${k}/${d} of ${n} is ${answer}.`, cols: 4, w: 190, fontSize: 40 };
}

function kitchen(tier: 0 | 1, round: number, rng: Rng): FractionRound {
  const n = pickOf(rng, [4, 6, 8, 10, 12]);
  const half = n / 2;
  const slices = int(rng, 1, half - 1);
  const combine = tier === 1 && round % 2 === 1;
  const served = combine ? half + slices : slices;
  const leftover = !combine && round % 2 === 0;
  const result = leftover ? n - served : combine ? served : half - slices;
  const answer = `${result}/${n}`;
  const wrong = wrongFractions(answer, Array.from({ length: n + 1 }, (_, i) => `${i + 1}/${n}`));
  let prompt = "How much more pizza makes half a pizza?";
  let explain = `Half is ${half}/${n}. Count from ${slices} slices to ${half} slices. You need ${answer} more.`;
  if (combine) {
    prompt = `Two orders are 1/2 and ${slices}/${n}. How much altogether?`;
    explain = `Cut the half into ${half} slices of size 1/${n}. Add ${slices} more slices to get ${answer}.`;
  } else if (leftover) {
    prompt = "The orange slices were served. What fraction is left?";
    explain = `One whole has ${n} slices. Taking away ${served} leaves ${result}, so ${answer} is left.`;
  }
  return {
    prompt, explain, ...withCorrect(rng, answer, shuffled(rng, wrong)),
    bars: combine ? [bar(1, 2), bar(slices, n)] : undefined,
    visual: { kind: "pizza", k: served, n }, cols: 4, w: 190, fontSize: 38,
  };
}

export function fractionRound(tier: 0 | 1, rng: Rng, round = int(rng, 1, 15)): FractionRound {
  if (round <= 5) return tier && round % 2 === 0 ? equivalent(rng) : nameShaded(tier, rng);
  if (round <= 10) {
    if (tier && round === 7) return bigger(rng);
    if (tier && round === 9) return simplify(rng);
    return round % 2 === 0 ? addSame(tier, rng) : ofNumber(tier, rng);
  }
  if (round === 15) return ofNumber(tier, rng);
  return kitchen(tier, round, rng);
}
