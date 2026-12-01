import { markCrystalCrates } from "../src/arena/bombs/rules";
/** Bomb Blast rules. Run with: npm test */
import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { aiInput, alive, blastCells, BOT_SPEED, CRATE, createGame, dangerMap, EMPTY, F_BELT_R, F_ICE, F_TELE, Game, H, idx, movePlayer, PILLAR, placeBomb, shrinkEnd, shrinkOrder, SPAWNS, tick, W } from "../src/arena/bombs/rules";
import { STAGES } from "../src/arena/bombs/stages";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};
const clearAll = (g: Game): void => {
  for (let i = 0; i < W * H; i++) if (g.cells[i] === CRATE) g.cells[i] = EMPTY;
  g.hidden.clear();
};

check("spawn corners and their neighbours are always clear", () => {
  for (let seed = 1; seed < 60; seed++) {
    const g = createGame(4, seed);
    for (const [x, y] of SPAWNS) {
      assert.equal(g.cells[idx(x, y)], EMPTY);
      const nx = x === 0 ? 1 : x - 1;
      const ny = y === 0 ? 1 : y - 1;
      assert.equal(g.cells[idx(nx, y)], EMPTY);
      assert.equal(g.cells[idx(x, ny)], EMPTY);
    }
  }
});

check("flames stop at a pillar and at the first crate", () => {
  const g = createGame(2, 3);
  clearAll(g);
  // bomb at (2,1): (1,1) and (3,1) are pillars, so it can only go up and down
  const c = blastCells(g, idx(2, 1), 3);
  assert.ok(!c.includes(idx(1, 1)) && !c.includes(idx(3, 1)));
  assert.ok(c.includes(idx(2, 0)) && c.includes(idx(2, 4)));
  g.cells[idx(2, 3)] = CRATE;
  const c2 = blastCells(g, idx(2, 1), 3);
  assert.ok(c2.includes(idx(2, 3)), "the crate itself burns");
  assert.ok(!c2.includes(idx(2, 4)), "nothing behind the crate");
  assert.equal(g.cells[idx(1, 1)], PILLAR);
});

check("bombs set each other off (chain reaction) and destroy crates", () => {
  const g = createGame(2, 5);
  clearAll(g);
  g.cells[idx(6, 0)] = CRATE;
  g.bombs.push({ id: 1, cell: idx(2, 0), owner: 0, timer: 0.01, range: 2 }, { id: 2, cell: idx(4, 0), owner: 1, timer: 9, range: 2 });
  const ev = tick(g, 0.02);
  assert.equal(ev.filter((e) => e.type === "explode").length, 2);
  assert.equal(g.cells[idx(6, 0)], EMPTY);
  assert.equal(g.bombs.length, 0);
});

check("a player in the flames is out; the round ends with one left", () => {
  const g = createGame(2, 7);
  clearAll(g);
  g.bombs.push({ id: 1, cell: idx(1, 0), owner: 1, timer: 0.01, range: 2 });
  tick(g, 0.02);
  assert.deepEqual(alive(g), [1]);
});

check("players cannot walk through pillars, crates or bombs", () => {
  const g = createGame(1, 9);
  clearAll(g);
  const p = g.players[0];
  g.cells[idx(0, 1)] = CRATE;
  movePlayer(g, 0, 0, 1, 1);
  assert.equal(p.y, 0, "blocked by the crate");
  assert.equal(p.ty, 0);
  movePlayer(g, 0, 1, 0, 1); // right along the top row: (1,1) is a pillar but (1,0) is open
  assert.ok(p.x >= 1);
  g.players[0].x = g.players[0].tx = 0;
  g.players[0].t = 0;
  assert.ok(placeBomb(g, 0));
  assert.ok(!placeBomb(g, 0), "only one bomb at the start");
});

check("the computer never walks into a cell that burns within 0.6 s when a safe move exists", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rng = mulberry32(seed);
    const g = createGame(4, seed);
    for (let t = 0; t < 400 && alive(g).length > 1; t++) {
      for (const p of g.players) {
        if (!p.alive) continue;
        const a = aiInput(g, p.id, rng);
        if (p.x === p.tx && p.y === p.ty && (a.dx || a.dy)) {
          const danger = dangerMap(g);
          const to = idx(p.x + a.dx, p.y + a.dy);
          const here = idx(p.x, p.y);
          const safeExists = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
            const x = p.x + dx;
            const y = p.y + dy;
            return x >= 0 && y >= 0 && x < W && y < H && g.cells[idx(x, y)] === EMPTY && !g.bombs.some((b) => b.cell === idx(x, y)) && danger[idx(x, y)] >= 0.6;
          }) || danger[here] >= 0.6;
          if (safeExists) assert.ok(danger[to] >= 0.6 || danger[to] > danger[here], `seed ${seed}: walked into fire`);
        }
        if (a.bomb) placeBomb(g, p.id);
        movePlayer(g, p.id, a.dx, a.dy, 1 / 20, true);
      }
      tick(g, 1 / 20);
    }
  }
});

check("computer players finish rounds (someone wins or all crates go) in a 4-bot match", () => {
  let finished = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const rng = mulberry32(seed * 7);
    const g = createGame(4, seed);
    for (let t = 0; t < 20 * 180 && alive(g).length > 1; t++) {
      for (const p of g.players) {
        if (!p.alive) continue;
        const a = aiInput(g, p.id, rng);
        if (a.bomb) placeBomb(g, p.id);
        movePlayer(g, p.id, a.dx, a.dy, 1 / 20, true);
      }
      tick(g, 1 / 20);
    }
    const crates = Array.from(g.cells).filter((c) => c === CRATE).length;
    if (alive(g).length <= 1 || crates < 10) finished++;
  }
  assert.ok(finished >= 24, `only ${finished}/30 bot matches made progress`);
});

check("daily mine has five distinct marked crates and a clear entrance", () => {
  for (const seed of [0, 1, 20785, 23652]) {
    const mine = createGame(1, seed);
    if (!seed) mine.cells.fill(0);
    const cells = markCrystalCrates(mine);
    assert.equal(new Set(cells).size, 5);
    assert.ok(cells.every(cell => mine.cells[cell] === CRATE));
    assert.ok(!cells.includes(0));
  }
});

// ------------------------------------------------------------------ stages, hazards and new power-ups

/** Plays a whole round with computers. `skills[p]` is each player's skill. Returns who is left. */
function botRound(g: Game, skills: number[], seed: number, secs: number): number[] {
  const rng = mulberry32(seed);
  g.players.forEach((p, i) => (p.speed = BOT_SPEED[skills[i]]));
  for (let t = 0; t < 20 * secs && alive(g).length > 1; t++) {
    for (const p of g.players) {
      if (!p.alive) continue;
      const a = aiInput(g, p.id, rng, skills[p.id]);
      if (a.bomb) placeBomb(g, p.id);
      movePlayer(g, p.id, a.dx, a.dy, 1 / 20, true);
    }
    tick(g, 1 / 20);
  }
  return alive(g);
}

check("every stage is well formed: clear spawns, linked corners, sane tiles, rising difficulty", () => {
  assert.ok(STAGES.length >= 8);
  assert.equal(new Set(STAGES.map((s) => s.id)).size, STAGES.length, "stage ids are unique");
  assert.equal(STAGES[0].difficulty, 1);
  assert.equal(STAGES[0].skill, 0, "the first stage has a sleepy computer");
  for (let i = 1; i < STAGES.length; i++) assert.ok(STAGES[i].difficulty >= STAGES[i - 1].difficulty, `${STAGES[i].name} is easier than the stage before`);
  assert.ok(STAGES[STAGES.length - 1].difficulty >= 5 && STAGES[STAGES.length - 1].skill === 2);
  for (const st of STAGES) {
    for (let seed = 1; seed <= 12; seed++) {
      const g = createGame(4, seed, st);
      for (const [x, y] of SPAWNS) {
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
          const c = idx(x === 0 ? x + dx : x - dx, y === 0 ? y + dy : y - dy);
          assert.equal(g.cells[c], EMPTY, `${st.name}: spawn area blocked`);
          assert.equal(g.floor[c], 0, `${st.name}: hazard on a spawn`);
        }
      }
      // every corner can reach every other one once the crates are gone
      const seen = new Set<number>([0]);
      const q = [0];
      while (q.length) {
        const c = q.shift()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = (c % W) + dx;
          const y = Math.floor(c / W) + dy;
          if (x < 0 || y < 0 || x >= W || y >= H || g.cells[idx(x, y)] === PILLAR || seen.has(idx(x, y))) continue;
          seen.add(idx(x, y));
          q.push(idx(x, y));
        }
      }
      for (const [x, y] of SPAWNS) assert.ok(seen.has(idx(x, y)), `${st.name}: corner ${x},${y} is walled off`);
      for (let c = 0; c < W * H; c++) {
        if (g.cells[c] === PILLAR) assert.equal(g.floor[c], 0, `${st.name}: floor tile under a pillar`);
        assert.ok(seen.has(c) || g.cells[c] === PILLAR, `${st.name}: cell ${c} can never be reached`);
      }
      assert.equal(g.teles.size, (st.teles?.length ?? 0) * 2, `${st.name}: teleporter count`);
      for (const [a, b] of g.teles) {
        assert.equal(g.teles.get(b), a);
        assert.equal(g.cells[a], EMPTY, `${st.name}: teleporter under a crate`);
        assert.equal(g.floor[a], F_TELE);
      }
      assert.ok(g.shrink && g.shrink.at >= 25, `${st.name}: sudden death too early`);
      assert.ok(shrinkEnd(g) < 180, `${st.name}: round can drag on`);
    }
  }
});

check("each stage: computer rounds end, and a hunter in the player's corner can win it", () => {
  for (const st of STAGES) {
    let ended = 0;
    let won = 0;
    const N = 12;
    for (let seed = 1; seed <= N; seed++) {
      const g = createGame(st.bots + 1, seed * 3, st);
      const left = botRound(g, [2, ...Array(st.bots).fill(st.skill)], seed * 11, shrinkEnd(g) + 30);
      if (left.length <= 1) ended++;
      if (left.length === 1 && left[0] === 0) won++;
    }
    assert.ok(ended >= N * 0.6, `${st.name}: only ${ended}/${N} rounds ended`);
    assert.ok(won >= 1, `${st.name}: player corner never won in ${N} rounds`);
  }
});

check("ice: a player keeps sliding until something stops it", () => {
  const g = createGame(1, 1, { ice: [[3, 0, 6, 1]] });
  clearAll(g);
  const p = g.players[0];
  assert.equal(g.floor[idx(4, 0)], F_ICE);
  for (let i = 0; i < 30; i++) movePlayer(g, 0, 1, 0, 1 / 20); // walk right onto the ice
  assert.ok(p.x >= 3, "reached the ice");
  for (let i = 0; i < 60; i++) movePlayer(g, 0, 0, 0, 1 / 20); // let go
  assert.equal(p.x, 9, "slid across the ice and stopped on the first plain cell");
  assert.equal(p.tx, 9);
});

check("belts carry a standing player and a bomb; going against one is slow", () => {
  const g = createGame(1, 1, { belts: [[3, 0, 4, 1, F_BELT_R]] });
  clearAll(g);
  const p = g.players[0];
  p.x = p.tx = 3;
  for (let i = 0; i < 80; i++) movePlayer(g, 0, 0, 0, 1 / 20);
  assert.equal(p.x, 7, "carried to the end of the belt");
  const at = (x: number): number => {
    p.x = p.tx = x;
    p.t = 0;
    movePlayer(g, 0, -1, 0, 0.1);
    return p.t;
  };
  assert.ok(at(5) < at(9) * 0.7, "slower against the belt than on plain floor");
  p.x = p.tx = 0;
  p.t = 0;
  g.bombs.push({ id: 9, cell: idx(3, 0), owner: 0, timer: 2, range: 1 });
  for (let i = 0; i < 30; i++) tick(g, 1 / 20);
  assert.ok(g.bombs[0].cell > idx(3, 0), "the belt moved the bomb");
  assert.ok(dangerMap(g)[idx(7, 0)] < Infinity, "the computer knows where a moving bomb is heading");
});

check("teleporters swap a player to the twin pad, once per visit", () => {
  const g = createGame(1, 1, { teles: [[4, 0, 10, 4]] });
  clearAll(g);
  const p = g.players[0];
  p.x = p.tx = 3;
  const ev = movePlayer(g, 0, 1, 0, 0.4);
  assert.ok(ev.some((e) => e.type === "teleport"));
  assert.ok(p.x === 10 && p.y === 4, `came out at ${p.x},${p.y}`);
  for (let i = 0; i < 10; i++) movePlayer(g, 0, 0, 0, 1 / 20);
  assert.ok(p.x === 10 && p.y === 4, "stays put on the exit pad");
});

check("kick slides a bomb, pierce burns through crates, a shield takes one blast", () => {
  const g = createGame(2, 1);
  clearAll(g);
  const p = g.players[0];
  p.kick = true;
  g.bombs.push({ id: 5, cell: idx(1, 0), owner: 0, timer: 2, range: 1 });
  const ev = movePlayer(g, 0, 1, 0, 0.05);
  assert.ok(ev.some((e) => e.type === "kick"));
  for (let i = 0; i < 30; i++) tick(g, 1 / 20);
  assert.equal(g.bombs[0].cell, idx(12 - 1, 0), "slid until the cell before the far player");
  // pierce
  const g2 = createGame(1, 1);
  clearAll(g2);
  g2.cells[idx(2, 2)] = g2.cells[idx(2, 4)] = CRATE;
  assert.ok(!blastCells(g2, idx(2, 0), 5).includes(idx(2, 4)));
  assert.ok(blastCells(g2, idx(2, 0), 5, true).includes(idx(2, 4)));
  // shield
  const g3 = createGame(2, 1);
  clearAll(g3);
  g3.players[0].shield = true;
  g3.bombs.push({ id: 1, cell: idx(1, 0), owner: 1, timer: 0.01, range: 2 });
  const ev3 = tick(g3, 0.02);
  assert.ok(ev3.some((e) => e.type === "shieldPop"));
  for (let i = 0; i < 20; i++) tick(g3, 1 / 20);
  assert.ok(g3.players[0].alive && !g3.players[0].shield, "survived once");
  g3.bombs.push({ id: 2, cell: idx(1, 0), owner: 1, timer: 0.01, range: 2 });
  for (let i = 0; i < 20; i++) tick(g3, 1 / 20);
  assert.ok(!g3.players[0].alive, "no second chance");
});

check("sudden death closes the outer rings in a spiral, never the middle, and catches players", () => {
  const order = shrinkOrder();
  assert.equal(new Set(order).size, order.length);
  assert.ok(!order.includes(idx(6, 5)) && !order.includes(idx(3, 3)));
  assert.equal(order[0], idx(0, 0));
  const g = createGame(2, 1, { shrinkAt: 1, shrinkStep: 0.1 });
  clearAll(g);
  const ev: ReturnType<typeof tick> = [];
  for (let i = 0; i < 20 * 14; i++) ev.push(...tick(g, 1 / 20));
  assert.equal(ev.filter((e) => e.type === "sudden").length, 1);
  assert.equal(ev.filter((e) => e.type === "close").length, g.shrink!.order.length);
  assert.deepEqual(alive(g), [], "both corner players were caught");
  for (const c of order) assert.equal(g.cells[c], PILLAR);
  assert.equal(g.cells[idx(6, 5)], EMPTY);
  // the computer heads for the middle before its corner closes
  let survived = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const h = createGame(1, seed, { shrinkAt: 30, shrinkStep: 0.4, crates: 0.5 });
    const rng = mulberry32(seed);
    for (let i = 0; i < 20 * 80; i++) {
      const a = aiInput(h, 0, rng, 2);
      if (a.bomb) placeBomb(h, 0);
      movePlayer(h, 0, a.dx, a.dy, 1 / 20, true);
      tick(h, 1 / 20);
    }
    if (h.players[0].alive) survived++;
  }
  assert.ok(survived >= 6, `only ${survived}/10 computers reached the middle`);
});

check("a computer alone in the arena does not blow itself up", () => {
  let dead = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = createGame(1, seed);
    const rng = mulberry32(seed);
    for (let i = 0; i < 20 * 40 && g.players[0].alive; i++) {
      const a = aiInput(g, 0, rng);
      if (a.bomb) placeBomb(g, 0);
      movePlayer(g, 0, a.dx, a.dy, 1 / 20, true);
      tick(g, 1 / 20);
    }
    if (!g.players[0].alive) dead++;
  }
  assert.ok(dead <= 4, `${dead}/40 computers blew themselves up within 40 s`);
});

console.log(`${passed} bomb blast checks passed.`);
