export type Point = { x: number; z: number };
type Blueprint = { name: string; par: number; rows: string[] };

// F is a forward-slash mirror and B is a backslash mirror in its starting position.
// Lowercase f and b are geared mirrors: turning one turns every geared mirror on the plate.
export const BOARDS: Blueprint[] = [
  { name: "First light", par: 1, rows: ["..F.*G", "......", "S.B..."] },
  { name: "Copper bend", par: 2, rows: ["S.*.F..", ".G..*..", ".*.#...", ".F..F.."] },
  { name: "Double refraction", par: 3, rows: ["..B*.F.", ".#...*.", "S.B.#..", ".F...BG"] },
  { name: "Switchback", par: 4, rows: ["S..*..F", "B.B.#.*", "*.*....", ".#F.*.B", "G...F.."] },
  { name: "Glass spiral", par: 5, rows: [".B.*.F.", ".*G.F..", ".*..*..", ".F.*B*.", "S.*..F."] },
  { name: "Prism engine", par: 6, rows: ["..B*F..", "#.*.*#.", "S..*..F", ".G.*B.*", "..F..*B"] },
  { name: "Seven turns", par: 7, rows: ["..G.F..", "#.B.*.F", "S.B***B", "..F*B##", "......."] },
  { name: "Geared trio", par: 6, rows: ["..#G....", ".B.**F..", "S**F*Bf.", ".f*B....", "#b...#.."] },
  { name: "Long gallery", par: 7, rows: ["..B*..F.", "F....B.G", "S*B#.*..", "B.**.B..", "B..**.B#", "..#..#.."] },
  { name: "Clockwork", par: 6, rows: ["...fF.#.", "#B.*B..#", "....f...", "S.**.*b.", "...F*..G", ".F.*.*B#"] },
  { name: "Grand lattice", par: 6, rows: ["S*.F.#.##", ".b.*..B.#", "b*.*.**G.", "F*...F...", "...*.....", "..fF.B..b"] },
  { name: "Master foundry", par: 5, rows: ["....f#...", "F.*.*...F", "F.*...*F.", "S**.bG*.F", "f..#F.*B.", ".##b....#"] },
];

export function readBoard(level: Blueprint) {
  const mirrors: (Point & { slash: boolean; geared: boolean })[] = [];
  const crystals: Point[] = [];
  let source: Point = { x: 0, z: 0 }, goal: Point = { x: 0, z: 0 };
  level.rows.forEach((row, z) => [...row].forEach((tile, x) => {
    if (tile === "S") source = { x, z };
    if (tile === "G") goal = { x, z };
    if (tile === "*") crystals.push({ x, z });
    if ("FBfb".includes(tile)) mirrors.push({ x, z, slash: tile === "F" || tile === "f", geared: tile === "f" || tile === "b" });
  }));
  return { ...level, width: level.rows[0].length, height: level.rows.length, mirrors, crystals, source, goal };
}
export type Board = ReturnType<typeof readBoard>;

/** The mirrors that turn when mirror i is tapped, as a bit mask. */
export function tapMask(board: Board, i: number): number {
  if (!board.mirrors[i].geared) return 1 << i;
  return board.mirrors.reduce((mask, m, j) => (m.geared ? mask | (1 << j) : mask), 0);
}

/** Fewest taps that power the receiver, or Infinity. Geared mirrors count as one choice. */
export function fewestTaps(board: Board): number {
  const taps = [...new Set(board.mirrors.map((_, i) => tapMask(board, i)))];
  let best = Infinity;
  for (let pick = 0; pick < 1 << taps.length; pick++) {
    let turns = 0, count = 0;
    taps.forEach((mask, i) => { if (pick & (1 << i)) { turns ^= mask; count++; } });
    if (count < best && trace(board, turns).won) best = count;
  }
  return best;
}

/** Turns allowed before the plate loses power and resets. Later plates leave less room for guessing. */
export const turnBudget = (par: number, level: number): number => par + Math.max(1, 4 - Math.floor(level / 3));

export function trace(board: Board, turns: number) {
  const path = [board.source];
  const lit = new Set<number>();
  const visited = new Set<string>();
  let { x, z } = board.source;
  let dx = 1, dz = 0, won = false;
  for (;;) {
    const state = [x, z, dx, dz].join(",");
    if (visited.has(state)) break;
    visited.add(state);
    x += dx;
    z += dz;
    const tile = board.rows[z]?.[x];
    if (!tile) {
      path.push({ x: x - dx * 0.5, z: z - dz * 0.5 });
      break;
    }
    if (tile === "#" || tile === "S" || tile === "G") {
      path.push({ x, z });
      won = tile === "G" && lit.size === board.crystals.length;
      break;
    }
    if (tile === "*") lit.add(z * board.width + x);
    const i = board.mirrors.findIndex(m => m.x === x && m.z === z);
    if (i >= 0) {
      path.push({ x, z });
      const slash = board.mirrors[i].slash !== Boolean(turns & (1 << i));
      [dx, dz] = slash ? [-dz, -dx] : [dz, dx];
    }
  }
  return { path, lit, won };
}

export const pointsFor = (moves: number, par: number): number => Math.max(20, 100 - 15 * Math.max(0, moves - par));
