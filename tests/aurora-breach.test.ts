/** Aurora Breach rules and campaign. Run with: npm test -- aurora */
import assert from "node:assert/strict";
import { STAGES, STAGE_COUNT } from "../src/arena/breach/stages";
import {
  aliveCount,
  createWorld,
  ENEMIES,
  hasLos,
  moveCircle,
  parseStage,
  PLAYER_HP,
  POTION_DROP_CHANCE,
  POTION_HEAL,
  reachable,
  step,
  TILE,
  wallAt,
  WEAPONS,
  type Input,
  type World,
} from "../src/arena/breach/rules";

let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
};

const idle: Input = { forward: 0, strafe: 0, lookX: 0, lookY: 0, fire: false, cycle: 0, select: -1 };
const run = (w: World, secs: number, input: Input = idle): void => {
  for (let i = 0; i < secs * 60; i++) step(w, input, 1 / 60);
};

check("campaign has exactly 10 stages with maps, story and unlocks", () => {
  assert.equal(STAGE_COUNT, 10);
  assert.equal(STAGES.length, 10);
  for (const [i, s] of STAGES.entries()) {
    assert.equal(s.id, i + 1, s.name);
    assert.ok(s.name.length > 2, s.name);
    assert.ok(s.story.length > 20, s.name);
    assert.ok(s.map.length >= 8, s.name);
    const width = s.map[0].length;
    for (const row of s.map) assert.equal(row.length, width, `${s.name}: jagged map`);
    assert.ok(s.unlock.includes("pulse"), s.name);
    assert.equal(s.palette.length, 4);
    assert.ok(s.biome && s.biome.length > 2, `${s.name}: missing forest biome`);
  }
  assert.ok(STAGES[2].unlock.includes("scatter"));
  assert.ok(STAGES[5].unlock.includes("rail"));
  assert.ok(STAGES[7].unlock.includes("nova"));
  assert.ok(STAGES[9].map.some((r) => r.includes("X")), "boss on stage 10");
});

check("every stage parses with a player, core, and reachable enemies", () => {
  for (const s of STAGES) {
    const L = parseStage(s);
    assert.ok(L.player.x > 0 && L.player.z > 0, s.name);
    assert.ok(L.core, `${s.name}: missing rift core`);
    assert.ok(L.enemies.length >= 1, `${s.name}: no enemies`);
    const seen = reachable(L);
    for (const e of L.enemies) {
      const cell = Math.floor(e.z / TILE) * L.cols + Math.floor(e.x / TILE);
      assert.ok(seen.has(cell), `${s.name}: enemy unreachable at ${e.x},${e.z}`);
      assert.equal(L.grid[cell], 0);
    }
    const coreCell = Math.floor(L.core!.z / TILE) * L.cols + Math.floor(L.core!.x / TILE);
    assert.ok(seen.has(coreCell), `${s.name}: core unreachable`);
  }
});

check("walls block movement and line of sight", () => {
  const w = createWorld(0, 42);
  assert.ok(wallAt(w.level, TILE * 0.5, TILE * 0.5)); // corner wall cell
  const startX = w.player.x;
  const startZ = w.player.z;
  const blocked = moveCircle(w.level, startX, startZ, -5, 0, 0.35);
  assert.ok(blocked.x >= startX - 0.01, "should not walk through outer wall");
  // Los through a solid wall tile should fail when endpoints straddle it.
  const L = w.level;
  let wallX = 0;
  let wallZ = 0;
  for (let z = 0; z < L.rows; z++) {
    for (let x = 0; x < L.cols; x++) {
      if (L.grid[z * L.cols + x]) {
        wallX = (x + 0.5) * TILE;
        wallZ = (z + 0.5) * TILE;
      }
    }
  }
  assert.equal(hasLos(L, wallX - TILE, wallZ, wallX + TILE, wallZ), false);
});

check("firing the pulse blaster spends ammo and can defeat a spark", () => {
  const w = createWorld(0, 7);
  // Place a spark directly ahead and clear others. Keep it still by sitting at prefer range.
  for (const e of w.enemies) e.alive = false;
  const target = w.enemies[0];
  target.alive = true;
  target.kind = "spark";
  target.hp = ENEMIES.spark.hp;
  target.x = w.player.x;
  target.z = w.player.z + ENEMIES.spark.preferRange;
  target.y = ENEMIES.spark.radius;
  target.cooldown = 99;
  w.player.yaw = 0;
  w.player.pitch = 0;
  w.player.ammo = 40;
  w.player.weapon = "pulse";
  w.player.invuln = 99;
  const before = w.player.ammo;
  for (let i = 0; i < 240; i++) {
    step(w, { ...idle, fire: true }, 1 / 60);
    target.x = w.player.x;
    target.z = w.player.z + ENEMIES.spark.preferRange;
    target.cooldown = 99;
  }
  assert.ok(w.player.ammo < before, "ammo spent");
  assert.equal(target.alive, false, "spark should fall");
  assert.ok(w.player.score >= ENEMIES.spark.score);
});

check("player takes damage and can lose", () => {
  const w = createWorld(0, 3);
  w.player.hp = 15;
  w.player.invuln = 0;
  // Melee mite on top of the player.
  for (const e of w.enemies) e.alive = false;
  w.enemies[0].alive = true;
  w.enemies[0].kind = "mite";
  w.enemies[0].hp = 99;
  w.enemies[0].x = w.player.x;
  w.enemies[0].z = w.player.z;
  w.enemies[0].cooldown = 0;
  run(w, 2);
  assert.ok(w.player.hp < 15 || w.lost);
});

check("sealing the core after clearing enemies wins the stage", () => {
  const w = createWorld(0, 9);
  for (const e of w.enemies) e.alive = false;
  assert.equal(aliveCount(w), 0);
  const c = w.level.core!;
  w.player.x = c.x;
  w.player.z = c.z;
  const events = step(w, idle, 1 / 60);
  assert.ok(events.some((e) => e.type === "core"));
  assert.ok(events.some((e) => e.type === "win"));
  assert.equal(w.won, true);
  assert.equal(w.coreSealed, true);
});

check("weapon table and enemy table are complete", () => {
  for (const id of ["pulse", "scatter", "rail", "nova"] as const) {
    assert.ok(WEAPONS[id].damage > 0);
    assert.ok(WEAPONS[id].cooldown > 0);
  }
  assert.equal(WEAPONS.rail.speed, 0, "rail is hitscan");
  assert.ok(WEAPONS.nova.blast > 0);
  assert.equal((WEAPONS as Record<string, unknown>).sword, undefined, "no sword weapon");
  for (const k of Object.keys(ENEMIES) as (keyof typeof ENEMIES)[]) {
    assert.ok(ENEMIES[k].hp >= 1);
    assert.ok(ENEMIES[k].radius > 0);
  }
  assert.equal(PLAYER_HP, 100);
  assert.ok(POTION_DROP_CHANCE > 0 && POTION_DROP_CHANCE <= 1);
  assert.equal(POTION_HEAL, 35);
});

check("heal potions seed near monsters and drop on kill", () => {
  const w = createWorld(0, 21);
  const mapHealth = w.level.pickups.filter((p) => p.kind === "health").length;
  const liveHealth = w.pickups.filter((p) => p.kind === "health" && !p.taken).length;
  assert.ok(liveHealth > mapHealth, "potions seeded beside foes");

  // Chronophage Heart always drops a vial on death.
  for (const e of w.enemies) e.alive = false;
  const boss = w.enemies[0];
  boss.alive = true;
  boss.kind = "heart";
  boss.hp = 1;
  boss.x = w.player.x;
  boss.z = w.player.z + 1.4;
  boss.y = ENEMIES.heart.radius;
  boss.cooldown = 99;
  w.player.yaw = 0;
  w.player.pitch = 0;
  w.player.weapon = "pulse";
  w.player.ammo = 40;
  w.player.invuln = 99;
  const n0 = w.pickups.filter((p) => p.kind === "health").length;
  for (let i = 0; i < 90; i++) {
    step(w, { ...idle, fire: true }, 1 / 60);
    boss.x = w.player.x;
    boss.z = w.player.z + 1.4;
    boss.cooldown = 99;
    if (!boss.alive) break;
  }
  assert.equal(boss.alive, false, "heart should die");
  const n1 = w.pickups.filter((p) => p.kind === "health").length;
  assert.ok(n1 > n0, "heart kill drops a heal potion");

  w.player.hp = 40;
  const vial = w.pickups.find((p) => p.kind === "health" && !p.taken)!;
  w.player.x = vial.x;
  w.player.z = vial.z;
  const ev = step(w, idle, 1 / 60);
  assert.ok(ev.some((e) => e.type === "pickup" && e.kind === "health"));
  assert.equal(w.player.hp, Math.min(PLAYER_HP, 40 + POTION_HEAL));
});

check("wave stages spawn extra enemies after a clear", () => {
  const w = createWorld(4, 11); // Medical Wing has waves: 2
  assert.ok((w.level.stage.waves ?? 0) >= 1);
  for (const e of w.enemies) e.alive = false;
  const before = w.enemies.length;
  step(w, idle, 1 / 60);
  assert.ok(w.enemies.length > before, "wave should spawn");
  assert.ok(w.wavesLeft < (STAGES[4].waves ?? 0));
});

console.log(`\n${passed} checks passed.`);
