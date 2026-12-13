/**
 * Aurora Breach combat rules: first-person movement, weapons, enemies and projectiles.
 * Pure TypeScript — no three.js, no DOM. Coordinates: x right, z forward on the map, y up.
 */
import { angleDiff, clamp, mulberry32, type Rng } from "../kit/math";
import { CHAR_ENEMY, STAGES, type EnemyKind, type StageDef, type WeaponId } from "./stages";

export const TILE = 2;
export const PLAYER_R = 0.35;
export const PLAYER_H = 1.55;
export const PLAYER_EYE = 1.45;
export const PLAYER_SPEED = 5.2;
export const PLAYER_HP = 100;
export const MAX_AMMO = 120;

export type WeaponDef = {
  id: WeaponId;
  name: string;
  damage: number;
  /** Seconds between shots. */
  cooldown: number;
  /** Projectile speed (0 = hitscan). */
  speed: number;
  /** Spread half-angle in radians. */
  spread: number;
  pellets: number;
  /** Ammo spent per shot. */
  cost: number;
  /** Explosion radius (0 = none). */
  blast: number;
  color: number;
};

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pulse: { id: "pulse", name: "Pulse Blaster", damage: 22, cooldown: 0.22, speed: 28, spread: 0.02, pellets: 1, cost: 1, blast: 0, color: 0x38bdf8 },
  scatter: { id: "scatter", name: "Scatter Shot", damage: 12, cooldown: 0.55, speed: 22, spread: 0.18, pellets: 5, cost: 3, blast: 0, color: 0xfbbf24 },
  rail: { id: "rail", name: "Rail Lance", damage: 70, cooldown: 0.9, speed: 0, spread: 0, pellets: 1, cost: 4, blast: 0, color: 0xa78bfa },
  nova: { id: "nova", name: "Nova Charge", damage: 45, cooldown: 1.35, speed: 14, spread: 0.04, pellets: 1, cost: 8, blast: 2.8, color: 0xfb7185 },
};

export type EnemyDef = {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  /** Seconds between attacks. */
  fireRate: number;
  /** Prefer keeping this distance. */
  preferRange: number;
  color: number;
  score: number;
  /** If true, faces player and shoots projectiles. */
  ranged: boolean;
};

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  spark: { kind: "spark", name: "Spark Drone", hp: 40, speed: 2.4, radius: 0.45, damage: 8, fireRate: 1.1, preferRange: 6, color: 0xf97316, score: 50, ranged: true },
  mite: { kind: "mite", name: "Swarm Mite", hp: 18, speed: 4.2, radius: 0.3, damage: 10, fireRate: 0.7, preferRange: 1.2, color: 0x84cc16, score: 30, ranged: false },
  shield: { kind: "shield", name: "Shield Beetle", hp: 90, speed: 1.6, radius: 0.55, damage: 12, fireRate: 1.4, preferRange: 4, color: 0x64748b, score: 80, ranged: true },
  rail: { kind: "rail", name: "Rail Orb", hp: 35, speed: 1.1, radius: 0.4, damage: 18, fireRate: 1.8, preferRange: 10, color: 0x22d3ee, score: 90, ranged: true },
  sentinel: { kind: "sentinel", name: "Echo Sentinel", hp: 140, speed: 2.0, radius: 0.6, damage: 16, fireRate: 0.85, preferRange: 5, color: 0xc026d3, score: 150, ranged: true },
  heart: { kind: "heart", name: "Chronophage Heart", hp: 520, speed: 0.6, radius: 1.1, damage: 22, fireRate: 0.55, preferRange: 7, color: 0xef4444, score: 1000, ranged: true },
};

export type Cell = 0 | 1;
export type PickupKind = "health" | "ammo" | WeaponId;

export type Level = {
  cols: number;
  rows: number;
  /** 1 = wall. */
  grid: Uint8Array;
  player: { x: number; z: number };
  enemies: { x: number; z: number; kind: EnemyKind }[];
  pickups: { x: number; z: number; kind: PickupKind }[];
  core: { x: number; z: number } | null;
  stage: StageDef;
};

export function parseStage(stage: StageDef): Level {
  const rows = stage.map;
  const cols = rows[0].length;
  const grid = new Uint8Array(cols * rows.length);
  const L: Level = {
    cols,
    rows: rows.length,
    grid,
    player: { x: TILE, z: TILE },
    enemies: [],
    pickups: [],
    core: null,
    stage,
  };
  rows.forEach((row, rz) => {
    for (let cx = 0; cx < cols; cx++) {
      const ch = row[cx] ?? "#";
      const x = (cx + 0.5) * TILE;
      const z = (rz + 0.5) * TILE;
      if (ch === "#") grid[rz * cols + cx] = 1;
      else if (ch === "1") L.player = { x, z };
      else if (CHAR_ENEMY[ch]) L.enemies.push({ x, z, kind: CHAR_ENEMY[ch] });
      else if (ch === "+") L.pickups.push({ x, z, kind: "health" });
      else if (ch === "*") L.pickups.push({ x, z, kind: "ammo" });
      else if (ch === "B") L.pickups.push({ x, z, kind: "pulse" });
      else if (ch === "S") L.pickups.push({ x, z, kind: "scatter" });
      else if (ch === "R") L.pickups.push({ x, z, kind: "rail" });
      else if (ch === "N") L.pickups.push({ x, z, kind: "nova" });
      else if (ch === "C") L.core = { x, z };
    }
  });
  return L;
}

export type Player = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  ammo: number;
  weapon: WeaponId;
  owned: WeaponId[];
  cooldown: number;
  invuln: number;
  score: number;
};

export type Enemy = {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  hp: number;
  cooldown: number;
  alive: boolean;
  /** Facing yaw for visuals. */
  yaw: number;
};

export type Shot = {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  blast: number;
  life: number;
  fromPlayer: boolean;
  color: number;
  /** Hitscan marker: if true, resolved immediately on spawn. */
  hitscan?: boolean;
};

export type Pickup = {
  id: number;
  x: number;
  z: number;
  kind: PickupKind;
  taken: boolean;
};

export type World = {
  level: Level;
  player: Player;
  enemies: Enemy[];
  shots: Shot[];
  pickups: Pickup[];
  coreSealed: boolean;
  time: number;
  wave: number;
  wavesLeft: number;
  nextId: number;
  rng: Rng;
  /** Soft slow zones (cryo fog) — multipliers applied in step. */
  slow: number;
  won: boolean;
  lost: boolean;
};

export type GameEvent =
  | { type: "shoot"; weapon: WeaponId; fromPlayer: boolean }
  | { type: "hit"; x: number; y: number; z: number; fromPlayer: boolean }
  | { type: "kill"; kind: EnemyKind; x: number; y: number; z: number; score: number }
  | { type: "hurt"; hp: number }
  | { type: "pickup"; kind: PickupKind }
  | { type: "core" }
  | { type: "wave"; n: number }
  | { type: "win" }
  | { type: "lose" };

export function createWorld(stageIndex: number, seed = 1): World {
  const stage = STAGES[clamp(stageIndex, 0, STAGES.length - 1)];
  const level = parseStage(stage);
  const owned = [...stage.unlock];
  let nextId = 1;
  const enemies: Enemy[] = level.enemies.map((e) => {
    const def = ENEMIES[e.kind];
    return {
      id: nextId++,
      kind: e.kind,
      x: e.x,
      y: def.radius,
      z: e.z,
      hp: def.hp,
      cooldown: 0.4 + (nextId % 5) * 0.15,
      alive: true,
      yaw: 0,
    };
  });
  const pickups: Pickup[] = level.pickups.map((p) => ({ id: nextId++, x: p.x, z: p.z, kind: p.kind, taken: false }));
  // Seed a heal potion beside every other foe so vials sit near/on packs from the start.
  const rng = mulberry32(seed + stage.id * 997);
  enemies.forEach((e, i) => {
    if (i % 2 !== 0) return;
    const ox = (rng() - 0.5) * 1.1;
    const oz = (rng() - 0.5) * 1.1;
    let px = e.x + ox;
    let pz = e.z + oz;
    if (wallAt(level, px, pz)) {
      px = e.x;
      pz = e.z;
    }
    pickups.push({ id: nextId++, x: px, z: pz, kind: "health", taken: false });
  });
  const weapon = owned.includes("pulse") ? "pulse" : owned[0];
  return {
    level,
    player: {
      x: level.player.x,
      y: PLAYER_EYE,
      z: level.player.z,
      yaw: 0,
      pitch: 0,
      hp: PLAYER_HP,
      ammo: 60,
      weapon,
      owned,
      cooldown: 0,
      invuln: 0,
      score: 0,
    },
    enemies,
    shots: [],
    pickups,
    coreSealed: false,
    time: 0,
    wave: 0,
    wavesLeft: stage.waves ?? 0,
    nextId,
    rng,
    slow: stage.id === 7 ? 0.72 : 1,
    won: false,
    lost: false,
  };
}

export function wallAt(level: Level, x: number, z: number): boolean {
  const cx = Math.floor(x / TILE);
  const cz = Math.floor(z / TILE);
  if (cx < 0 || cz < 0 || cx >= level.cols || cz >= level.rows) return true;
  return level.grid[cz * level.cols + cx] === 1;
}

/** Move a circle of radius r through the grid, sliding along walls. */
export function moveCircle(level: Level, x: number, z: number, dx: number, dz: number, r: number): { x: number; z: number } {
  let nx = x + dx;
  let nz = z;
  if (blocked(level, nx, nz, r)) {
    nx = x;
  }
  nz = z + dz;
  if (blocked(level, nx, nz, r)) {
    nz = z;
  }
  // Corner catch: if both axes blocked independently but diagonal free-ish, stay put.
  if (blocked(level, nx, nz, r)) return { x, z };
  return { x: nx, z: nz };
}

function blocked(level: Level, x: number, z: number, r: number): boolean {
  // Sample the four corners of the bounding square.
  for (const ox of [-r, r]) {
    for (const oz of [-r, r]) {
      if (wallAt(level, x + ox, z + oz)) return true;
    }
  }
  return false;
}

export type Input = {
  forward: number;
  strafe: number;
  lookX: number;
  lookY: number;
  fire: boolean;
  /** Cycle weapon: -1 prev, +1 next, 0 none. */
  cycle: number;
  /** Direct weapon select by index into owned, or -1. */
  select: number;
};

function aimDir(yaw: number, pitch: number): { x: number; y: number; z: number } {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}

function spawnShot(w: World, from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, def: WeaponDef, fromPlayer: boolean): Shot {
  const speed = def.speed || 80;
  return {
    id: w.nextId++,
    x: from.x,
    y: from.y,
    z: from.z,
    vx: dir.x * speed,
    vy: dir.y * speed,
    vz: dir.z * speed,
    damage: def.damage,
    blast: def.blast,
    life: def.speed === 0 ? 0.05 : 2.2,
    fromPlayer,
    color: def.color,
    hitscan: def.speed === 0,
  };
}

function applySpread(dir: { x: number; y: number; z: number }, spread: number, rng: Rng): { x: number; y: number; z: number } {
  if (spread <= 0) return dir;
  const yaw = (rng() * 2 - 1) * spread;
  const pitch = (rng() * 2 - 1) * spread;
  // Small orthogonal jitter in yaw/pitch space.
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const bx = dir.x / len;
  const by = dir.y / len;
  const bz = dir.z / len;
  // Build a rough orthonormal basis.
  const ux = -bz;
  const uz = bx;
  const ul = Math.hypot(ux, uz) || 1;
  const rx = ux / ul;
  const rz = uz / ul;
  const px = by * rz;
  const py = rz * bx - rx * bz;
  const pz = -by * rx;
  const pl = Math.hypot(px, py, pz) || 1;
  const nx = bx + rx * yaw + (px / pl) * pitch;
  const ny = by + (py / pl) * pitch;
  const nz = bz + rz * yaw + (pz / pl) * pitch;
  const n = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / n, y: ny / n, z: nz / n };
}

function fireWeapon(w: World, events: GameEvent[]): void {
  const p = w.player;
  const def = WEAPONS[p.weapon];
  if (p.cooldown > 0 || p.ammo < def.cost) return;
  p.cooldown = def.cooldown;
  p.ammo -= def.cost;
  const base = aimDir(p.yaw, p.pitch);
  const origin = { x: p.x, y: p.y, z: p.z };
  for (let i = 0; i < def.pellets; i++) {
    const dir = applySpread(base, def.spread, w.rng);
    const shot = spawnShot(w, origin, dir, def, true);
    w.shots.push(shot);
    if (shot.hitscan) resolveHitscan(w, shot, events);
  }
  events.push({ type: "shoot", weapon: p.weapon, fromPlayer: true });
}

function resolveHitscan(w: World, shot: Shot, events: GameEvent[]): void {
  const max = 40;
  const steps = 80;
  const dx = shot.vx / 80;
  const dy = shot.vy / 80;
  const dz = shot.vz / 80;
  let x = shot.x;
  let y = shot.y;
  let z = shot.z;
  for (let i = 0; i < steps; i++) {
    x += (dx * max) / steps;
    y += (dy * max) / steps;
    z += (dz * max) / steps;
    if (y < 0.05 || y > 4 || wallAt(w.level, x, z)) {
      events.push({ type: "hit", x, y, z, fromPlayer: shot.fromPlayer });
      applyBlast(w, x, y, z, shot, events);
      shot.life = 0;
      return;
    }
    if (shot.fromPlayer) {
      for (const e of w.enemies) {
        if (!e.alive) continue;
        if (hitEnemy(e, x, y, z)) {
          hurtEnemy(w, e, shot.damage, events);
          events.push({ type: "hit", x, y, z, fromPlayer: true });
          applyBlast(w, x, y, z, shot, events);
          shot.life = 0;
          return;
        }
      }
    }
  }
  shot.life = 0;
}

function applyBlast(w: World, x: number, y: number, z: number, shot: Shot, events: GameEvent[]): void {
  if (shot.blast <= 0 || !shot.fromPlayer) return;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - x, e.y - y, e.z - z);
    if (d <= shot.blast + ENEMIES[e.kind].radius) {
      const falloff = 1 - d / (shot.blast + 0.01);
      hurtEnemy(w, e, shot.damage * 0.65 * falloff, events);
    }
  }
}

/** Horizontal hit with a tall vertical slab so eye-height shots connect with short foes. */
function hitEnemy(e: Enemy, x: number, y: number, z: number): boolean {
  const def = ENEMIES[e.kind];
  const top = e.kind === "heart" ? def.radius * 2.2 : Math.max(def.radius * 2.2, 1.7);
  if (y < 0 || y > top + 0.35) return false;
  return Math.hypot(e.x - x, e.z - z) <= def.radius + 0.2;
}

/** Chance a defeated foe drops a heal potion at/near its corpse. */
export const POTION_DROP_CHANCE = 0.55;
export const POTION_HEAL = 35;

function spawnHealPotion(w: World, x: number, z: number): void {
  // Nudge off walls so the vial sits on walkable floor.
  let px = x + (w.rng() - 0.5) * 0.7;
  let pz = z + (w.rng() - 0.5) * 0.7;
  if (wallAt(w.level, px, pz)) {
    px = x;
    pz = z;
  }
  w.pickups.push({ id: w.nextId++, x: px, z: pz, kind: "health", taken: false });
}

function hurtEnemy(w: World, e: Enemy, dmg: number, events: GameEvent[]): void {
  if (!e.alive) return;
  // Shield beetles take half from front — approximate by facing.
  let dealt = dmg;
  if (e.kind === "shield") {
    const toPlayer = Math.atan2(w.player.x - e.x, w.player.z - e.z);
    if (Math.abs(angleDiff(e.yaw, toPlayer)) < 1.2) dealt *= 0.45;
  }
  e.hp -= dealt;
  if (e.hp <= 0) {
    e.alive = false;
    const def = ENEMIES[e.kind];
    w.player.score += def.score;
    events.push({ type: "kill", kind: e.kind, x: e.x, y: e.y, z: e.z, score: def.score });
    // Heal potions: heart always drops; other foes drop often.
    const chance = e.kind === "heart" ? 1 : POTION_DROP_CHANCE;
    if (w.rng() < chance) spawnHealPotion(w, e.x, e.z);
  }
}

function hurtPlayer(w: World, dmg: number, events: GameEvent[]): void {
  if (w.player.invuln > 0 || w.won || w.lost) return;
  w.player.hp = Math.max(0, w.player.hp - dmg);
  w.player.invuln = 0.55;
  events.push({ type: "hurt", hp: w.player.hp });
  if (w.player.hp <= 0) {
    w.lost = true;
    events.push({ type: "lose" });
  }
}

function cycleWeapon(p: Player, dir: number): void {
  if (p.owned.length < 2) return;
  const i = p.owned.indexOf(p.weapon);
  const n = (i + dir + p.owned.length * 8) % p.owned.length;
  p.weapon = p.owned[n];
}

function tryPickups(w: World, events: GameEvent[]): void {
  const p = w.player;
  for (const pk of w.pickups) {
    if (pk.taken) continue;
    if (Math.hypot(pk.x - p.x, pk.z - p.z) > 0.85) continue;
    pk.taken = true;
    if (pk.kind === "health") p.hp = Math.min(PLAYER_HP, p.hp + POTION_HEAL);
    else if (pk.kind === "ammo") p.ammo = Math.min(MAX_AMMO, p.ammo + 30);
    else if (!p.owned.includes(pk.kind)) {
      p.owned.push(pk.kind);
      p.weapon = pk.kind;
    } else {
      p.ammo = Math.min(MAX_AMMO, p.ammo + 15);
      p.weapon = pk.kind;
    }
    events.push({ type: "pickup", kind: pk.kind });
  }
}

function trySealCore(w: World, events: GameEvent[]): void {
  const c = w.level.core;
  if (!c || w.coreSealed) return;
  if (aliveCount(w) > 0) return;
  if (Math.hypot(c.x - w.player.x, c.z - w.player.z) > 1.4) return;
  w.coreSealed = true;
  events.push({ type: "core" });
  w.won = true;
  events.push({ type: "win" });
}

export function aliveCount(w: World): number {
  return w.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);
}

function spawnWave(w: World, events: GameEvent[]): void {
  if (w.wavesLeft <= 0 || aliveCount(w) > 0) return;
  w.wavesLeft -= 1;
  w.wave += 1;
  events.push({ type: "wave", n: w.wave });
  const kinds: EnemyKind[] = w.level.stage.id >= 9 ? ["mite", "spark", "shield", "mite"] : ["spark", "mite", "spark"];
  const open: { x: number; z: number }[] = [];
  for (let cz = 1; cz < w.level.rows - 1; cz++) {
    for (let cx = 1; cx < w.level.cols - 1; cx++) {
      if (w.level.grid[cz * w.level.cols + cx]) continue;
      const x = (cx + 0.5) * TILE;
      const z = (cz + 0.5) * TILE;
      if (Math.hypot(x - w.player.x, z - w.player.z) < 4) continue;
      open.push({ x, z });
    }
  }
  for (let i = 0; i < 4 + w.wave; i++) {
    if (!open.length) break;
    const spot = open[Math.floor(w.rng() * open.length)];
    const kind = kinds[i % kinds.length];
    const def = ENEMIES[kind];
    w.enemies.push({
      id: w.nextId++,
      kind,
      x: spot.x,
      y: def.radius,
      z: spot.z,
      hp: def.hp * (1 + w.wave * 0.15),
      cooldown: 0.5,
      alive: true,
      yaw: 0,
    });
  }
}

function updateEnemies(w: World, dt: number, events: GameEvent[]): void {
  const p = w.player;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const def = ENEMIES[e.kind];
    e.cooldown = Math.max(0, e.cooldown - dt);
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    e.yaw = Math.atan2(dx, dz);

    // Move toward / keep range.
    let wish = 0;
    if (dist > def.preferRange + 0.4) wish = 1;
    else if (dist < def.preferRange - 0.6 && def.ranged) wish = -0.55;
    else if (!def.ranged && dist > def.radius + PLAYER_R + 0.05) wish = 1;

    if (wish !== 0) {
      const speed = def.speed * w.slow;
      const mx = (dx / dist) * wish * speed * dt;
      const mz = (dz / dist) * wish * speed * dt;
      const moved = moveCircle(w.level, e.x, e.z, mx, mz, def.radius * 0.9);
      e.x = moved.x;
      e.z = moved.z;
    }

    // Attack.
    if (e.cooldown > 0) continue;
    if (!def.ranged) {
      if (dist <= def.radius + PLAYER_R + 0.25) {
        e.cooldown = def.fireRate;
        hurtPlayer(w, def.damage, events);
      }
      continue;
    }
    if (dist > def.preferRange + 4) continue;
    // Line of sight: sample along the path.
    if (!hasLos(w.level, e.x, e.z, p.x, p.z)) continue;
    e.cooldown = def.fireRate;
    const eye = { x: e.x, y: def.radius + 0.35, z: e.z };
    const to = aimDir(Math.atan2(p.x - e.x, p.z - e.z), Math.atan2(p.y - eye.y, dist) * 0.85);
    const shotDef: WeaponDef = {
      id: "pulse",
      name: "enemy",
      damage: def.damage,
      cooldown: def.fireRate,
      speed: e.kind === "rail" ? 0 : e.kind === "heart" ? 16 : 12,
      spread: e.kind === "heart" ? 0.08 : 0.03,
      pellets: e.kind === "heart" ? 3 : 1,
      cost: 0,
      blast: 0,
      color: def.color,
    };
    for (let i = 0; i < shotDef.pellets; i++) {
      const dir = applySpread(to, shotDef.spread, w.rng);
      const shot = spawnShot(w, eye, dir, shotDef, false);
      w.shots.push(shot);
      if (shot.hitscan) {
        // Enemy hitscan vs player.
        if (dist < 28 && hasLos(w.level, e.x, e.z, p.x, p.z)) {
          hurtPlayer(w, shot.damage, events);
          events.push({ type: "hit", x: p.x, y: p.y, z: p.z, fromPlayer: false });
        }
        shot.life = 0;
      }
    }
    events.push({ type: "shoot", weapon: "pulse", fromPlayer: false });
  }
}

export function hasLos(level: Level, x0: number, z0: number, x1: number, z1: number): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(4, Math.ceil(dist / 0.35));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (wallAt(level, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
  }
  return true;
}

function updateShots(w: World, dt: number, events: GameEvent[]): void {
  const keep: Shot[] = [];
  for (const s of w.shots) {
    if (s.hitscan || s.life <= 0) continue;
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.y < 0.05 || s.y > 5 || wallAt(w.level, s.x, s.z)) {
      events.push({ type: "hit", x: s.x, y: s.y, z: s.z, fromPlayer: s.fromPlayer });
      applyBlast(w, s.x, s.y, s.z, s, events);
      continue;
    }
    if (s.fromPlayer) {
      let hit = false;
      for (const e of w.enemies) {
        if (!e.alive) continue;
        if (hitEnemy(e, s.x, s.y, s.z)) {
          hurtEnemy(w, e, s.damage, events);
          events.push({ type: "hit", x: s.x, y: s.y, z: s.z, fromPlayer: true });
          applyBlast(w, s.x, s.y, s.z, s, events);
          hit = true;
          break;
        }
      }
      if (hit) continue;
    } else {
      const p = w.player;
      if (Math.hypot(p.x - s.x, p.z - s.z) <= PLAYER_R + 0.25 && Math.abs(p.y - s.y) < 1.2) {
        hurtPlayer(w, s.damage, events);
        events.push({ type: "hit", x: s.x, y: s.y, z: s.z, fromPlayer: false });
        continue;
      }
    }
    if (s.life > 0) keep.push(s);
  }
  w.shots = keep;
}

export function step(w: World, input: Input, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (w.won || w.lost) return events;
  const t = Math.min(dt, 1 / 20);
  w.time += t;
  const p = w.player;
  p.cooldown = Math.max(0, p.cooldown - t);
  p.invuln = Math.max(0, p.invuln - t);

  p.yaw += input.lookX;
  p.pitch = clamp(p.pitch + input.lookY, -1.2, 1.2);

  if (input.cycle) cycleWeapon(p, input.cycle);
  if (input.select >= 0 && input.select < p.owned.length) p.weapon = p.owned[input.select];

  const speed = PLAYER_SPEED * w.slow;
  const f = input.forward;
  const s = input.strafe;
  const len = Math.hypot(f, s);
  const nf = len > 1 ? f / len : f;
  const ns = len > 1 ? s / len : s;
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const dx = (sin * nf + cos * ns) * speed * t;
  const dz = (cos * nf - sin * ns) * speed * t;
  const moved = moveCircle(w.level, p.x, p.z, dx, dz, PLAYER_R);
  p.x = moved.x;
  p.z = moved.z;

  if (input.fire) fireWeapon(w, events);

  tryPickups(w, events);
  updateEnemies(w, t, events);
  updateShots(w, t, events);
  spawnWave(w, events);
  trySealCore(w, events);

  // After last wave + all dead + near core — handled in trySealCore.
  // If no core exists, winning by clearing all enemies:
  if (!w.level.core && aliveCount(w) === 0 && w.wavesLeft <= 0 && !w.won) {
    w.won = true;
    events.push({ type: "win" });
  }

  return events;
}

/** Reachability BFS for tests: floor cells from player spawn. */
export function reachable(level: Level): Set<number> {
  const start = Math.floor(level.player.z / TILE) * level.cols + Math.floor(level.player.x / TILE);
  const seen = new Set<number>([start]);
  const q = [start];
  while (q.length) {
    const c = q.shift()!;
    const cx = c % level.cols;
    const cz = Math.floor(c / level.cols);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= level.cols || nz >= level.rows) continue;
      const n = nz * level.cols + nx;
      if (seen.has(n) || level.grid[n]) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return seen;
}
