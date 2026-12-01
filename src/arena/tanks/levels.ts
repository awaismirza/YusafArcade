/**
 * Tank Commander maps: 20 x 12 tiles. `#` block, `c` crate (mines and heavy shells break it), `o` hole (shells fly
 * over, tanks cannot cross), `%` sandbag (one shot breaks it), `!` barrel (explodes when shot), `=` ice, `~` mud,
 * `.` floor, `1`–`3` player spawns, `B` the base to defend, `T` the truck to escort and `E` its exit flag,
 * `+` a shield crate. Enemies are placed per mission with their letter:
 * r Rookie, s Scout, n Sniper, m Miner, p Rapid, b Bouncer, h Hunter, X Boss, d Dasher, a Heavy, t Gun Tower, W Warlord.
 */
import { ENEMY_CHARS, Goal, MissionRules, parseMap, Wave } from "./sim";

const LAYOUTS: Record<string, string[]> = {
  training: [
    "....................",
    "....................",
    "....................",
    "......##....##......",
    "......##....##......",
    "..1.................",
    "..2.................",
    "......##....##......",
    "......##....##......",
    "....................",
    "....................",
    "....................",
  ],
  crates: [
    "....................",
    "....c..........c....",
    "....c..........c....",
    "....c....##....c....",
    ".........##.........",
    "..1.................",
    "..2.................",
    ".........##.........",
    "....c....##....c....",
    "....c..........c....",
    "....c..........c....",
    "....................",
  ],
  twinWalls: [
    "....................",
    "....................",
    ".....#........#.....",
    ".....#........#.....",
    ".....#...cc...#.....",
    "..1..#........#.....",
    "..2..#........#.....",
    ".....#...cc...#.....",
    ".....#........#.....",
    ".....#........#.....",
    "....................",
    "....................",
  ],
  pond: [
    "....................",
    "....................",
    "....................",
    "........oooo........",
    ".......oooooo.......",
    "..1....oooooo.......",
    "..2....oooooo.......",
    ".......oooooo.......",
    "........oooo........",
    "....................",
    "....................",
    "....................",
  ],
  fortress: [
    "....................",
    "............#######.",
    "............#.......",
    "...cc.......#..cc...",
    "....................",
    "..1..........#......",
    "..2..........#......",
    "....................",
    "...cc.......#..cc...",
    "............#.......",
    "............#######.",
    "....................",
  ],
  zigzag: [
    "....................",
    "....######..........",
    "....................",
    "....................",
    "..........######....",
    "..1.................",
    "..2.................",
    "....######..........",
    "....................",
    "....................",
    "..........######....",
    "....................",
  ],
  bunkers: [
    "....................",
    "..cc.....cc.....cc..",
    "..cc.....cc.....cc..",
    "....................",
    "......#......#......",
    "..1...#......#......",
    "..2...#......#......",
    "......#......#......",
    "....................",
    "..cc.....cc.....cc..",
    "..cc.....cc.....cc..",
    "....................",
  ],
  islands: [
    "....................",
    "...oo........oo.....",
    "...oo........oo.....",
    "....................",
    ".......##..##.......",
    "..1....#....#.......",
    "..2....#....#.......",
    ".......##..##.......",
    "....................",
    "...oo........oo.....",
    "...oo........oo.....",
    "....................",
  ],
  maze: [
    "....................",
    ".###.####..####.###.",
    "....................",
    ".#..#....##....#..#.",
    ".#..#..........#..#.",
    "..1.....####........",
    "..2.....####........",
    ".#..#..........#..#.",
    ".#..#....##....#..#.",
    "....................",
    ".###.####..####.###.",
    "....................",
  ],
  throne: [
    "....................",
    "....................",
    "....#..........#....",
    "....#...cccc...#....",
    "....................",
    "..1......##.........",
    "..2......##.........",
    "....................",
    "....#...cccc...#....",
    "....#..........#....",
    "....................",
    "....................",
  ],
  sandbags: [
    "....................",
    "....%%........%%....",
    "....%..........%....",
    ".........##.........",
    "....%..........%....",
    "..1.%..........%....",
    "..2.%..........%....",
    "....%..........%....",
    ".........##.........",
    "....%..........%....",
    "....%%........%%....",
    "....................",
  ],
  barrels: [
    "....................",
    "..........!.........",
    "....##........##....",
    "....#..!....!..#....",
    "....................",
    "..1......!!.........",
    "..2......!!.........",
    "....................",
    "....#..!....!..#....",
    "....##........##....",
    "..........!.........",
    "....................",
  ],
  rink: [
    "....................",
    "..##............##..",
    "..#....======....#..",
    ".......======.......",
    ".....==========.....",
    "..1..====##====.....",
    "..2..====##====.....",
    ".....==========.....",
    ".......======.......",
    "..#....======....#..",
    "..##............##..",
    "....................",
  ],
  swamp: [
    "....................",
    "...~~~......oo......",
    "...~~~......oo..~~..",
    "....~~...#......~~..",
    ".........#..........",
    "..1.....~~~~........",
    "..2.....~~~~........",
    ".........#..........",
    "....~~...#......~~..",
    "...~~~......oo..~~..",
    "...~~~......oo......",
    "....................",
  ],
  convoy: [
    "....................",
    "..%%....##....%%....",
    "........##..........",
    "....................",
    "....!.........!.....",
    "..1.................",
    "..2.................",
    "....!.........!.....",
    "....................",
    "........##..........",
    "..%%....##....%%....",
    "....................",
  ],
  hq: [
    "....................",
    "....................",
    ".%%%%.......##......",
    ".....%......##......",
    ".....%..............",
    ".B..1...............",
    "....2...............",
    ".....%..............",
    ".....%......##......",
    ".%%%%.......##......",
    "....................",
    "....................",
  ],
  citadel: [
    "....................",
    "..!..............!..",
    "......%%....%%......",
    "....................",
    "...#............#...",
    "..1.................",
    "..2.................",
    "...#............#...",
    "....................",
    "......%%....%%......",
    "..!..............!..",
    "....................",
  ],
};

/** Puts characters onto a layout at (x, y) tile positions. */
function place(layout: string[], items: Item[], clearSpawns = false): string[] {
  const rows = layout.map((r) => (clearSpawns ? r.replace(/[1-4]/g, ".") : r).split(""));
  for (const [x, y, ch] of items) rows[y][x] = ch;
  return rows.map((r) => r.join(""));
}

type Item = [number, number, string];
export type Mission = {
  name: string;
  map: string[];
  /** 1 (boot camp) to 5 (last stand): sets how sharp the computers are and how the mission is labelled. */
  tier: number;
  goal: Goal;
  /** Seconds allowed on a timed mission. */
  limit: number;
  /** Reinforcements that drive in later. */
  waves: Wave[];
  /** One line telling the player what is new or what to do. */
  brief: string;
};
type Extra = { goal?: Goal; limit?: number; waves?: [number, Item[]][]; brief?: string };

export const TIER_NAMES = ["", "Boot Camp", "Front Line", "Rough Ground", "Heavy Metal", "Last Stand"];
const BRIEFS: Record<Goal, string> = {
  clear: "Clear the arena.",
  timed: "Clear the arena before the clock runs out.",
  defend: "Protect your base until every enemy is beaten.",
  escort: "Keep the supply truck safe until it reaches the flag.",
};

const M = (tier: number, name: string, layout: string, items: Item[], x: Extra = {}): Mission => ({
  name,
  tier,
  map: place(LAYOUTS[layout], items),
  goal: x.goal ?? "clear",
  limit: x.limit ?? 0,
  waves: (x.waves ?? []).map(([at, spawn]) => ({ at, spawn: spawn.map(([sx, sy, ch]) => ({ x: sx + 0.5, y: sy + 0.5, kind: ENEMY_CHARS[ch] })) })),
  brief: x.brief ?? BRIEFS[x.goal ?? "clear"],
});

export const MISSIONS: Mission[] = [
  // ---- Boot Camp
  M(1, "First Shot", "training", [[16, 5, "r"]], { brief: "Aim, fire, and watch the bounce." }),
  M(1, "Crate Alley", "crates", [[16, 3, "r"], [16, 8, "r"]]),
  M(1, "On the Move", "training", [[15, 2, "s"], [15, 9, "s"]]),
  M(1, "Sandbag Row", "sandbags", [[17, 5, "r"], [12, 2, "s"], [12, 9, "s"]], { brief: "Sandbags stop one shell, then they are gone." }),
  M(1, "Twin Walls", "twinWalls", [[17, 5, "r"], [12, 2, "s"], [12, 9, "s"]]),
  M(1, "Beat the Clock", "training", [[16, 2, "r"], [16, 9, "r"], [12, 5, "s"]], { goal: "timed", limit: 60 }),
  // ---- Front Line
  M(2, "Sniper Fort", "fortress", [[16, 5, "n"], [16, 6, "n"]]),
  M(2, "Barrel Yard", "barrels", [[17, 5, "t"], [14, 1, "s"], [14, 10, "s"]], { brief: "Shoot a red barrel to blow up everything near it." }),
  M(2, "Mine Field", "bunkers", [[16, 5, "m"], [12, 3, "s"], [12, 8, "s"]]),
  M(2, "Rapid Pond", "pond", [[16, 5, "p"], [16, 7, "p"], [17, 2, "r"]]),
  M(2, "Hold the Fort", "hq", [[17, 3, "s"], [17, 8, "s"]], { goal: "defend", waves: [[10, [[19, 1, "d"], [19, 10, "d"]]], [24, [[19, 5, "s"], [19, 6, "p"]]]] }),
  M(2, "Bank Shots", "zigzag", [[17, 2, "b"], [17, 9, "b"]]),
  // ---- Rough Ground
  M(3, "Ice Rink", "rink", [[17, 3, "d"], [17, 8, "d"], [15, 5, "s"]], { brief: "Ice is slippery: you are slow to start and slow to stop." }),
  M(3, "Island Hop", "islands", [[17, 5, "n"], [15, 3, "m"], [15, 8, "p"]]),
  M(3, "Supply Run", "convoy", [[1, 8, "T"], [18, 3, "E"], [16, 8, "r"], [17, 5, "s"], [13, 1, "s"]], { goal: "escort", waves: [[9, [[19, 10, "d"]]]] }),
  M(3, "The Hunter", "throne", [[16, 5, "h"], [15, 1, "s"], [15, 10, "s"]]),
  M(3, "Swamp Crawl", "swamp", [[16, 5, "a"], [14, 1, "s"], [14, 10, "p"]], { brief: "Mud slows you down. The Heavy takes three hits." }),
  M(3, "Maze Runner", "maze", [[18, 5, "b"], [13, 2, "p"], [13, 9, "m"], [17, 0, "s"]]),
  // ---- Heavy Metal
  M(4, "Double Trouble", "crates", [[16, 4, "h"], [16, 7, "h"], [18, 0, "r"]]),
  M(4, "Sniper Lake", "pond", [[16, 1, "n"], [16, 10, "n"], [17, 6, "n"], [13, 5, "p"]]),
  M(4, "Gun Towers", "sandbags", [[17, 2, "t"], [17, 9, "t"], [12, 5, "t"], [18, 5, "d"]]),
  M(4, "Bullet Storm", "twinWalls", [[17, 3, "p"], [17, 8, "p"], [12, 5, "p"], [12, 10, "m"]]),
  M(4, "Blitz", "barrels", [[17, 4, "a"], [17, 7, "p"], [13, 0, "d"], [13, 11, "d"]], { goal: "timed", limit: 75 }),
  M(4, "Boss Battle", "throne", [[16, 5, "X"], [15, 1, "h"], [15, 10, "h"], [2, 2, "+"]]),
  // ---- Last Stand
  M(5, "Crate Siege", "bunkers", [[13, 0, "m"], [13, 11, "m"], [17, 5, "h"], [17, 8, "n"]]),
  M(5, "Last Convoy", "convoy", [[1, 8, "T"], [18, 3, "E"], [12, 1, "t"], [17, 10, "t"], [16, 5, "h"]], { goal: "escort", waves: [[8, [[19, 0, "d"], [19, 11, "d"]]], [20, [[19, 6, "a"]]]] }),
  M(5, "Storm the Fort", "fortress", [[15, 5, "h"], [18, 2, "b"], [18, 9, "n"], [10, 1, "p"], [10, 10, "m"]]),
  M(5, "Hunter Pack", "zigzag", [[17, 0, "h"], [17, 11, "h"], [18, 6, "h"], [13, 6, "r"]]),
  M(5, "Siege of HQ", "hq", [[17, 2, "a"], [17, 9, "p"], [2, 1, "+"]], { goal: "defend", waves: [[10, [[19, 0, "d"], [19, 11, "d"], [19, 5, "h"]]], [26, [[19, 6, "a"], [19, 2, "b"]]]] }),
  M(5, "The Warlord", "citadel", [[16, 5, "W"], [18, 2, "t"], [18, 9, "t"], [2, 2, "+"], [2, 9, "+"]], { waves: [[20, [[19, 0, "d"], [19, 11, "d"]]]], brief: "Six hits to beat the Warlord. It fires in threes once it is hurt." }),
];

/** Sim rules for a mission: the goal, the clock, the reinforcements and how sharp the computers are. */
export const rulesFor = (m: Mission): MissionRules => ({ goal: m.goal, limit: m.limit, waves: m.waves, aiLevel: [0, 0, 1, 1, 2, 2][m.tier] });
/** Everyone the mission sends at you. */
export const enemyCount = (m: Mission): number => parseMap(m.map).enemies.length + m.waves.reduce((n, w) => n + w.spawn.length, 0);
/** Seconds for a gold medal (with a first-try clear). */
export const goldTime = (m: Mission): number => (m.goal === "timed" ? Math.round(m.limit * 0.6) : 30 + 8 * enemyCount(m) + (m.waves.length ? m.waves[m.waves.length - 1].at : 0));

export type VersusMap = { name: string; map: string[] };
const V = (name: string, layout: string, spawns: [number, number][]): VersusMap => ({
  name,
  map: place(
    LAYOUTS[layout],
    spawns.map(([x, y], i) => [x, y, String(i + 1)] as Item),
    true
  ),
});

export const VERSUS_MAPS: VersusMap[] = [
  V("Crossfire", "training", [[1, 1], [18, 10], [18, 1], [1, 10]]),
  V("Barrel Yard", "barrels", [[1, 1], [18, 10], [18, 1], [1, 10]]),
  V("Crate Chaos", "bunkers", [[0, 5], [19, 6], [10, 0], [10, 11]]),
  V("Ice Rink", "rink", [[0, 0], [19, 11], [19, 0], [0, 11]]),
  V("Labyrinth", "maze", [[0, 0], [19, 11], [19, 0], [0, 11]]),
  V("Swamp", "swamp", [[0, 0], [19, 11], [19, 0], [0, 11]]),
];
