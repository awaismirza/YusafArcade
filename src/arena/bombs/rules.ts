/**
 * Bomb Blast rules: a Bomberman-style grid game. Pure: no three.js, no DOM.
 * Grid cells are addressed by index i = y * W + x. Players move from cell to cell.
 *
 * Arenas add floor tiles (ice, conveyor belts, teleporters), extra power-ups (kick, pierce, shield) and a
 * sudden-death shrink that closes the arena in from the outside.
 */
import { mulberry32, Rng } from "../kit/math";

export const W = 13;
export const H = 11;
export const FUSE = 2.5;
export const FLAME_TIME = 0.55;
export const EMPTY = 0;
export const PILLAR = 1;
export const CRATE = 2;

/** Floor tiles (under crates and players). */
export const F_PLAIN = 0;
export const F_ICE = 1;
export const F_BELT_R = 2;
export const F_BELT_L = 3;
export const F_BELT_D = 4;
export const F_BELT_U = 5;
export const F_TELE = 6;
const BELT_DIR: Record<number, [number, number]> = { [F_BELT_R]: [1, 0], [F_BELT_L]: [-1, 0], [F_BELT_D]: [0, 1], [F_BELT_U]: [0, -1] };
export const beltDir = (f: number): [number, number] | null => BELT_DIR[f] ?? null;
/** Cells per second a belt carries a player or a bomb, and how fast a kicked bomb slides. */
export const BELT_SPEED = 2;
export const KICK_SPEED = 7;
/** Rings of cells the sudden-death shrink closes (the middle 7 x 5 stays open). */
export const SHRINK_RINGS = 3;

export type Power = "bomb" | "fire" | "speed" | "kick" | "pierce" | "shield";
export type PillarStyle = "grid" | "open" | "rooms";
/** The part of a stage the rules need. Rectangles are [x, y, w, h]. */
export type Arena = {
  pillars?: PillarStyle;
  /** Chance that a free cell starts with a crate on it. */
  crates?: number;
  ice?: [number, number, number, number][];
  belts?: [number, number, number, number, number][];
  /** Teleporter pairs: [x1, y1, x2, y2]. */
  teles?: [number, number, number, number][];
  /** Seconds until sudden death starts, and seconds between closing cells. Leave out for no shrink. */
  shrinkAt?: number;
  shrinkStep?: number;
  /** Power-ups found here on top of bomb, fire and speed. */
  powers?: Power[];
};

export type Player = {
  id: number;
  /** Cell the player is leaving (x, y) and the cell it is moving to (tx, ty); t goes 0..1 between them. */
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  dir: [number, number];
  speed: number;
  /** Speed multiplier for the current step (belts and ice). */
  mul: number;
  /** True while the player keeps moving from cell to cell (ice only lets go when something stops it). */
  sliding: boolean;
  /** Set after a teleport so the exit pad does not send the player straight back. */
  tpLock: boolean;
  maxBombs: number;
  range: number;
  kick: boolean;
  pierce: boolean;
  shield: boolean;
  /** Seconds of safety left after a shield pops. */
  inv: number;
  alive: boolean;
};
export type Bomb = { id: number; cell: number; owner: number; timer: number; range: number; pierce?: boolean; dir?: [number, number] | null; t?: number };
export type Flame = { cell: number; t: number };
export type Shrink = { at: number; step: number; order: number[]; next: number };
export type Game = {
  cells: Uint8Array;
  floor: Uint8Array;
  teles: Map<number, number>;
  hidden: Map<number, Power>;
  powers: Map<number, Power>;
  players: Player[];
  bombs: Bomb[];
  flames: Flame[];
  shrink: Shrink | null;
  nextBomb: number;
  time: number;
};
export type GameEvent =
  | { type: "explode"; cells: number[]; at: number; range: number }
  | { type: "crate"; cell: number }
  | { type: "dead"; player: number }
  | { type: "pickup"; player: number; power: Power }
  | { type: "kick"; player: number; cell: number }
  | { type: "teleport"; player: number; from: number; to: number }
  | { type: "shieldPop"; player: number }
  | { type: "sudden" }
  | { type: "close"; cell: number };

export const idx = (x: number, y: number): number => y * W + x;
export const cx = (i: number): number => i % W;
export const cy = (i: number): number => Math.floor(i / W);
const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H;
export const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
export const SPAWNS: [number, number][] = [
  [0, 0],
  [W - 1, H - 1],
  [W - 1, 0],
  [0, H - 1],
];

export function isPillar(x: number, y: number): boolean {
  return x % 2 === 1 && y % 2 === 1;
}

/** Where the fixed pillars stand for each arena style. */
export function pillarAt(style: PillarStyle, x: number, y: number): boolean {
  if (style === "open") return isPillar(x, y) && (x + y) % 4 === 2;
  if (style === "rooms") return isPillar(x, y) || (x === 6 && y % 2 === 1 && y !== 5) || (y === 5 && (x === 4 || x === 8));
  return isPillar(x, y);
}

/** Cells in the order sudden death closes them: a spiral in from the top-left corner. */
export function shrinkOrder(rings = SHRINK_RINGS): number[] {
  const out: number[] = [];
  for (let r = 0; r < rings; r++) {
    const x1 = W - 1 - r;
    const y1 = H - 1 - r;
    for (let x = r; x <= x1; x++) out.push(idx(x, r));
    for (let y = r + 1; y <= y1; y++) out.push(idx(x1, y));
    for (let x = x1 - 1; x >= r; x--) out.push(idx(x, y1));
    for (let y = y1 - 1; y > r; y--) out.push(idx(r, y));
  }
  return out;
}
const ringOf = (i: number): number => Math.min(cx(i), cy(i), W - 1 - cx(i), H - 1 - cy(i));

export function createGame(players: number, seed: number, arena: Arena = {}): Game {
  const rng = mulberry32(seed);
  const cells = new Uint8Array(W * H);
  const floor = new Uint8Array(W * H);
  const style = arena.pillars ?? "grid";
  const safe = new Set<number>();
  for (const [sx, sy] of SPAWNS) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      if (inside(sx + dx, sy + dy)) safe.add(idx(sx + dx, sy + dy));
    }
  }
  const paint = (x: number, y: number, f: number): void => {
    if (inside(x, y) && !pillarAt(style, x, y) && !safe.has(idx(x, y))) floor[idx(x, y)] = f;
  };
  for (const [x0, y0, w, h] of arena.ice ?? []) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) paint(x, y, F_ICE);
  for (const [x0, y0, w, h, f] of arena.belts ?? []) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) paint(x, y, f);
  const teles = new Map<number, number>();
  for (const [x1, y1, x2, y2] of arena.teles ?? []) {
    const a = idx(x1, y1);
    const b = idx(x2, y2);
    if (pillarAt(style, x1, y1) || pillarAt(style, x2, y2) || safe.has(a) || safe.has(b)) continue;
    floor[a] = floor[b] = F_TELE;
    teles.set(a, b);
    teles.set(b, a);
  }
  const extra = arena.powers ?? [];
  const density = arena.crates ?? 0.72;
  const hidden = new Map<number, Power>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (pillarAt(style, x, y)) cells[i] = PILLAR;
      else if (!safe.has(i) && rng() < density) {
        const r = rng();
        if (teles.has(i)) continue; // teleporters stay in view
        cells[i] = CRATE;
        if (r < 0.12) hidden.set(i, "bomb");
        else if (r < 0.24) hidden.set(i, "fire");
        else if (r < 0.32) hidden.set(i, "speed");
        else if (extra.length && r < 0.32 + 0.045 * extra.length) hidden.set(i, extra[Math.floor((r - 0.32) / 0.045)]);
      }
    }
  }
  const ps: Player[] = [];
  for (let p = 0; p < players; p++) {
    const [x, y] = SPAWNS[p];
    ps.push({ id: p, x, y, tx: x, ty: y, t: 0, dir: [0, 1], speed: 3.4, mul: 1, sliding: false, tpLock: false, maxBombs: 1, range: 2, kick: false, pierce: false, shield: false, inv: 0, alive: true });
  }
  const shrink = arena.shrinkAt ? { at: arena.shrinkAt, step: arena.shrinkStep ?? 0.6, order: shrinkOrder().filter((c) => cells[c] !== PILLAR), next: 0 } : null;
  return { cells, floor, teles, hidden, powers: new Map(), players: ps, bombs: [], flames: [], shrink, nextBomb: 1, time: 0 };
}

export const CRYSTAL_COUNT = 5;

/** Five marked crates, spread through the mine from the entrance to its far side. */
export function markCrystalCrates(g: Game): number[] {
  const crates = Array.from(g.cells.keys()).filter(cell => g.cells[cell] === CRATE);
  if (crates.length < CRYSTAL_COUNT) {
    for (let cell = 0; crates.length < CRYSTAL_COUNT && cell < g.cells.length; cell++) {
      if (g.cells[cell] === EMPTY && cx(cell) + cy(cell) > 3) {
        g.cells[cell] = CRATE;
        crates.push(cell);
      }
    }
    crates.sort((a, b) => a - b);
  }
  return Array.from({ length: CRYSTAL_COUNT }, (_, i) => crates[Math.floor((i + 0.5) * crates.length / CRYSTAL_COUNT)]);
}

/** The cell a player counts as standing in (the nearer of the two while moving). */
export function playerCell(p: Player): number {
  return p.t < 0.5 ? idx(p.x, p.y) : idx(p.tx, p.ty);
}

export function walkable(g: Game, x: number, y: number): boolean {
  if (!inside(x, y)) return false;
  const i = idx(x, y);
  if (g.cells[i] !== EMPTY) return false;
  return !g.bombs.some((b) => b.cell === i);
}

/** True if a sliding bomb can move into the cell: open floor with no bomb and no player on it. */
function bombFree(g: Game, x: number, y: number): boolean {
  if (!walkable(g, x, y)) return false;
  const i = idx(x, y);
  return !g.players.some((p) => p.alive && (idx(p.x, p.y) === i || idx(p.tx, p.ty) === i));
}

function grant(p: Player, pw: Power): void {
  if (pw === "bomb") p.maxBombs = Math.min(5, p.maxBombs + 1);
  else if (pw === "fire") p.range = Math.min(6, p.range + 1);
  else if (pw === "speed") p.speed = Math.min(5.6, p.speed + 0.55);
  else if (pw === "kick") p.kick = true;
  else if (pw === "pierce") p.pierce = true;
  else p.shield = true;
}

/**
 * Steers a player: (dx, dy) is the wanted direction (one axis), (0, 0) to stand still. Ice keeps the player
 * sliding until something stops it; belts carry a player who stands still, speed one up going with the belt and
 * slow one down going against it; a teleporter sends the player to its twin.
 * Computers pass `cellStep` so they stop at each cell centre and think again, instead of overshooting into the
 * next cell with the time left in the frame.
 */
export function movePlayer(g: Game, id: number, dx: number, dy: number, dt: number, cellStep = false): GameEvent[] {
  const p = g.players[id];
  const ev: GameEvent[] = [];
  if (!p.alive) return ev;
  if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
  else dx = 0;
  dx = Math.sign(dx);
  dy = Math.sign(dy);
  let time = dt;
  const moving = p.x !== p.tx || p.y !== p.ty;
  if (moving && dx === p.x - p.tx && dy === p.y - p.ty && (dx || dy)) {
    // Turn back mid-step.
    [p.x, p.tx, p.y, p.ty] = [p.tx, p.x, p.ty, p.y];
    p.t = 1 - p.t;
    p.dir = [dx, dy];
  }
  for (let guard = 0; time > 1e-9 && guard < 12; guard++) {
    if (p.x === p.tx && p.y === p.ty) {
      const f = g.floor[idx(p.x, p.y)];
      const belt = BELT_DIR[f];
      let sx = dx;
      let sy = dy;
      let mul = 1;
      if (f === F_ICE && p.sliding && walkable(g, p.x + p.dir[0], p.y + p.dir[1])) {
        [sx, sy] = p.dir;
        mul = 1.2;
      } else if (belt) {
        if (!sx && !sy) {
          if (walkable(g, p.x + belt[0], p.y + belt[1])) {
            [sx, sy] = belt;
            mul = BELT_SPEED / p.speed;
          }
        } else if (sx === belt[0] && sy === belt[1]) mul = 1.5;
        else if (sx === -belt[0] && sy === -belt[1]) mul = 0.55;
      }
      if (!sx && !sy) {
        p.sliding = false;
        break;
      }
      if (!walkable(g, p.x + sx, p.y + sy)) {
        p.dir = [sx, sy];
        p.sliding = false;
        // Kick: push a bomb that has room to slide.
        const target = inside(p.x + sx, p.y + sy) ? idx(p.x + sx, p.y + sy) : -1;
        const b = p.kick && target >= 0 && g.cells[target] === EMPTY ? g.bombs.find((o) => o.cell === target && !o.dir) : undefined;
        if (b && bombFree(g, cx(target) + sx, cy(target) + sy)) {
          b.dir = [sx, sy];
          b.t = 0;
          ev.push({ type: "kick", player: id, cell: target });
        }
        break;
      }
      p.tx = p.x + sx;
      p.ty = p.y + sy;
      p.t = 0;
      p.dir = [sx, sy];
      p.mul = mul;
    }
    const sp = p.speed * p.mul;
    const need = (1 - p.t) / sp;
    if (time < need) {
      p.t += time * sp;
      break;
    }
    time -= need;
    p.x = p.tx;
    p.y = p.ty;
    p.t = 0;
    p.mul = 1;
    p.sliding = true;
    let i = idx(p.x, p.y);
    const twin = g.teles.get(i);
    if (twin === undefined) p.tpLock = false;
    else if (!p.tpLock && g.cells[twin] === EMPTY && !g.bombs.some((b) => b.cell === twin)) {
      ev.push({ type: "teleport", player: id, from: i, to: twin });
      p.x = p.tx = cx(twin);
      p.y = p.ty = cy(twin);
      p.tpLock = true;
      p.sliding = false;
      i = twin;
      time = 0; // a beat on the exit pad
    }
    const pw = g.powers.get(i);
    if (pw) {
      g.powers.delete(i);
      grant(p, pw);
      ev.push({ type: "pickup", player: id, power: pw });
    }
    if (cellStep) break;
  }
  return ev;
}

export function placeBomb(g: Game, id: number): boolean {
  const p = g.players[id];
  if (!p.alive) return false;
  const cell = playerCell(p);
  if (g.bombs.some((b) => b.cell === cell)) return false;
  if (g.bombs.filter((b) => b.owner === id).length >= p.maxBombs) return false;
  g.bombs.push({ id: g.nextBomb++, cell, owner: id, timer: FUSE, range: p.range, pierce: p.pierce, dir: null, t: 0 });
  return true;
}

/** Cells a bomb's flames reach: stops at pillars and edges, and at (including) the first crate unless it pierces. */
export function blastCells(g: Game, cell: number, range: number, pierce = false): number[] {
  const out = [cell];
  for (const [dx, dy] of DIRS) {
    for (let r = 1; r <= range; r++) {
      const x = cx(cell) + dx * r;
      const y = cy(cell) + dy * r;
      if (!inside(x, y)) break;
      const i = idx(x, y);
      if (g.cells[i] === PILLAR) break;
      out.push(i);
      if (g.cells[i] === CRATE && !pierce) break;
    }
  }
  return out;
}

function kill(p: Player, ev: GameEvent[]): void {
  if (!p.alive) return;
  p.alive = false;
  ev.push({ type: "dead", player: p.id });
}

/** Sudden death: turns the next cells of the spiral into pillars. Anything on them is lost. */
function closeCells(g: Game, ev: GameEvent[]): void {
  const s = g.shrink;
  if (!s || g.time < s.at) return;
  while (s.next < s.order.length && g.time >= s.at + (s.next + 1) * s.step) {
    const c = s.order[s.next++];
    g.cells[c] = PILLAR;
    g.hidden.delete(c);
    g.powers.delete(c);
    g.floor[c] = F_PLAIN;
    const twin = g.teles.get(c);
    if (twin !== undefined) {
      g.teles.delete(c);
      g.teles.delete(twin);
      g.floor[twin] = F_PLAIN;
    }
    g.bombs = g.bombs.filter((b) => b.cell !== c);
    for (const p of g.players) {
      if (!p.alive) continue;
      if (playerCell(p) === c) kill(p, ev);
      else if (idx(p.tx, p.ty) === c) {
        // Walking into the falling block: bounce back to the cell behind.
        [p.x, p.tx, p.y, p.ty] = [p.tx, p.x, p.ty, p.y];
        p.t = 1 - p.t;
      } else if (idx(p.x, p.y) === c) {
        p.x = p.tx;
        p.y = p.ty;
        p.t = 0;
      }
    }
    ev.push({ type: "close", cell: c });
  }
}

/** Advances bombs, flames and sudden death. Returns what happened so the app can play effects. */
export function tick(g: Game, dt: number): GameEvent[] {
  const ev: GameEvent[] = [];
  const before = g.time;
  g.time += dt;
  if (g.shrink && before < g.shrink.at && g.time >= g.shrink.at) ev.push({ type: "sudden" });
  for (const p of g.players) p.inv = Math.max(0, p.inv - dt);
  for (const b of g.bombs) {
    b.timer -= dt;
    // Kicked bombs slide until something is in the way; belts carry bombs along.
    const d = b.dir ?? BELT_DIR[g.floor[b.cell]];
    if (!d) continue;
    if (!bombFree(g, cx(b.cell) + d[0], cy(b.cell) + d[1])) {
      b.dir = null;
      b.t = 0;
      continue;
    }
    b.t = (b.t ?? 0) + dt * (b.dir ? KICK_SPEED : BELT_SPEED);
    if (b.t >= 1) {
      b.t -= 1;
      b.cell = idx(cx(b.cell) + d[0], cy(b.cell) + d[1]);
    }
  }
  // Explode (with chain reactions) every bomb whose fuse ran out.
  let guard = 0;
  while (guard++ < 50) {
    const k = g.bombs.findIndex((b) => b.timer <= 0);
    if (k < 0) break;
    const b = g.bombs[k];
    g.bombs.splice(k, 1);
    const cells = blastCells(g, b.cell, b.range, b.pierce);
    ev.push({ type: "explode", cells, at: b.cell, range: b.range });
    for (const c of cells) {
      g.flames.push({ cell: c, t: FLAME_TIME });
      const other = g.bombs.find((o) => o.cell === c);
      if (other) other.timer = 0;
      if (g.powers.has(c) && g.cells[c] === EMPTY) g.powers.delete(c);
    }
    for (const c of cells) {
      if (g.cells[c] === CRATE) {
        g.cells[c] = EMPTY;
        const pw = g.hidden.get(c);
        if (pw) {
          g.hidden.delete(c);
          g.powers.set(c, pw);
        }
        ev.push({ type: "crate", cell: c });
      }
    }
  }
  for (const f of g.flames) f.t -= dt;
  g.flames = g.flames.filter((f) => f.t > 0);
  const burning = new Set(g.flames.map((f) => f.cell));
  for (const p of g.players) {
    if (!p.alive || p.inv > 0 || !burning.has(playerCell(p))) continue;
    if (p.shield) {
      p.shield = false;
      p.inv = 1.2;
      ev.push({ type: "shieldPop", player: p.id });
    } else kill(p, ev);
  }
  closeCells(g, ev);
  return ev;
}

export function alive(g: Game): number[] {
  return g.players.filter((p) => p.alive).map((p) => p.id);
}

/** Seconds until the last cell of sudden death has closed (Infinity without a shrink). */
export const shrinkEnd = (g: Game): number => (g.shrink ? g.shrink.at + g.shrink.order.length * g.shrink.step : Infinity);

// ------------------------------------------------------------------ computer player

/** Every cell a bomb may blast: where it sits, plus where a kick or a belt is taking it. */
function bombReach(g: Game, b: Bomb): number[] {
  const out = new Set(blastCells(g, b.cell, b.range, b.pierce));
  let c = b.cell;
  for (let k = 0; k < W; k++) {
    const d = b.dir ?? BELT_DIR[g.floor[c]];
    if (!d || !walkable(g, cx(c) + d[0], cy(c) + d[1])) break;
    c = idx(cx(c) + d[0], cy(c) + d[1]);
    for (const x of blastCells(g, c, b.range, b.pierce)) out.add(x);
  }
  return [...out];
}

/** Seconds until each cell is on fire or closes (Infinity if nothing reaches it). Counts chain reactions. */
export function dangerMap(g: Game): Float64Array {
  const d = new Float64Array(W * H).fill(Infinity);
  for (const f of g.flames) d[f.cell] = 0;
  const reach = g.bombs.map((b) => bombReach(g, b));
  // Effective fuse: a bomb caught in an earlier blast goes off at that time.
  const fuse = g.bombs.map((b) => b.timer);
  for (let pass = 0; pass < g.bombs.length; pass++) {
    g.bombs.forEach((_, i) => {
      for (const c of reach[i]) {
        const j = g.bombs.findIndex((o) => o.cell === c);
        if (j >= 0 && fuse[j] > fuse[i]) fuse[j] = fuse[i];
      }
    });
  }
  g.bombs.forEach((_, i) => {
    for (const c of reach[i]) d[c] = Math.min(d[c], Math.max(0, fuse[i]));
  });
  const s = g.shrink;
  if (s) {
    for (let k = s.next; k < s.order.length; k++) {
      const left = s.at + (k + 1) * s.step - g.time;
      if (left > 3) break;
      d[s.order[k]] = Math.min(d[s.order[k]], Math.max(0, left));
    }
  }
  return d;
}

/** Breadth-first distances (in steps) from a cell over walkable cells. The start may hold a bomb. */
function bfs(g: Game, start: number, avoid?: (i: number, steps: number) => boolean): { dist: Int32Array; prev: Int32Array } {
  const dist = new Int32Array(W * H).fill(-1);
  const prev = new Int32Array(W * H).fill(-1);
  dist[start] = 0;
  const q = [start];
  while (q.length) {
    const i = q.shift()!;
    for (const [dx, dy] of DIRS) {
      const x = cx(i) + dx;
      const y = cy(i) + dy;
      if (!walkable(g, x, y)) continue;
      const j = idx(x, y);
      if (dist[j] >= 0) continue;
      if (avoid && avoid(j, dist[i] + 1)) continue;
      dist[j] = dist[i] + 1;
      prev[j] = i;
      q.push(j);
    }
  }
  return { dist, prev };
}

function firstStep(prev: Int32Array, start: number, goal: number): number {
  let c = goal;
  while (prev[c] !== start && prev[c] >= 0) c = prev[c];
  return c;
}

/** True if, standing at cell `from` after dropping a bomb there, a safe cell is close enough to reach in time. */
function canEscape(g: Game, id: number, from: number): boolean {
  const p = g.players[id];
  const test: Game = { ...g, bombs: [...g.bombs, { id: 0, cell: from, owner: id, timer: FUSE, range: p.range, pierce: p.pierce }] };
  const danger = dangerMap(test);
  const { dist } = bfs(test, from, (j, steps) => danger[j] < steps / p.speed + 0.35);
  for (let i = 0; i < W * H; i++) if (dist[i] >= 0 && danger[i] === Infinity && dist[i] / p.speed < FUSE - 0.4) return true;
  return false;
}

/** How a computer plays at each skill: 0 sleepy, 1 normal, 2 hunter. */
export const BOT_SPEED = [2.9, 3.4, 3.7];
const BOMB_CHANCE = [0.3, 0.9, 1];

/** What a computer player wants to do this frame. */
export function aiInput(g: Game, id: number, rng: Rng, skill = 1): { dx: number; dy: number; bomb: boolean } {
  const p = g.players[id];
  const none = { dx: 0, dy: 0, bomb: false };
  if (!p.alive) return none;
  if (p.x !== p.tx || p.y !== p.ty) return { dx: p.tx - p.x, dy: p.ty - p.y, bomb: false }; // finish the step
  const here = idx(p.x, p.y);
  const danger = dangerMap(g);
  const step = (to: number): { dx: number; dy: number; bomb: boolean } => ({ dx: cx(to) - p.x, dy: cy(to) - p.y, bomb: false });
  const unsafe = (j: number, steps: number): boolean => danger[j] < steps / p.speed + 0.6;

  // 1) In danger: run to the nearest safe cell.
  if (danger[here] < Infinity) {
    const { dist, prev } = bfs(g, here, unsafe);
    let best = -1;
    for (let i = 0; i < W * H; i++) if (dist[i] > 0 && danger[i] === Infinity && (best < 0 || dist[i] < dist[best])) best = i;
    if (best >= 0) return step(firstStep(prev, here, best));
    // No fully safe cell: move to whichever reachable cell burns latest.
    let late = here;
    for (const [dx, dy] of DIRS) {
      if (walkable(g, p.x + dx, p.y + dy) && danger[idx(p.x + dx, p.y + dy)] > danger[late]) late = idx(p.x + dx, p.y + dy);
    }
    return late === here ? none : step(late);
  }

  // 2) Next to a crate or an opponent in line: drop a bomb if we can get away.
  const foes = g.players.filter((o) => o.alive && o.id !== id);
  const myBombs = g.bombs.filter((b) => b.owner === id).length;
  if (myBombs < p.maxBombs) {
    const reach = blastCells(g, here, p.range, p.pierce);
    const hitsCrate = reach.some((c) => g.cells[c] === CRATE);
    // A hunter also bombs the cell an opponent is about to step into.
    const hitsFoe = foes.some((o) => reach.includes(playerCell(o)) || (skill >= 2 && reach.includes(idx(o.tx, o.ty))));
    if ((hitsCrate || hitsFoe) && canEscape(g, id, here) && rng() < BOMB_CHANCE[skill]) return { dx: 0, dy: 0, bomb: true };
  }

  // 3) Walk (only through safe cells) towards a power-up, a cell next to a crate, or an opponent.
  const { dist, prev } = bfs(g, here, (j) => danger[j] < Infinity);
  const closing = !!g.shrink && g.time > g.shrink.at - 6;
  const foeBias = skill >= 2 ? -2 : skill === 1 ? 1 : 8;
  let target = -1;
  let score = Infinity;
  for (let i = 0; i < W * H; i++) {
    if (dist[i] <= 0) continue;
    let s = Infinity;
    if (closing && ringOf(here) < SHRINK_RINGS && ringOf(i) >= SHRINK_RINGS) s = dist[i] - 100; // sudden death: head for the middle
    else if (closing && ringOf(i) < SHRINK_RINGS && ringOf(here) >= SHRINK_RINGS) continue; // and stay there
    else if (g.powers.has(i)) s = dist[i] - 4;
    else if (DIRS.some(([dx, dy]) => inside(cx(i) + dx, cy(i) + dy) && g.cells[idx(cx(i) + dx, cy(i) + dy)] === CRATE)) s = dist[i];
    else if (foes.some((o) => playerCell(o) === i)) s = dist[i] + foeBias;
    if (s < score) {
      score = s;
      target = i;
    }
  }
  if (target < 0) {
    // Riding a belt into trouble: step off it.
    const belt = BELT_DIR[g.floor[here]];
    const safeSteps = DIRS.filter(([dx, dy]) => walkable(g, p.x + dx, p.y + dy) && danger[idx(p.x + dx, p.y + dy)] === Infinity);
    if (belt && walkable(g, p.x + belt[0], p.y + belt[1]) && danger[idx(p.x + belt[0], p.y + belt[1])] < Infinity && safeSteps.length) {
      return { dx: safeSteps[0][0], dy: safeSteps[0][1], bomb: false };
    }
    // Nothing to do: wander to a random safe neighbour now and then.
    if (rng() < 0.05 && safeSteps.length) {
      const [dx, dy] = safeSteps[Math.floor(rng() * safeSteps.length)];
      return { dx, dy, bomb: false };
    }
    return none;
  }
  // On ice the step does not end at the next cell: make sure the whole slide is safe.
  const to = firstStep(prev, here, target);
  const dx = cx(to) - p.x;
  const dy = cy(to) - p.y;
  for (let c = to, k = 0; k < W; k++) {
    if (danger[c] < Infinity) return none;
    if (g.floor[c] !== F_ICE || !walkable(g, cx(c) + dx, cy(c) + dy)) break;
    c = idx(cx(c) + dx, cy(c) + dy);
  }
  return step(to);
}
