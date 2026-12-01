/**
 * Turbo Karts tracks: closed centre lines (smooth curves through control points). Pure: no three.js, no DOM.
 * Coordinates are on the ground plane: x to the right, z towards the viewer.
 */

export type Mover = { at: number; amp: number; period: number; phase?: number };

export type TrackDef = {
  name: string;
  icon: string;
  theme: "grass" | "desert" | "snow" | "city" | "jungle" | "candy" | "lava" | "space";
  /** 1 (gentle) to 5 (expert): shown as stars on the track picker. */
  difficulty: number;
  width: number;
  /** Control points of the centre line, in driving order. */
  points: [number, number][];
  /** Boost pads and item-box rows, as fractions of a lap (0..1). */
  boosts: number[];
  items: number[];
  /** Oil patches: [lap fraction, lane] with lane in -0.5..0.5 of the road width. Karts lose grip for a moment. */
  oil?: [number, number][];
  /** Icy stretches as [from, to] lap fractions: karts slide wide. */
  ice?: [number, number][];
  /** Ramps (lap fractions). Fast karts fly over the slow pit behind the ramp; slow karts plough through it. */
  jumps?: number[];
  /** Obstacles that slide from side to side across the road. amp is a fraction of the road width. */
  movers?: Mover[];
};

export type Track = TrackDef & {
  /** Evenly spaced samples along the centre line. */
  xs: Float64Array;
  zs: Float64Array;
  /** Unit direction of travel at each sample. */
  dx: Float64Array;
  dz: Float64Array;
  /** Distance along the line at each sample, and the full lap length. */
  s: Float64Array;
  length: number;
  n: number;
};

/** Length of the slow pit behind every ramp, and where it starts. */
export const PIT = { from: 2, to: 13 };

export const TRACKS: TrackDef[] = [
  {
    name: "Sunny Circuit",
    icon: "🌳",
    theme: "grass",
    difficulty: 1,
    width: 9.5,
    points: [[0, 30], [-30, 28], [-48, 12], [-46, -14], [-26, -30], [-4, -22], [8, -6], [26, -18], [44, -24], [56, -6], [50, 20], [26, 32]],
    boosts: [0.08, 0.55],
    items: [0.2, 0.7],
  },
  {
    name: "Jungle Jumble",
    icon: "🌴",
    theme: "jungle",
    difficulty: 2,
    width: 9,
    points: [[0, 34], [-28, 36], [-50, 24], [-56, 2], [-44, -20], [-22, -18], [-10, -34], [14, -38], [34, -26], [30, -6], [46, 8], [54, 26], [36, 38], [16, 30]],
    boosts: [0.07, 0.5],
    items: [0.18, 0.62],
    jumps: [0.71],
    movers: [{ at: 0.44, amp: 0.3, period: 3.2 }],
  },
  {
    name: "Desert Dash",
    icon: "🌵",
    theme: "desert",
    difficulty: 2,
    width: 8.5,
    points: [[0, 34], [-36, 34], [-56, 18], [-52, -6], [-30, -8], [-18, -28], [6, -40], [30, -30], [36, -8], [22, 4], [44, 14], [52, 30], [30, 40]],
    boosts: [0.05, 0.45, 0.8],
    items: [0.25, 0.62],
    oil: [[0.14, -0.2], [0.34, 0.22], [0.71, 0]],
  },
  {
    name: "Snowy Peaks",
    icon: "❄️",
    theme: "snow",
    difficulty: 3,
    width: 9,
    points: [[0, 26], [-34, 30], [-50, 8], [-38, -18], [-12, -14], [0, -34], [26, -40], [48, -22], [44, 0], [22, 2], [14, 14], [34, 22], [22, 36]],
    boosts: [0.15, 0.6],
    items: [0.33, 0.85],
    ice: [[0.2, 0.3], [0.52, 0.6]],
    jumps: [0.035],
  },
  {
    name: "Midnight Marina",
    icon: "🌃",
    theme: "city",
    difficulty: 3,
    width: 9,
    points: [[0, 32], [-35, 32], [-51, 18], [-51, -14], [-34, -30], [-12, -30], [-2, -10], [15, -10], [22, -32], [45, -32], [55, -12], [43, 6], [49, 24], [30, 34]],
    boosts: [0.06, 0.4, 0.73],
    items: [0.22, 0.55, 0.88],
    oil: [[0.3, 0.2], [0.68, -0.2]],
    movers: [{ at: 0.14, amp: 0.3, period: 2.8 }, { at: 0.62, amp: 0.3, period: 2.4, phase: 0.5 }],
  },
  {
    name: "Candy Canyon",
    icon: "🍭",
    theme: "candy",
    difficulty: 4,
    width: 8.5,
    points: [[0, 30], [-24, 34], [-46, 26], [-54, 6], [-40, -10], [-48, -28], [-28, -38], [-8, -28], [6, -12], [24, -30], [46, -34], [56, -16], [44, 2], [52, 22], [34, 36], [14, 26]],
    boosts: [0.12, 0.56, 0.84],
    items: [0.2, 0.62, 0.9],
    oil: [[0.24, 0], [0.68, -0.22], [0.7, 0.22]],
    jumps: [0.05, 0.42],
    movers: [{ at: 0.35, amp: 0.3, period: 2.2 }],
  },
  {
    name: "Volcano Valley",
    icon: "🌋",
    theme: "lava",
    difficulty: 4,
    width: 8.5,
    points: [[0, 36], [-30, 36], [-54, 26], [-58, 0], [-44, -24], [-20, -36], [0, -22], [-14, -4], [4, 10], [24, -2], [20, -26], [40, -38], [58, -22], [54, 4], [40, 22], [22, 38]],
    boosts: [0.05, 0.33, 0.74],
    items: [0.12, 0.45, 0.66],
    oil: [[0.4, 0.2], [0.55, -0.15]],
    jumps: [0.2, 0.82],
    movers: [{ at: 0.28, amp: 0.3, period: 2.6 }, { at: 0.9, amp: 0.3, period: 2 }],
  },
  {
    name: "Starlight Loop",
    icon: "🌌",
    theme: "space",
    difficulty: 5,
    width: 7.5,
    points: [[0, 38], [-34, 38], [-56, 22], [-56, -8], [-40, -30], [-14, -36], [4, -22], [-8, -6], [-28, -4], [-30, 12], [-8, 18], [14, 8], [22, -14], [36, -34], [54, -24], [56, 2], [44, 24], [24, 36]],
    boosts: [0.04, 0.3, 0.57, 0.8],
    items: [0.1, 0.4, 0.7],
    oil: [[0.17, 0.2], [0.48, -0.2], [0.75, 0]],
    ice: [[0.33, 0.39], [0.6, 0.66]],
    jumps: [0.24, 0.9],
    movers: [{ at: 0.135, amp: 0.3, period: 2.2 }, { at: 0.53, amp: 0.3, period: 1.9, phase: 0.3 }, { at: 0.84, amp: 0.3, period: 2.4 }],
  },
];

export type Cup = { name: string; icon: string; difficulty: number; tracks: number[] };
/** A cup is four races; points per finishing place decide the trophy. */
export const CUPS: Cup[] = [
  { name: "Sprout Cup", icon: "🌱", difficulty: 2, tracks: [0, 1, 2, 3] },
  { name: "Thunder Cup", icon: "⚡", difficulty: 4, tracks: [4, 5, 6, 7] },
];
export const CUP_POINTS = [10, 7, 4, 2];

/** Kart ids in cup order: most points first; equal points keep the lower id first. */
export const cupOrder = (points: number[]): number[] => points.map((_, id) => id).sort((a, b) => points[b] - points[a] || a - b);

/** Signed distance along the lap from the lap fraction f to the distance s (negative = still ahead). */
export const along = (t: Track, s: number, f: number): number => ((((s - f * t.length) % t.length) + t.length * 1.5) % t.length) - t.length / 2;

/** Sideways offset of a moving obstacle at a race time. */
export const moverSide = (t: Track, m: Mover, time: number): number => m.amp * t.width * Math.sin(Math.PI * 2 * (time / m.period + (m.phase ?? 0)));

/** Point on a closed Catmull-Rom curve through pts, segment i, 0 <= t < 1. */
function catmull(pts: [number, number][], i: number, t: number): [number, number] {
  const n = pts.length;
  const p0 = pts[(i - 1 + n) % n];
  const p1 = pts[i % n];
  const p2 = pts[(i + 1) % n];
  const p3 = pts[(i + 2) % n];
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

/** Samples a track every ~1 unit along its centre line. */
export const TRACK_SCALE = 1.6;

export function buildTrack(def: TrackDef): Track {
  const fine: [number, number][] = [];
  const per = 60;
  const pts = def.points.map(([x, z]) => [x * TRACK_SCALE, z * TRACK_SCALE] as [number, number]);
  for (let i = 0; i < pts.length; i++) for (let k = 0; k < per; k++) fine.push(catmull(pts, i, k / per));
  const cum = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1];
    const b = fine[i % fine.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[fine.length];
  const n = Math.round(length);
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  const s = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = (i / n) * length;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const a = fine[j];
    const b = fine[(j + 1) % fine.length];
    xs[i] = a[0] + (b[0] - a[0]) * f;
    zs[i] = a[1] + (b[1] - a[1]) * f;
    s[i] = target;
  }
  const dx = new Float64Array(n);
  const dz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const nx = xs[(i + 1) % n] - xs[(i - 1 + n) % n];
    const nz = zs[(i + 1) % n] - zs[(i - 1 + n) % n];
    const l = Math.hypot(nx, nz) || 1;
    dx[i] = nx / l;
    dz[i] = nz / l;
  }
  return { ...def, xs, zs, dx, dz, s, length, n };
}

/**
 * Where a point is relative to the track: the nearest sample, distance along the lap, and the signed sideways
 * offset (positive to the right of the driving direction). Pass the previous index as a hint to search nearby.
 */
export function locate(t: Track, x: number, z: number, hint = -1): { i: number; s: number; side: number } {
  let best = 0;
  let bd = Infinity;
  const scan = (from: number, to: number): void => {
    for (let k = from; k <= to; k++) {
      const i = ((k % t.n) + t.n) % t.n;
      const d = (t.xs[i] - x) ** 2 + (t.zs[i] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  };
  if (hint >= 0) {
    scan(hint - 25, hint + 25);
    if (bd > (t.width * 1.5) ** 2) scan(0, t.n - 1);
  } else scan(0, t.n - 1);
  // right-hand normal of (dx, dz) on the ground plane is (-dz, dx)
  const side = (x - t.xs[best]) * -t.dz[best] + (z - t.zs[best]) * t.dx[best];
  return { i: best, s: t.s[best], side };
}

/** Sample index at a distance along the lap. */
export const indexAt = (t: Track, dist: number): number => ((Math.round((dist / t.length) * t.n) % t.n) + t.n) % t.n;

/**
 * Lap counting from successive positions along the lap: crossing the line forwards adds a lap, backwards takes
 * one off. Returns the new lap number.
 */
export function updateLap(lap: number, prevS: number, s: number, length: number): number {
  const d = s - prevS;
  if (d < -length / 2) return lap + 1;
  if (d > length / 2) return lap - 1;
  return lap;
}
