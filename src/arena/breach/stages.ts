/**
 * Aurora Breach campaign: ten sectors of Station Aurora.
 * Map legend: # wall, . floor, 1 player spawn, letters enemies, + health, * ammo,
 * B blaster upgrade, S scatter, R rail, N nova, C rift core (seal to clear).
 */
export type EnemyKind = "spark" | "mite" | "shield" | "rail" | "sentinel" | "heart";
export type WeaponId = "pulse" | "scatter" | "rail" | "nova";

export type StageDef = {
  id: number;
  name: string;
  blurb: string;
  story: string;
  /** Hex colours for floor / wall / sky top / sky bottom. */
  palette: [number, number, number, number];
  map: string[];
  /** Weapons unlocked when this stage begins (cumulative in campaign). */
  unlock: WeaponId[];
  /** Optional wave respawns after clearing the first pack (0 = none). */
  waves?: number;
};

const ENEMY_CHARS: Record<string, EnemyKind> = {
  s: "spark",
  m: "mite",
  h: "shield",
  r: "rail",
  e: "sentinel",
  X: "heart",
};

export const CHAR_ENEMY = ENEMY_CHARS;

export const STAGES: StageDef[] = [
  {
    id: 1,
    name: "Docking Bay Alpha",
    blurb: "Learn the Pulse Blaster",
    story: "Cadet Mira, the distress beacon from Station Aurora is real. Chronophage sparks already crawl the docking clamps. Clear the bay and seal the first rift core.",
    palette: [0x334155, 0x64748b, 0x38bdf8, 0x0f172a],
    unlock: ["pulse"],
    map: [
      "################",
      "#1.............#",
      "#..####........#",
      "#..#..#...s....#",
      "#..#..#........#",
      "#......s.......#",
      "#..............#",
      "#.....+........#",
      "#...........C..#",
      "#..............#",
      "################",
    ],
  },
  {
    id: 2,
    name: "Transit Corridor",
    blurb: "Tight halls, quick sparks",
    story: "The mag-rail corridor hums with static. Sparks nest in service alcoves. Push through to the next seal before the vents flood with mites.",
    palette: [0x172554, 0x1e3a8a, 0x38bdf8, 0x020617],
    unlock: ["pulse"],
    map: [
      "####################",
      "#1.................#",
      "#.####.######.####.#",
      "#.#..s.#....#.#..#.#",
      "#.#.####....#.####.#",
      "#.#......s.........#",
      "#.######.####.####.#",
      "#......#.#..#.#..+.#",
      "#.s....#.#..#.######",
      "#......#....#.....C#",
      "####################",
    ],
  },
  {
    id: 3,
    name: "Hydroponics Dome",
    blurb: "Open floor, swarm mites",
    story: "Grow-lights flicker over glass trees. Swarm mites dart between planters. The Scatter Shot crate waits near the irrigation spine — grab it.",
    palette: [0x14532d, 0x166534, 0x4ade80, 0x052e16],
    unlock: ["pulse", "scatter"],
    map: [
      "##################",
      "#1...............#",
      "#..##......##....#",
      "#..##..m...##..m.#",
      "#......m.........#",
      "#..S......+......#",
      "#..##......##....#",
      "#..##..m...##..m.#",
      "#................#",
      "#..............C.#",
      "##################",
    ],
  },
  {
    id: 4,
    name: "Power Relay",
    blurb: "Shield beetles soak hits",
    story: "The relay grid crackles. Shield beetles clamp onto conduits, soaking pulse fire. Flank them — their backs are soft.",
    palette: [0x422006, 0x78350f, 0xfbbf24, 0x1c1917],
    unlock: ["pulse", "scatter"],
    map: [
      "##################",
      "#1....####.......#",
      "#.....####...h...#",
      "#..h.............#",
      "#......####......#",
      "#..+...####...*..#",
      "#................#",
      "#...h......h.....#",
      "#................#",
      "#..............C.#",
      "##################",
    ],
  },
  {
    id: 5,
    name: "Medical Wing",
    blurb: "Heal up, hold the ward",
    story: "Med-bots are offline. Stock up on gel packs while mites and sparks pour from triage. Hold the wing long enough to seal the core.",
    palette: [0x4c1d95, 0x6d28d9, 0xc4b5fd, 0x1e1b4b],
    unlock: ["pulse", "scatter"],
    waves: 2,
    map: [
      "##################",
      "#1...............#",
      "#..+.+.+.+.+.+...#",
      "#................#",
      "#..##........##..#",
      "#..##..s..m..##..#",
      "#......s..m......#",
      "#..##........##..#",
      "#................#",
      "#..............C.#",
      "##################",
    ],
  },
  {
    id: 6,
    name: "Observation Deck",
    blurb: "Long sightlines, rail orbs",
    story: "Stars wheel beyond the glass. Rail orbs perch on balconies and snipe the catwalk. The Rail Lance crate is your answer.",
    palette: [0x0c4a6e, 0x075985, 0x7dd3fc, 0x082f49],
    unlock: ["pulse", "scatter", "rail"],
    map: [
      "########################",
      "#1.....................#",
      "#..####..........####..#",
      "#..#r............r.#...#",
      "#..####..........####..#",
      "#..........R...........#",
      "#..####..........####..#",
      "#..#.............s.#...#",
      "#..####..........####..#",
      "#.....................C#",
      "########################",
    ],
  },
  {
    id: 7,
    name: "Cryo Vault",
    blurb: "Freeze fog slows you",
    story: "Frost ghosts the aisles. Shield beetles and mites hunt between cryo pods. Stay warm — seal the vault core before the fog thickens.",
    palette: [0x164e63, 0x155e75, 0xa5f3fc, 0x083344],
    unlock: ["pulse", "scatter", "rail"],
    map: [
      "####################",
      "#1.................#",
      "#..###....###......#",
      "#..#h.....#m...s...#",
      "#..###....###......#",
      "#......+.*.........#",
      "#..###....###......#",
      "#..#m.....#h...s...#",
      "#..###....###......#",
      "#.................C#",
      "####################",
    ],
  },
  {
    id: 8,
    name: "AI Nexus Antechamber",
    blurb: "Echo Sentinels guard the door",
    story: "Chrome sentinels pace the antechamber. The Nova Charge waits on a plinth — use it wisely. Break their line and open the path to the nest.",
    palette: [0x3f1d4d, 0x701a75, 0xe879f9, 0x1a0a1f],
    unlock: ["pulse", "scatter", "rail", "nova"],
    map: [
      "####################",
      "#1.................#",
      "#....##......##....#",
      "#....#e......e.....#",
      "#....##......##....#",
      "#........N.........#",
      "#....##......##....#",
      "#....#e..s...e.....#",
      "#....##......##....#",
      "#.................C#",
      "####################",
    ],
  },
  {
    id: 9,
    name: "Chronophage Nest",
    blurb: "Wave after wave",
    story: "The nest walls pulse like a heartbeat. Waves of mites, sparks and shields spill from the rifts. Hold the centre until the nest core cracks.",
    palette: [0x7f1d1d, 0x991b1b, 0xfca5a5, 0x450a0a],
    unlock: ["pulse", "scatter", "rail", "nova"],
    waves: 3,
    map: [
      "##################",
      "#1...............#",
      "#..s..........m..#",
      "#......####......#",
      "#..h...####...h..#",
      "#......####......#",
      "#..+...*..+......#",
      "#......####......#",
      "#..s..........m..#",
      "#..............C.#",
      "##################",
    ],
  },
  {
    id: 10,
    name: "Core Spire",
    blurb: "Face the Chronophage Heart",
    story: "At the spire tip, the Chronophage Heart unfurls — a living rift. Cadet Mira, every weapon you earned is loaded. Seal the Heart. Bring Aurora home.",
    palette: [0x312e81, 0x4c1d95, 0xf0abfc, 0x0f0520],
    unlock: ["pulse", "scatter", "rail", "nova"],
    map: [
      "######################",
      "#1...................#",
      "#..##............##..#",
      "#..#e....s..s....e...#",
      "#..##............##..#",
      "#........X...........#",
      "#..##............##..#",
      "#..#h....m..m....h...#",
      "#..##............##..#",
      "#...................C#",
      "######################",
    ],
  },
];

export const STAGE_COUNT = STAGES.length;
