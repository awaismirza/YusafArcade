/**
 * Tank Commander simulation: tanks with separate hull and turret, ricocheting shells, mines, crates, holes and
 * power-ups on a tile map. Pure: no three.js, no DOM. One tile is one world unit; x runs right, y runs down the
 * screen (towards the viewer in 3D).
 *
 * Tanks have weight: they speed up and coast to a stop, kick back when they fire, and are shoved by hits and by
 * the shockwave of a blast. Sandbags break when shot, barrels explode (and set each other off), ice is slippery
 * and mud is slow. Missions can be a plain clear-out, a race against the clock, a base to defend or a truck to
 * escort; `missionStatus` says how it is going.
 */
import { angleDiff, circleRect, mulberry32, Rng } from "../kit/math";

export const FLOOR = 0;
export const BLOCK = 1;
export const CRATE = 2;
export const HOLE = 3;
export const SANDBAG = 4;
export const BARREL = 5;
export const ICE = 6;
export const MUD = 7;

export type Kind =
  | "player" | "rookie" | "scout" | "sniper" | "miner" | "rapid" | "bouncer" | "hunter" | "boss"
  | "dasher" | "heavy" | "turret" | "warlord" | "base" | "truck";
export type KindDef = {
  name: string;
  /** Top speed in tiles per second (0 = stays put). */
  speed: number;
  shellSpeed: number;
  bounces: number;
  maxShells: number;
  reload: number;
  maxMines: number;
  hp: number;
  radius: number;
  color: number;
  blurb: string;
  /** Heavy shells smash crates instead of bouncing off them, and kick the tank back harder. */
  heavy?: boolean;
};
export const KINDS: Record<Kind, KindDef> = {
  player: { name: "Player", speed: 2.7, shellSpeed: 5.8, bounces: 1, maxShells: 5, reload: 0.22, maxMines: 2, hp: 1, radius: 0.4, color: 0x3b82f6, blurb: "" },
  rookie: { name: "Rookie", speed: 0, shellSpeed: 4.2, bounces: 1, maxShells: 1, reload: 2.4, maxMines: 0, hp: 1, radius: 0.4, color: 0xa16207, blurb: "Stays still, fires slowly" },
  scout: { name: "Scout", speed: 1.4, shellSpeed: 4.6, bounces: 1, maxShells: 1, reload: 2, maxMines: 0, hp: 1, radius: 0.4, color: 0x94a3b8, blurb: "Drives around" },
  sniper: { name: "Sniper", speed: 0.7, shellSpeed: 9, bounces: 0, maxShells: 1, reload: 2.6, maxMines: 0, hp: 1, radius: 0.4, color: 0x0d9488, blurb: "Very fast shells" },
  miner: { name: "Miner", speed: 1.9, shellSpeed: 4.6, bounces: 1, maxShells: 1, reload: 2.2, maxMines: 2, hp: 1, radius: 0.4, color: 0xeab308, blurb: "Drops mines" },
  rapid: { name: "Rapid", speed: 1.3, shellSpeed: 5, bounces: 1, maxShells: 3, reload: 0.4, maxMines: 0, hp: 1, radius: 0.4, color: 0xec4899, blurb: "Fires bursts of shells" },
  bouncer: { name: "Bouncer", speed: 0, shellSpeed: 7.2, bounces: 2, maxShells: 2, reload: 1.8, maxMines: 0, hp: 1, radius: 0.4, color: 0x16a34a, blurb: "Shells bounce twice" },
  hunter: { name: "Hunter", speed: 2.4, shellSpeed: 7.6, bounces: 1, maxShells: 2, reload: 1.1, maxMines: 2, hp: 1, radius: 0.4, color: 0x7c3aed, blurb: "Fast, clever, drops mines" },
  boss: { name: "Boss", speed: 1.6, shellSpeed: 7, bounces: 1, maxShells: 4, reload: 0.6, maxMines: 2, hp: 3, radius: 0.55, color: 0x1f2937, blurb: "Big: takes 3 hits" },
  dasher: { name: "Dasher", speed: 3.3, shellSpeed: 5, bounces: 0, maxShells: 1, reload: 1.7, maxMines: 0, hp: 1, radius: 0.36, color: 0xf97316, blurb: "Very fast, weak gun" },
  heavy: { name: "Heavy", speed: 0.95, shellSpeed: 5.2, bounces: 0, maxShells: 1, reload: 2.3, maxMines: 0, hp: 3, radius: 0.5, color: 0x57534e, blurb: "Armoured: 3 hits. Shells smash crates", heavy: true },
  turret: { name: "Gun Tower", speed: 0, shellSpeed: 7.4, bounces: 1, maxShells: 2, reload: 1, maxMines: 0, hp: 2, radius: 0.42, color: 0x991b1b, blurb: "Stays put, quick shots, 2 hits" },
  warlord: { name: "Warlord", speed: 1.9, shellSpeed: 7.4, bounces: 1, maxShells: 6, reload: 0.6, maxMines: 3, hp: 6, radius: 0.6, color: 0x450a0a, blurb: "Final boss: 6 hits, fires in threes when hurt", heavy: true },
  base: { name: "HQ", speed: 0, shellSpeed: 0, bounces: 0, maxShells: 0, reload: 9, maxMines: 0, hp: 5, radius: 0.55, color: 0x2563eb, blurb: "Your base: keep it standing" },
  truck: { name: "Supply Truck", speed: 1.25, shellSpeed: 0, bounces: 0, maxShells: 0, reload: 9, maxMines: 0, hp: 6, radius: 0.42, color: 0x0ea5e9, blurb: "Your truck: get it to the flag" },
};
export const ENEMY_CHARS: Record<string, Kind> = { r: "rookie", s: "scout", n: "sniper", m: "miner", p: "rapid", b: "bouncer", h: "hunter", X: "boss", d: "dasher", a: "heavy", t: "turret", W: "warlord" };
const FRIEND_CHARS: Record<string, Kind> = { B: "base", T: "truck" };
const TILE_CHARS: Record<string, number> = { "#": BLOCK, c: CRATE, o: HOLE, "%": SANDBAG, "!": BARREL, "=": ICE, "~": MUD };
const PICKUP_CHARS: Record<string, Power> = { "+": "shield", "*": "triple", $: "laser" };

export type Pt = { x: number; y: number };
export type Spawn = Pt & { kind: Kind };
export type Level = { cols: number; rows: number; grid: Uint8Array; players: Pt[]; enemies: Spawn[]; friends: Spawn[]; exit: Pt | null; pickups: (Pt & { kind: Power })[] };

/**
 * Map rows: `#` block, `c` crate, `o` hole, `%` sandbag, `!` barrel, `=` ice, `~` mud, `.` floor, `1`–`4` player
 * spawns, letters for enemies (see ENEMY_CHARS), `B` the base to defend, `T` the truck to escort, `E` its exit,
 * `+` `*` `$` shield, triple-shot and laser crates.
 */
export function parseMap(rows: string[]): Level {
  const cols = rows[0].length;
  const grid = new Uint8Array(cols * rows.length);
  const L: Level = { cols, rows: rows.length, grid, players: [], enemies: [], friends: [], exit: null, pickups: [] };
  rows.forEach((row, y) => {
    for (let x = 0; x < cols; x++) {
      const ch = row[x] ?? ".";
      const at = { x: x + 0.5, y: y + 0.5 };
      if (TILE_CHARS[ch]) grid[y * cols + x] = TILE_CHARS[ch];
      else if (/[1-4]/.test(ch)) L.players[Number(ch) - 1] = at;
      else if (ENEMY_CHARS[ch]) L.enemies.push({ ...at, kind: ENEMY_CHARS[ch] });
      else if (FRIEND_CHARS[ch]) L.friends.push({ ...at, kind: FRIEND_CHARS[ch] });
      else if (ch === "E") L.exit = at;
      else if (PICKUP_CHARS[ch]) L.pickups.push({ ...at, kind: PICKUP_CHARS[ch] });
    }
  });
  L.players = L.players.filter(Boolean);
  return L;
}

export type Power = "laser" | "triple" | "shield" | "speed";
export type Tank = {
  id: number;
  kind: Kind;
  team: number;
  /** Which human controls it (0, 1, 2), or -1 for the computer. */
  human: number;
  color: number;
  x: number;
  y: number;
  body: number;
  turret: number;
  hp: number;
  alive: boolean;
  cooldown: number;
  shield: number;
  speedBoost: number;
  power: { kind: "laser" | "triple"; shots: number } | null;
  /** Speed along the hull right now (negative in reverse): tanks speed up and coast rather than start and stop dead. */
  v: number;
  /** Shove from recoil, hits and blasts, in tiles per second. It fades in a fraction of a second. */
  kx: number;
  ky: number;
  /** Velocity over the last drive step, for computers that lead their shots. */
  vx: number;
  vy: number;
  /** Distance driven (for treads and track marks) and whether it moved this frame. */
  odo: number;
  moving: boolean;
};
export type Shell = { id: number; owner: number; team: number; x: number; y: number; vx: number; vy: number; bounces: number; age: number; laser: boolean; heavy?: boolean; dead: boolean };
export type Mine = { x: number; y: number; owner: number; age: number; fuse: number };
export type Pickup = { x: number; y: number; kind: Power; age: number };
export type Goal = "clear" | "timed" | "defend" | "escort";
export type Wave = { at: number; spawn: Spawn[] };
export type MissionRules = { goal?: Goal; limit?: number; waves?: Wave[]; aiLevel?: number };
export type World = {
  cols: number;
  rows: number;
  grid: Uint8Array;
  tanks: Tank[];
  shells: Shell[];
  mines: Mine[];
  pickups: Pickup[];
  /** Barrels caught in a blast go off a moment later, so a row of them ripples. */
  blasts: { x: number; y: number; owner: number; delay: number }[];
  time: number;
  versus: boolean;
  goal: Goal;
  /** Seconds allowed on a timed mission. */
  limit: number;
  waves: Wave[];
  exit: Pt | null;
  /** How sharp the computers are: 0 green, 1 regular, 2 veteran. */
  aiLevel: number;
  pickupTimer: number;
  rng: Rng;
  nextShell: number;
};
export type TankEvent =
  | { type: "fire"; tank: number; x: number; y: number; angle: number }
  | { type: "bounce"; x: number; y: number }
  | { type: "pop"; x: number; y: number }
  | { type: "shellsCollide"; x: number; y: number }
  | { type: "hit"; tank: number; x: number; y: number }
  | { type: "shieldPop"; tank: number; x: number; y: number }
  | { type: "tankDead"; tank: number; by: number; x: number; y: number }
  | { type: "mineDrop"; tank: number; x: number; y: number }
  | { type: "explode"; x: number; y: number }
  | { type: "crateBreak"; tx: number; ty: number; tile: number }
  | { type: "spawn"; tank: number; x: number; y: number }
  | { type: "pickup"; tank: number; kind: Power };

export const SHELL_R = 0.1;
export const MINE_BLAST = 1.7;
const TURN = 10;
const TURRET_TURN = 14;
const ACCEL = 12;
const BRAKE = 14;
const KNOCK_FADE = 6;

export function createWorld(level: Level, opts: { humans: number; versus: boolean; bots?: number; seed?: number; colors?: number[]; rules?: MissionRules }): World {
  const r = opts.rules ?? {};
  const w: World = {
    cols: level.cols,
    rows: level.rows,
    grid: level.grid.slice(),
    tanks: [],
    shells: [],
    mines: [],
    pickups: level.pickups.map((p) => ({ ...p, age: -1e9 })),
    blasts: [],
    time: 0,
    versus: opts.versus,
    goal: opts.versus ? "clear" : r.goal ?? "clear",
    limit: r.limit ?? 0,
    waves: opts.versus ? [] : (r.waves ?? []).map((v) => ({ at: v.at, spawn: v.spawn.map((s) => ({ ...s })) })),
    exit: level.exit,
    aiLevel: r.aiLevel ?? 1,
    pickupTimer: 4,
    rng: mulberry32(opts.seed ?? 7),
    nextShell: 1,
  };
  const total = opts.humans + (opts.bots ?? 0);
  for (let p = 0; p < total; p++) {
    const s = level.players[p] ?? { x: level.players[0].x + (p % 2 ? 1 : -1), y: level.players[0].y + (p > 1 ? 1 : 0) };
    const face = s.x < level.cols / 2 ? 0 : Math.PI;
    addTank(w, "player", s.x, s.y, opts.versus ? p : 0, p < opts.humans ? p : -1, face, opts.colors?.[p]);
  }
  if (!opts.versus) {
    for (const f of level.friends) addTank(w, f.kind, f.x, f.y, 0, -1, 0);
    // Greener crews take longer to get their first shot off.
    for (const e of level.enemies) addTank(w, e.kind, e.x, e.y, 1, -1, e.x < level.cols / 2 ? 0 : Math.PI).cooldown = 0.6 + (2 - w.aiLevel) * 0.7;
  }
  return w;
}

export function addTank(w: World, kind: Kind, x: number, y: number, team: number, human: number, face = 0, color?: number): Tank {
  const k = KINDS[kind];
  const t: Tank = { id: w.tanks.length, kind, team, human, color: color ?? k.color, x, y, body: face, turret: face, hp: k.hp, alive: true, cooldown: 0.6, shield: 0, speedBoost: 0, power: null, v: 0, kx: 0, ky: 0, vx: 0, vy: 0, odo: 0, moving: false };
  w.tanks.push(t);
  return t;
}

const tileAt = (w: World, tx: number, ty: number): number => (tx < 0 || ty < 0 || tx >= w.cols || ty >= w.rows ? BLOCK : w.grid[ty * w.cols + tx]);
/** Tiles a tank can drive on. */
export const drivable = (v: number): boolean => v === FLOOR || v === ICE || v === MUD;
const solidForTank = (v: number): boolean => !drivable(v);
const solidForShell = (v: number): boolean => v === BLOCK || v === CRATE || v === SANDBAG || v === BARREL;

/** True if a circle at (x, y) overlaps anything a tank cannot drive through. */
export function tankBlocked(w: World, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > w.cols - r || y > w.rows - r) return true;
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (solidForTank(tileAt(w, tx, ty)) && circleRect(x, y, r, { x: tx, y: ty, w: 1, h: 1 })) return true;
    }
  }
  return false;
}

function pushOut(w: World, t: Tank): void {
  const r = KINDS[t.kind].radius;
  for (let k = 0; k < 3; k++) {
    for (let ty = Math.floor(t.y - r) - 1; ty <= Math.floor(t.y + r) + 1; ty++) {
      for (let tx = Math.floor(t.x - r) - 1; tx <= Math.floor(t.x + r) + 1; tx++) {
        if (tx >= 0 && ty >= 0 && tx < w.cols && ty < w.rows && !solidForTank(w.grid[ty * w.cols + tx])) continue;
        const p = circleRect(t.x, t.y, r, { x: tx, y: ty, w: 1, h: 1 });
        if (p) {
          t.x += p.nx * p.depth;
          t.y += p.ny * p.depth;
        }
      }
    }
    t.x = Math.min(w.cols - r, Math.max(r, t.x));
    t.y = Math.min(w.rows - r, Math.max(r, t.y));
  }
}

/** Moves a tank by (dx, dy) in small steps, sliding along walls. */
function shift(w: World, t: Tank, dx: number, dy: number): void {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.05));
  for (let i = 0; i < n; i++) {
    t.x += dx / n;
    t.y += dy / n;
    pushOut(w, t);
  }
}

/**
 * Drives a tank with a stick (sx, sy), each -1..1, y down the screen. The hull swings to the stick direction, or
 * drives backwards when that is the shorter turn. The tank speeds up towards the wanted speed and coasts to a stop
 * when the stick is let go: quickly on floor, slowly on ice. Mud halves the top speed. Call it every frame, with
 * (0, 0) when there is no input, so the tank can coast.
 */
export function driveTank(w: World, id: number, sx: number, sy: number, dt: number): void {
  const t = w.tanks[id];
  t.moving = false;
  if (!t.alive) return;
  const mag = Math.min(1, Math.hypot(sx, sy));
  const k = KINDS[t.kind];
  const tile = tileAt(w, Math.floor(t.x), Math.floor(t.y));
  let target = 0;
  if (mag >= 0.15 && k.speed > 0) {
    const want = Math.atan2(sy, sx);
    const fwd = angleDiff(t.body, want);
    const back = angleDiff(t.body, want + Math.PI);
    const reverse = Math.abs(back) + 0.2 < Math.abs(fwd);
    const d = reverse ? back : fwd;
    const turn = Math.sign(d) * Math.min(Math.abs(d), TURN * dt);
    t.body += turn;
    const left = Math.abs(d - turn);
    const factor = left < 0.35 ? 1 : left < 1.2 ? 0.45 : 0.15;
    target = k.speed * (t.speedBoost > 0 ? 1.5 : 1) * (tile === MUD ? 0.5 : 1) * mag * factor * (reverse ? -1 : 1);
  }
  const speedingUp = Math.abs(target) > Math.abs(t.v) && target * t.v >= 0;
  const grip = tile === ICE ? 0.2 : 1;
  const dv = (speedingUp ? ACCEL : BRAKE) * grip * dt;
  t.v += Math.sign(target - t.v) * Math.min(Math.abs(target - t.v), dv);
  const x0 = t.x;
  const y0 = t.y;
  if (Math.abs(t.v) > 1e-4) {
    const dist = t.v * dt;
    shift(w, t, Math.cos(t.body) * dist, Math.sin(t.body) * dist);
    for (const o of w.tanks) {
      if (o === t || !o.alive) continue;
      const dx = t.x - o.x;
      const dy = t.y - o.y;
      const dd = Math.hypot(dx, dy);
      const min = k.radius + KINDS[o.kind].radius;
      if (dd > 0 && dd < min) {
        t.x += (dx / dd) * (min - dd);
        t.y += (dy / dd) * (min - dd);
        pushOut(w, t);
      }
    }
    // A bump against a wall or another tank takes the speed away.
    const moved = Math.hypot(t.x - x0, t.y - y0);
    if (moved < Math.abs(dist) * 0.4) t.v *= 0.5;
    t.odo += moved;
    t.moving = moved > 1e-4;
  }
  t.vx = dt > 0 ? (t.x - x0) / dt : 0;
  t.vy = dt > 0 ? (t.y - y0) / dt : 0;
}

/** Swings the turret towards an angle. */
export function aimTurret(w: World, id: number, angle: number, dt: number): void {
  const t = w.tanks[id];
  if (!t.alive) return;
  const d = angleDiff(t.turret, angle);
  t.turret += Math.sign(d) * Math.min(Math.abs(d), TURRET_TURN * dt);
}

export const ownShells = (w: World, id: number): number => w.shells.filter((s) => s.owner === id && !s.dead).length;

/** Fires from the turret if loaded. Returns true if a shell left the barrel. The tank kicks back a little. */
export function fire(w: World, id: number, events?: TankEvent[]): boolean {
  const t = w.tanks[id];
  if (!t.alive || t.cooldown > 0) return false;
  const k = KINDS[t.kind];
  if (k.maxShells <= 0) return false;
  const triple = t.power?.kind === "triple" || (t.kind === "warlord" && t.hp <= KINDS.warlord.hp / 2);
  const laser = t.power?.kind === "laser";
  if (!laser && t.power?.kind !== "triple" && ownShells(w, id) >= k.maxShells) return false;
  const angles = triple ? [t.turret - 0.2, t.turret, t.turret + 0.2] : [t.turret];
  const ev = events ?? [];
  for (const a of angles) {
    const speed = laser ? 13 : k.shellSpeed;
    const s: Shell = { id: w.nextShell++, owner: id, team: t.team, x: t.x, y: t.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, bounces: laser ? 3 : k.bounces, age: 0, laser, heavy: k.heavy, dead: false };
    // Out of the barrel: bounces off a wall the barrel is pushed against.
    moveShell(w, s, (k.radius + 0.22) / speed, ev, true);
    if (!s.dead) w.shells.push(s);
  }
  if (t.power && --t.power.shots <= 0) t.power = null;
  t.cooldown = k.reload;
  const kick = k.speed > 0 ? (k.heavy ? 1.6 : 0.9) : 0;
  t.kx -= Math.cos(t.turret) * kick;
  t.ky -= Math.sin(t.turret) * kick;
  events?.push({ type: "fire", tank: id, x: t.x + Math.cos(t.turret) * (k.radius + 0.3), y: t.y + Math.sin(t.turret) * (k.radius + 0.3), angle: t.turret });
  return true;
}

export function layMine(w: World, id: number, events?: TankEvent[]): boolean {
  const t = w.tanks[id];
  const k = KINDS[t.kind];
  if (!t.alive || w.mines.filter((m) => m.owner === id).length >= k.maxMines) return false;
  if (w.mines.some((m) => Math.hypot(m.x - t.x, m.y - t.y) < 0.8)) return false;
  w.mines.push({ x: t.x, y: t.y, owner: id, age: 0, fuse: 10 });
  events?.push({ type: "mineDrop", tank: id, x: t.x, y: t.y });
  return true;
}

/**
 * Moves a shell, ricocheting off blocks, crates and the edges. A shell with no bounces left pops on the next wall.
 * Sandbags and barrels stop a shell dead; when `live` the sandbag breaks and the barrel blows up (the shot tracer
 * passes `live = false` so looking ahead never changes the map).
 */
function moveShell(w: World, s: Shell, dt: number, ev: TankEvent[], live: boolean): void {
  const dist = Math.hypot(s.vx, s.vy) * dt;
  const n = Math.max(1, Math.ceil(dist / 0.05));
  for (let i = 0; i < n && !s.dead; i++) {
    s.x += (s.vx * dt) / n;
    s.y += (s.vy * dt) / n;
    let nx = 0;
    let ny = 0;
    let depth = 0;
    let hx = 0;
    let hy = 0;
    for (let ty = Math.floor(s.y - SHELL_R) - 1; ty <= Math.floor(s.y + SHELL_R) + 1; ty++) {
      for (let tx = Math.floor(s.x - SHELL_R) - 1; tx <= Math.floor(s.x + SHELL_R) + 1; tx++) {
        if (!solidForShell(tileAt(w, tx, ty))) continue;
        const p = circleRect(s.x, s.y, SHELL_R, { x: tx, y: ty, w: 1, h: 1 });
        if (p && p.depth > depth) {
          nx = p.nx;
          ny = p.ny;
          depth = p.depth;
          hx = tx;
          hy = ty;
        }
      }
    }
    if (depth > 0) {
      const dot = s.vx * nx + s.vy * ny;
      s.x += nx * depth;
      s.y += ny * depth;
      if (dot < 0) {
        const tile = tileAt(w, hx, hy);
        const inMap = hx >= 0 && hy >= 0 && hx < w.cols && hy < w.rows;
        const soft = inMap && (tile === SANDBAG || tile === BARREL || (tile === CRATE && !!s.heavy));
        if (soft || s.bounces <= 0) {
          s.dead = true;
          ev.push({ type: "pop", x: s.x, y: s.y });
          if (soft && live) {
            w.grid[hy * w.cols + hx] = FLOOR;
            ev.push({ type: "crateBreak", tx: hx, ty: hy, tile });
            if (tile === BARREL) w.blasts.push({ x: hx + 0.5, y: hy + 0.5, owner: s.owner, delay: 0 });
          }
          return;
        }
        s.bounces -= 1;
        s.vx -= 2 * dot * nx;
        s.vy -= 2 * dot * ny;
        ev.push({ type: "bounce", x: s.x, y: s.y });
      }
    }
  }
}

function damage(t: Tank, by: number, ev: TankEvent[]): void {
  if (!t.alive) return;
  if (t.shield > 0) {
    t.shield = 0;
    ev.push({ type: "shieldPop", tank: t.id, x: t.x, y: t.y });
    return;
  }
  t.hp -= 1;
  ev.push({ type: "hit", tank: t.id, x: t.x, y: t.y });
  if (t.hp <= 0) {
    t.alive = false;
    ev.push({ type: "tankDead", tank: t.id, by, x: t.x, y: t.y });
  }
}

/** In the campaign, players' shells never hurt their own side (the other player, the base, the truck). */
const friendly = (w: World, s: Shell, t: Tank): boolean => !w.versus && t.team === 0 && s.team === 0 && s.owner !== t.id;

/** A blast at (x, y): breaks crates, sandbags and barrels, hurts tanks close by and shoves the ones a bit further out. */
function blast(w: World, x: number, y: number, owner: number, ev: TankEvent[]): void {
  ev.push({ type: "explode", x, y });
  for (let ty = Math.floor(y - MINE_BLAST); ty <= Math.floor(y + MINE_BLAST); ty++) {
    for (let tx = Math.floor(x - MINE_BLAST); tx <= Math.floor(x + MINE_BLAST); tx++) {
      if (tx < 0 || ty < 0 || tx >= w.cols || ty >= w.rows) continue;
      const tile = w.grid[ty * w.cols + tx];
      if ((tile === CRATE || tile === SANDBAG || tile === BARREL) && Math.hypot(tx + 0.5 - x, ty + 0.5 - y) <= MINE_BLAST) {
        w.grid[ty * w.cols + tx] = FLOOR;
        ev.push({ type: "crateBreak", tx, ty, tile });
        if (tile === BARREL) w.blasts.push({ x: tx + 0.5, y: ty + 0.5, owner, delay: 0.14 });
      }
    }
  }
  const reach = MINE_BLAST + 1.4;
  for (const t of w.tanks) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < MINE_BLAST - 0.2) damage(t, owner, ev);
    if (t.alive && d < reach && d > 1e-6 && KINDS[t.kind].speed > 0) {
      const push = 5 * (1 - d / reach);
      t.kx += ((t.x - x) / d) * push;
      t.ky += ((t.y - y) / d) * push;
    }
  }
  for (const s of w.shells) if (Math.hypot(s.x - x, s.y - y) < MINE_BLAST) s.dead = true;
  for (const o of w.mines) if (o.fuse > 0 && Math.hypot(o.x - x, o.y - y) < MINE_BLAST) o.age = o.fuse; // chain
}

const POWERS: Power[] = ["laser", "triple", "shield", "speed"];

/** Advances shells, mines, blasts, power-ups, reinforcements and timers. Returns what happened, for effects and sounds. */
export function step(w: World, dt: number): TankEvent[] {
  const ev: TankEvent[] = [];
  w.time += dt;
  // reinforcements
  while (w.waves.length && w.waves[0].at <= w.time) {
    for (const s of w.waves.shift()!.spawn) {
      const t = addTank(w, s.kind, s.x, s.y, 1, -1, s.x < w.cols / 2 ? 0 : Math.PI);
      ev.push({ type: "spawn", tank: t.id, x: t.x, y: t.y });
    }
  }
  const fade = Math.exp(-KNOCK_FADE * dt);
  for (const t of w.tanks) {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.shield = Math.max(0, t.shield - dt);
    t.speedBoost = Math.max(0, t.speedBoost - dt);
    if (t.alive && (Math.abs(t.kx) > 0.02 || Math.abs(t.ky) > 0.02)) shift(w, t, t.kx * dt, t.ky * dt);
    t.kx *= fade;
    t.ky *= fade;
  }
  for (const s of w.shells) {
    s.age += dt;
    moveShell(w, s, dt, ev, true);
    if (s.age > 14) s.dead = true;
  }
  // shells meeting shells
  for (let i = 0; i < w.shells.length; i++) {
    const a = w.shells[i];
    if (a.dead) continue;
    for (let j = i + 1; j < w.shells.length; j++) {
      const b = w.shells[j];
      if (b.dead || Math.hypot(a.x - b.x, a.y - b.y) > SHELL_R * 2.4) continue;
      a.dead = b.dead = true;
      ev.push({ type: "shellsCollide", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      break;
    }
  }
  // shells hitting tanks and mines
  for (const s of w.shells) {
    if (s.dead) continue;
    for (const t of w.tanks) {
      if (!t.alive || friendly(w, s, t)) continue;
      if (t.id === s.owner && s.age < 0.15) continue;
      if (Math.hypot(t.x - s.x, t.y - s.y) < KINDS[t.kind].radius + SHELL_R) {
        s.dead = true;
        damage(t, s.owner, ev);
        if (t.alive && KINDS[t.kind].speed > 0) {
          // an armoured tank that survives the hit is knocked back
          t.kx += s.vx * 0.3;
          t.ky += s.vy * 0.3;
        }
        break;
      }
    }
    if (s.dead) continue;
    for (const m of w.mines) {
      if (m.fuse > 0 && Math.hypot(m.x - s.x, m.y - s.y) < 0.35) {
        s.dead = true;
        m.age = m.fuse;
      }
    }
  }
  w.shells = w.shells.filter((s) => !s.dead);
  // mines: fuse, or a tank driving close once armed
  for (const m of w.mines) {
    if (m.fuse <= 0) continue;
    m.age += dt;
    const near = m.age > 1.2 && w.tanks.some((t) => t.alive && Math.hypot(t.x - m.x, t.y - m.y) < 0.75);
    if (m.age >= m.fuse || near) {
      m.fuse = -1;
      blast(w, m.x, m.y, m.owner, ev);
    }
  }
  w.mines = w.mines.filter((m) => m.fuse > 0);
  // barrels
  for (const b of w.blasts) b.delay -= dt;
  for (let guard = 0; guard < 40 && w.blasts.some((b) => b.delay <= 0); guard++) {
    const b = w.blasts.splice(w.blasts.findIndex((q) => q.delay <= 0), 1)[0];
    blast(w, b.x, b.y, b.owner, ev);
  }
  w.shells = w.shells.filter((s) => !s.dead);
  // power-up crates (Versus)
  if (w.versus) {
    w.pickupTimer -= dt;
    if (w.pickupTimer <= 0 && w.pickups.length < 2) {
      w.pickupTimer = 8;
      for (let k = 0; k < 40; k++) {
        const tx = Math.floor(w.rng() * w.cols);
        const ty = Math.floor(w.rng() * w.rows);
        const x = tx + 0.5;
        const y = ty + 0.5;
        if (w.grid[ty * w.cols + tx] !== FLOOR || w.tanks.some((t) => t.alive && Math.hypot(t.x - x, t.y - y) < 2.5)) continue;
        w.pickups.push({ x, y, kind: POWERS[Math.floor(w.rng() * POWERS.length)], age: 0 });
        break;
      }
    }
  }
  for (const p of w.pickups) p.age += dt;
  w.pickups = w.pickups.filter((p) => {
    const t = w.tanks.find((q) => q.alive && KINDS[q.kind].maxShells > 0 && Math.hypot(q.x - p.x, q.y - p.y) < 0.75);
    if (!t) return p.age < 20;
    if (p.kind === "shield") t.shield = 10;
    else if (p.kind === "speed") t.speedBoost = 8;
    else t.power = { kind: p.kind, shots: p.kind === "laser" ? 4 : 6 };
    ev.push({ type: "pickup", tank: t.id, kind: p.kind });
    return false;
  });
  return ev;
}

/**
 * Follows a shell fired from (x, y) at `angle` with `bounces` ricochets. Returns its path (start, each bounce, end)
 * and the first tank it would hit (-1 for none). The firing tank (`self`) is ignored until the shell has left it.
 */
export function traceShot(w: World, x: number, y: number, angle: number, bounces: number, self: number, maxLen = 40): { points: Pt[]; hit: number } {
  const s: Shell = { id: 0, owner: self, team: -1, x, y, vx: Math.cos(angle), vy: Math.sin(angle), bounces, age: 0, laser: false, dead: false };
  const points: Pt[] = [{ x, y }];
  const ev: TankEvent[] = [];
  const stepLen = 0.06;
  for (let travelled = 0; travelled < maxLen && !s.dead; travelled += stepLen) {
    ev.length = 0;
    moveShell(w, s, stepLen, ev, false);
    if (ev.some((e) => e.type === "bounce")) points.push({ x: s.x, y: s.y });
    if (s.dead) break;
    for (const t of w.tanks) {
      if (!t.alive) continue;
      if (t.id === self && travelled < KINDS[t.kind].radius + 0.4) continue;
      if (Math.hypot(t.x - s.x, t.y - s.y) < KINDS[t.kind].radius + SHELL_R) {
        points.push({ x: s.x, y: s.y });
        return { points, hit: t.id };
      }
    }
  }
  points.push({ x: s.x, y: s.y });
  return { points, hit: -1 };
}

export const aliveTeams = (w: World): Set<number> => new Set(w.tanks.filter((t) => t.alive).map((t) => t.team));

/** Enemies still to beat, counting reinforcements that have not arrived yet. */
export const enemiesLeft = (w: World): number => w.tanks.filter((t) => t.alive && t.team === 1).length + w.waves.reduce((n, v) => n + v.spawn.length, 0);
/** The base or truck the players must protect, if the mission has one. */
export const ward = (w: World): Tank | undefined => w.tanks.find((t) => t.kind === "base" || t.kind === "truck");

/** How a campaign mission stands: still going, won, or lost (and why). */
export function missionStatus(w: World): { state: "play" | "won" | "lost"; why: string } {
  if (!w.tanks.some((t) => t.alive && t.kind === "player" && t.team === 0)) return { state: "lost", why: "Tank destroyed!" };
  const guard = ward(w);
  if (guard && !guard.alive) return { state: "lost", why: guard.kind === "base" ? "The base was destroyed!" : "The truck was destroyed!" };
  if (w.goal === "timed" && w.time > w.limit) return { state: "lost", why: "Out of time!" };
  if (w.goal === "escort" && guard && w.exit) {
    return Math.hypot(guard.x - w.exit.x, guard.y - w.exit.y) < 0.6 ? { state: "won", why: "" } : { state: "play", why: "" };
  }
  return enemiesLeft(w) === 0 ? { state: "won", why: "" } : { state: "play", why: "" };
}
