export type Point = { x: number; z: number };
type Blueprint = { name: string; par: number; rows: string[] };

// F is a forward-slash mirror and B is a backslash mirror in its starting position.
export const BOARDS: Blueprint[] = [
  { name: "First light", par: 1, rows: ["..F.*G", "......", "S.B..."] },
  { name: "Copper bend", par: 2, rows: ["S.*.F..", ".G..*..", ".*.#...", ".F..F.."] },
  { name: "Double refraction", par: 3, rows: ["..B*.F.", ".#...*.", "S.B.#..", ".F...BG"] },
  { name: "Switchback", par: 4, rows: ["S..*..F", "B.B.#.*", "*.*....", ".#F.*.B", "G...F.."] },
  { name: "Glass spiral", par: 5, rows: [".B.*.F.", ".*G.F..", ".*..*..", ".F.*B*.", "S.*..F."] },
  { name: "Prism engine", par: 6, rows: ["..B*F..", "#.*.*#.", "S..*..F", ".G.*B.*", "..F..*B"] },
];

export function readBoard(level: Blueprint) {
  const mirrors: (Point & { slash: boolean })[] = [];
  const crystals: Point[] = [];
  let source: Point = { x: 0, z: 0 }, goal: Point = { x: 0, z: 0 };
  level.rows.forEach((row, z) => [...row].forEach((tile, x) => {
    if (tile === "S") source = { x, z };
    if (tile === "G") goal = { x, z };
    if (tile === "*") crystals.push({ x, z });
    if (tile === "F" || tile === "B") mirrors.push({ x, z, slash: tile === "F" });
  }));
  return { ...level, width: level.rows[0].length, height: level.rows.length, mirrors, crystals, source, goal };
}
export type Board = ReturnType<typeof readBoard>;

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

export const pointsFor = (moves: number, par: number): number => Math.max(20, 100 - 8 * Math.max(0, moves - par));
