/** Crate Shift (Sokoban). Pure rules: no Phaser, no DOM. */
export interface CrateLevel {
  w: number;
  h: number;
  walls: boolean[];
  pads: boolean[];
  crates: number[];
  keeper: number;
  /** Fewest pushes that solve the level (proved by the solver in tests/lab-crates.test.ts). */
  best: number;
}

export const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] } as const;
export type Dir = keyof typeof DIRS;

// "#" wall, "." pad, "$" crate, "*" crate on a pad, "@" keeper, "+" keeper on a pad. Number = fewest pushes.
type Plan = [best: number, ...rows: string[]];
export const PLANS: readonly (readonly Plan[])[] = [
  [
    [2, "#######", "#@    #", "# $   #", "#  .  #", "#     #", "#######"],
    [3, "#######", "#     #", "# # @ #", "#   . #", "# $   #", "#  #  #", "#######"],
    [6, "########", "#      #", "#  #.  #", "#      #", "# $ #  #", "#     @#", "########"],
    [4, "########", "#      #", "# #..  #", "# $$ # #", "##  @  #", " #######"],
    [5, "########", "#   #  #", "#  .   #", "#  $.  #", "#  # $ #", "#  @   #", "########"],
    [6, "########", "#      #", "#  ..  #", "# #    #", "# $$ # #", "# @    #", "########"],
    [6, "########", "#  @   #", "# .$#  #", "#  $   #", "#  # . #", "#      #", "########"],
    [10, "#########", "#       #", "#  .$#  #", "#   @   #", "#  #$.  #", "#       #", "#########"],
  ],
  [
    [10, "#########", "#       #", "#   #   #", "# .$*$. #", "#   #   #", "# @     #", "#########"],
    [11, "#########", "#   #   #", "# *$  . #", "# $ # . #", "#  @    #", "#########"],
    [11, "#########", "#  #    #", "# $  .  #", "# .#    #", "#  $$#. #", "#    @  #", "#########"],
    [13, "#########", "#       #", "#  ...  #", "# $# #  #", "# $ $   #", "## @#  ##", " ####### "],
    [13, "#########", "#       #", "#  .#.$ #", "#    $$ #", "#  .#.$ #", "#      @#", "#########"],
    [14, "#########", "#       #", "# .   # #", "# @#. . #", "# $   # #", "# #$$.$ #", "#       #", "#########"],
    [16, "#########", "#       #", "# ##.#  #", "# $. #. #", "# $     #", "# $#$.  #", "# @     #", "#########"],
    [18, "#########", "#       #", "#  # $$ #", "# ..  # #", "# ..  $ #", "#    #$@#", "#       #", "#########"],
  ],
];

export function parseLevel([best, ...rows]: Plan): CrateLevel {
  const h = rows.length, w = Math.max(...rows.map(r => r.length));
  const at = (i: number): string => rows[Math.floor(i / w)][i % w] ?? " ";
  const all = [...Array(w * h).keys()];
  return {
    w, h, best,
    walls: all.map(i => at(i) === "#"),
    pads: all.map(i => ".*+".includes(at(i))),
    crates: all.filter(i => "$*".includes(at(i))),
    keeper: all.findIndex(i => "@+".includes(at(i))),
  };
}

export const makeCrates = (tier: 0 | 1, round: number): CrateLevel => parseLevel(PLANS[tier][round]);

export const cratesDone = (level: CrateLevel, crates: readonly number[]): boolean => crates.every(c => level.pads[c]);

/** The cell one step from `from`, or -1 off the board. */
export function stepFrom(level: Pick<CrateLevel, "w" | "h">, from: number, dir: Dir): number {
  const x = (from % level.w) + DIRS[dir][0], y = Math.floor(from / level.w) + DIRS[dir][1];
  return x >= 0 && y >= 0 && x < level.w && y < level.h ? y * level.w + x : -1;
}

/** Tries to walk (or push) one step. Returns the new position, or null if the way is blocked. */
export function moveKeeper(level: CrateLevel, crates: readonly number[], keeper: number, dir: Dir): { keeper: number; crates: number[]; pushed: boolean } | null {
  const to = stepFrom(level, keeper, dir);
  if (to < 0 || level.walls[to]) return null;
  if (!crates.includes(to)) return { keeper: to, crates: [...crates], pushed: false };
  const beyond = stepFrom(level, to, dir);
  if (beyond < 0 || level.walls[beyond] || crates.includes(beyond)) return null;
  return { keeper: to, crates: crates.map(c => (c === to ? beyond : c)), pushed: true };
}

/** Breadth-first search over pushes. Returns the fewest pushes and one way to do it ("UDLR" steps), or null. */
export function solveCrates(level: CrateLevel, maxStates = 400000): { pushes: number; moves: string } | null {
  const names = Object.keys(DIRS) as Dir[];
  // Where the keeper can walk, with the walk that gets there.
  const reach = (crates: readonly number[], keeper: number): Map<number, string> => {
    const seen = new Map([[keeper, ""]]);
    for (const [cell, path] of seen) {
      for (const d of names) {
        const to = stepFrom(level, cell, d);
        if (to >= 0 && !level.walls[to] && !crates.includes(to) && !seen.has(to)) seen.set(to, path + d);
      }
    }
    return seen;
  };
  const key = (crates: readonly number[], area: Map<number, string>): string => `${[...crates].sort((a, b) => a - b).join()}|${Math.min(...area.keys())}`;
  let frontier = [{ crates: level.crates, keeper: level.keeper, moves: "" }];
  const seen = new Set([key(level.crates, reach(level.crates, level.keeper))]);
  for (let pushes = 0; frontier.length; pushes++) {
    const next: typeof frontier = [];
    for (const state of frontier) {
      if (cratesDone(level, state.crates)) return { pushes, moves: state.moves };
      const area = reach(state.crates, state.keeper);
      for (const crate of state.crates) {
        for (const d of names) {
          const behind = stepFrom(level, crate, names[names.indexOf(d) ^ 1]);
          const walk = area.get(behind);
          if (walk === undefined) continue;
          const moved = moveKeeper(level, state.crates, behind, d);
          if (!moved) continue;
          const k = key(moved.crates, reach(moved.crates, moved.keeper));
          if (seen.has(k)) continue;
          seen.add(k);
          next.push({ crates: moved.crates, keeper: moved.keeper, moves: state.moves + walk + d });
        }
      }
    }
    if (seen.size > maxStates) return null;
    frontier = next;
  }
  return null;
}
