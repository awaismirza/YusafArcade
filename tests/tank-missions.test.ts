/** Tank Commander campaign: every mission is well formed and winnable, and the new physics and hazards work. */
import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { aiThink, newAiMem } from "../src/arena/tanks/ai";
import { enemyCount, goldTime, MISSIONS, rulesFor, VERSUS_MAPS } from "../src/arena/tanks/levels";
import { aimTurret, BARREL, createWorld, drivable, driveTank, enemiesLeft, fire, FLOOR, ICE, KINDS, layMine, missionStatus, MUD, parseMap, SANDBAG, step, traceShot, ward, World } from "../src/arena/tanks/sim";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const EMPTY = Array.from({ length: 12 }, () => "....................");
const put = (rows: string[], x: number, y: number, ch: string): string[] => rows.map((r, j) => (j === y ? r.slice(0, x) + ch + r.slice(x + 1) : r));
const map = (rows: string[], rules = {}): World => createWorld(parseMap(rows), { humans: 1, versus: false, rules });
const run = (w: World, secs: number): ReturnType<typeof step> => {
  const all: ReturnType<typeof step> = [];
  for (let i = 0; i < secs * 60; i++) all.push(...step(w, 1 / 60));
  return all;
};

/** Tiles reachable by driving from a point. */
function reach(L: ReturnType<typeof parseMap>, from: { x: number; y: number }): Set<number> {
  const start = Math.floor(from.y) * L.cols + Math.floor(from.x);
  const seen = new Set<number>([start]);
  const q = [start];
  while (q.length) {
    const c = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = (c % L.cols) + dx;
      const ny = Math.floor(c / L.cols) + dy;
      if (nx < 0 || ny < 0 || nx >= L.cols || ny >= L.rows) continue;
      const n = ny * L.cols + nx;
      if (seen.has(n) || !drivable(L.grid[n])) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return seen;
}

check("every mission is well formed: tiers rise, objectives have what they need, everyone stands on open ground", () => {
  assert.equal(MISSIONS[0].tier, 1);
  assert.equal(enemyCount(MISSIONS[0]), 1, "mission 1 is one Rookie");
  assert.equal(parseMap(MISSIONS[0].map).enemies[0].kind, "rookie");
  assert.equal(MISSIONS[MISSIONS.length - 1].tier, 5);
  assert.ok(parseMap(MISSIONS[MISSIONS.length - 1].map).enemies.some((e) => e.kind === "warlord"), "the campaign ends on the Warlord");
  const kinds = new Set<string>();
  const goals = new Set<string>();
  MISSIONS.forEach((m, i) => {
    if (i) assert.ok(m.tier >= MISSIONS[i - 1].tier, `${m.name}: tier drops`);
    const L = parseMap(m.map);
    goals.add(m.goal);
    const open = reach(L, L.players[0]);
    const tile = (p: { x: number; y: number }): number => Math.floor(p.y) * L.cols + Math.floor(p.x);
    assert.ok(L.players.length >= 2, `${m.name}: needs two player spawns`);
    for (const p of L.players) assert.ok(open.has(tile(p)), `${m.name}: player spawn cut off`);
    for (const e of [...L.enemies, ...L.friends, ...m.waves.flatMap((v) => v.spawn), ...L.pickups]) {
      kinds.add("kind" in e ? String(e.kind) : "");
      assert.ok(open.has(tile(e)), `${m.name}: something at ${e.x},${e.y} is on a solid tile or cut off`);
    }
    // nobody starts on top of anybody else
    const spots = [...L.players, ...L.enemies, ...L.friends].map(tile);
    assert.equal(new Set(spots).size, spots.length, `${m.name}: two tanks share a tile`);
    for (const e of L.enemies) assert.ok(Math.hypot(e.x - L.players[0].x, e.y - L.players[0].y) > 5, `${m.name}: enemy starts on top of the player`);
    for (let k = 1; k < m.waves.length; k++) assert.ok(m.waves[k].at > m.waves[k - 1].at, `${m.name}: waves out of order`);
    if (m.goal === "timed") assert.ok(m.limit >= 40 && goldTime(m) < m.limit, `${m.name}: bad time limit`);
    if (m.goal === "defend") assert.ok(L.friends.some((f) => f.kind === "base") && m.waves.length > 0, `${m.name}: defend needs a base and waves`);
    if (m.goal === "escort") {
      assert.ok(L.friends.some((f) => f.kind === "truck") && L.exit, `${m.name}: escort needs a truck and an exit`);
      assert.ok(open.has(tile(L.exit!)), `${m.name}: exit cut off`);
    }
    assert.ok(m.brief.length > 5 && goldTime(m) >= 20);
    assert.ok([0, 1, 2].includes(rulesFor(m).aiLevel!));
  });
  for (const g of ["clear", "timed", "defend", "escort"]) assert.ok(goals.has(g), `no ${g} mission`);
  for (const k of ["dasher", "heavy", "turret", "warlord", "boss", "hunter", "miner"]) assert.ok(kinds.has(k), `no mission uses the ${k}`);
  assert.ok(rulesFor(MISSIONS[0]).aiLevel === 0 && rulesFor(MISSIONS[MISSIONS.length - 1]).aiLevel === 2, "computers get sharper");
  for (const v of VERSUS_MAPS) {
    const L = parseMap(v.map);
    assert.equal(L.players.length, 4, `${v.name}: four spawns`);
    const open = reach(L, L.players[0]);
    for (const p of L.players) assert.ok(open.has(Math.floor(p.y) * L.cols + Math.floor(p.x)), `${v.name}: spawn cut off`);
  }
});

/** Plays a mission with computer-driven player tanks. */
function playMission(i: number, seed: number, players: number): "won" | "lost" | "play" {
  const m = MISSIONS[i];
  const w = createWorld(parseMap(m.map), { humans: 0, versus: false, bots: players, seed, rules: rulesFor(m) });
  const rng = mulberry32(seed * 31 + i);
  const mems = w.tanks.map(() => newAiMem());
  const dt = 1 / 30;
  for (let f = 0; f < 200 / dt; f++) {
    while (mems.length < w.tanks.length) mems.push(newAiMem());
    for (const t of w.tanks) {
      if (!t.alive) continue;
      const c = aiThink(w, t.id, mems[t.id], dt, rng);
      if (c.fire) fire(w, t.id);
      if (c.mine) layMine(w, t.id);
      driveTank(w, t.id, c.mx, c.my, dt);
      aimTurret(w, t.id, c.aim, dt);
    }
    step(w, dt);
    const st = missionStatus(w).state;
    if (st !== "play") return st;
  }
  return "play";
}

check("every mission can be won: computer-driven players beat it in at least one of a few tries", () => {
  const hard: string[] = [];
  MISSIONS.forEach((m, i) => {
    let won = 0;
    let tries = 0;
    for (const players of [2, 3]) {
      for (let seed = 1; seed <= 6 && !won; seed++) {
        tries++;
        if (playMission(i, seed, players) === "won") won++;
      }
    }
    if (!won) hard.push(`${i + 1} ${m.name}`);
    else if (tries > 6) console.log(`      (mission ${i + 1} ${m.name} needed ${tries} tries)`);
  });
  assert.deepEqual(hard, [], "missions the computer never won");
});

check("momentum: a tank speeds up, coasts to a stop, and takes much longer to stop on ice", () => {
  const w = map(put(EMPTY, 3, 6, "1"));
  const t = w.tanks[0];
  driveTank(w, 0, 1, 0, 1 / 60);
  assert.ok(t.v > 0 && t.v < KINDS.player.speed * 0.2, "does not jump to full speed");
  for (let i = 0; i < 60; i++) driveTank(w, 0, 1, 0, 1 / 60);
  assert.ok(Math.abs(t.v - KINDS.player.speed) < 1e-6, "reaches top speed");
  const coast = (world: World): number => {
    const u = world.tanks[0];
    const x0 = u.x;
    for (let i = 0; i < 240; i++) driveTank(world, 0, 0, 0, 1 / 60);
    assert.equal(u.v, 0);
    return u.x - x0;
  };
  const floor = coast(w);
  assert.ok(floor > 0.1 && floor < 0.6, `coasted ${floor}`);
  const wi = map(put(EMPTY.map(() => "===================="), 3, 6, "1"));
  assert.equal(wi.grid[6 * 20 + 8], ICE);
  wi.tanks[0].x = 8.5;
  wi.tanks[0].v = KINDS.player.speed;
  assert.ok(coast(wi) > floor * 3, "slides on ice");
  const wm = map(put(EMPTY.map(() => "~~~~~~~~~~~~~~~~~~~~"), 3, 6, "1"));
  assert.equal(wm.grid[6 * 20 + 8], MUD);
  for (let i = 0; i < 60; i++) driveTank(wm, 0, 1, 0, 1 / 60);
  assert.ok(Math.abs(wm.tanks[0].v - KINDS.player.speed / 2) < 1e-6, "mud halves the top speed");
});

check("recoil and knockback: firing kicks the tank back, a hit shoves an armoured tank, a blast shoves bystanders", () => {
  const w = map(put(put(EMPTY, 4, 6, "1"), 12, 6, "a"));
  const p = w.tanks[0];
  const heavy = w.tanks[1];
  p.turret = 0;
  p.cooldown = 0;
  const px = p.x;
  const hx = heavy.x;
  assert.ok(fire(w, 0));
  run(w, 2.5);
  assert.ok(p.x < px - 0.05 && p.x > px - 0.4, `recoil moved the player ${p.x - px}`);
  assert.ok(heavy.alive && heavy.hp === 2 && heavy.x > hx + 0.1, `the heavy was knocked back ${heavy.x - hx}`);
  assert.ok(Math.abs(p.kx) < 0.01, "the shove fades away");
  // blast shockwave
  const w2 = map(put(put(EMPTY, 4, 6, "1"), 15, 2, "r"));
  w2.mines.push({ x: 6.6, y: 6.5, owner: 1, age: 9.99, fuse: 10 });
  const x0 = w2.tanks[0].x;
  run(w2, 1);
  assert.ok(w2.tanks[0].alive, "outside the kill radius");
  assert.ok(w2.tanks[0].x < x0 - 0.15, "pushed away by the shockwave");
  assert.ok(Math.abs(w2.tanks[1].x - 15.5) < 1e-9, "a tank that stays put (and is far away) is not moved");
});

check("sandbags stop one shell and break; the shot tracer never changes the map", () => {
  const w = map(put(put(put(EMPTY, 3, 6, "1"), 8, 6, "%"), 15, 6, "r"));
  assert.equal(traceShot(w, 3.5, 6.5, 0, 1, 0).hit, -1, "the sandbag is in the way");
  assert.equal(w.grid[6 * 20 + 8], SANDBAG, "tracing left it alone");
  w.tanks[0].turret = 0;
  w.tanks[0].cooldown = 0;
  w.tanks[1].cooldown = 99;
  fire(w, 0);
  const ev = run(w, 1.5);
  assert.ok(ev.some((e) => e.type === "crateBreak" && e.tile === SANDBAG));
  assert.equal(w.grid[6 * 20 + 8], FLOOR);
  assert.ok(w.tanks[1].alive, "the first shell was spent on the sandbag");
  w.tanks[0].cooldown = 0;
  w.tanks[0].x = 3.5;
  fire(w, 0);
  run(w, 3);
  assert.ok(!w.tanks[1].alive, "the second shell gets through");
});

check("barrels explode when shot, set each other off, and catch tanks next to them", () => {
  let rows = put(EMPTY, 3, 6, "1");
  rows = put(put(put(rows, 9, 6, "!"), 10, 6, "!"), 11, 6, "!");
  rows = put(rows, 12, 6, "s");
  const w = map(rows);
  w.tanks[0].turret = 0;
  w.tanks[0].cooldown = 0;
  w.tanks[1].cooldown = 99;
  fire(w, 0);
  const ev: ReturnType<typeof step> = [];
  for (let i = 0; i < 120; i++) ev.push(...step(w, 1 / 60));
  assert.equal(ev.filter((e) => e.type === "explode").length, 3, "all three barrels went off");
  for (const x of [9, 10, 11]) assert.notEqual(w.grid[6 * 20 + x], BARREL);
  assert.ok(!w.tanks[1].alive, "the scout beside the last barrel was caught");
  assert.ok(w.tanks[0].alive);
});

check("a heavy shell smashes a crate instead of bouncing", () => {
  const w = map(put(put(put(EMPTY, 3, 2, "1"), 10, 6, "c"), 15, 6, "a"));
  w.tanks[1].turret = Math.PI;
  w.tanks[1].cooldown = 0;
  fire(w, 1);
  const ev = run(w, 2);
  assert.ok(ev.some((e) => e.type === "crateBreak"));
  assert.equal(w.grid[6 * 20 + 10], FLOOR);
  assert.ok(!ev.some((e) => e.type === "bounce"));
});

check("the warlord takes six hits and fires three shells at once when hurt", () => {
  const w = map(put(put(EMPTY, 3, 6, "1"), 14, 6, "W"));
  const boss = w.tanks[1];
  assert.equal(boss.hp, 6);
  boss.cooldown = 0;
  boss.turret = Math.PI / 2;
  fire(w, 1);
  assert.equal(w.shells.length, 1);
  boss.hp = 3;
  boss.cooldown = 0;
  w.shells.length = 0;
  fire(w, 1);
  assert.equal(w.shells.length, 3);
});

check("objectives: timed runs out, reinforcements arrive, a lost base or truck loses, the truck reaching its flag wins", () => {
  const timed = map(put(put(EMPTY, 3, 6, "1"), 15, 2, "r"), { goal: "timed", limit: 2 });
  timed.tanks[1].cooldown = 99;
  assert.equal(missionStatus(timed).state, "play");
  for (let i = 0; i < 130; i++) step(timed, 1 / 60);
  assert.deepEqual(missionStatus(timed), { state: "lost", why: "Out of time!" });

  const waves = map(put(put(EMPTY, 3, 6, "1"), 15, 2, "r"), { waves: [{ at: 1, spawn: [{ x: 18.5, y: 9.5, kind: "dasher" }] }] });
  waves.tanks[1].alive = false;
  assert.equal(enemiesLeft(waves), 1, "the wave still counts");
  assert.equal(missionStatus(waves).state, "play");
  const ev: ReturnType<typeof step> = [];
  for (let i = 0; i < 70; i++) ev.push(...step(waves, 1 / 60));
  assert.ok(ev.some((e) => e.type === "spawn") && waves.tanks.length === 3 && waves.tanks[2].kind === "dasher");
  waves.tanks[2].alive = false;
  assert.equal(missionStatus(waves).state, "won");

  const defend = map(put(put(put(EMPTY, 5, 6, "1"), 2, 6, "B"), 15, 2, "r"), { goal: "defend" });
  const base = ward(defend)!;
  assert.equal(base.kind, "base");
  assert.ok(base.team === 0 && !fire(defend, base.id), "the base is on your side and has no gun");
  // the player's own shells pass through nothing friendly: they never hurt the base
  defend.tanks[0].turret = Math.PI;
  defend.tanks[0].cooldown = 0;
  fire(defend, 0);
  run(defend, 2);
  assert.equal(base.hp, KINDS.base.hp);
  base.alive = false;
  assert.equal(missionStatus(defend).state, "lost");

  let rows = put(put(EMPTY, 3, 3, "1"), 2, 8, "T");
  rows = put(put(rows, 12, 8, "E"), 18, 1, "r");
  const escort = map(rows, { goal: "escort" });
  escort.tanks.find((t) => t.kind === "rookie")!.cooldown = 999;
  const truck = ward(escort)!;
  const mem = newAiMem();
  const rng = mulberry32(1);
  let state = "play";
  for (let i = 0; i < 60 * 20 && state === "play"; i++) {
    const c = aiThink(escort, truck.id, mem, 1 / 60, rng);
    driveTank(escort, truck.id, c.mx, c.my, 1 / 60);
    step(escort, 1 / 60);
    state = missionStatus(escort).state;
  }
  assert.equal(state, "won", "the truck drove itself to the flag");
  assert.ok(escort.tanks.some((t) => t.team === 1 && t.alive), "escort wins without clearing the arena");
});

console.log(`${passed} tank mission checks passed.`);
