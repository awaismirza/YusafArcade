import assert from "node:assert/strict";
import { CONTRACTS, spawn, fly, terrain, landingPoints, SAFE_FALL, SAFE_DRIFT } from "../src/arena/moon/physics";

for (const contract of CONTRACTS) {
  const s = spawn(contract);
  assert.equal(terrain(contract, contract.padX), 0);
  const start = s.y;
  fly(s, contract, 0, false, 1 / 30);
  assert.ok(s.y < start && s.vy < 0);
  const freefall = spawn(contract);
  for (let i = 0; i < 600 && freefall.result === "flying"; i++) fly(freefall, contract, 0, false, 1 / 30);
  assert.ok(freefall.result === "rough" || freefall.result === "hard");
  for (let i = 0; i < 2400 && s.result === "flying"; i++) {
    const dx = contract.padX - s.x;
    const targetDrift = Math.max(-2, Math.min(2, dx));
    const side = Math.abs(targetDrift - s.vx) < 0.06 ? 0 : Math.sign(targetDrift - s.vx);
    const desiredFall = Math.abs(dx) > 1.5 ? -0.5 : -Math.min(2.7, 0.65 + s.y * 0.42);
    fly(s, contract, side, s.vy < desiredFall, 1 / 60);
  }
  assert.equal(s.result, "landed", contract.name);
  assert.ok(s.fuel > 0 && landingPoints(s) > 0);
}
const c = CONTRACTS[0];
for (const [vx, vy] of [[SAFE_DRIFT + 0.3, -0.4], [0, -SAFE_FALL - 0.3]]) {
  const s = { ...spawn(c), x: c.padX, y: 0.001, vx, vy };
  fly(s, c, 0, false, 0.01);
  assert.equal(s.result, "hard");
}
const overhang = { ...spawn(c), x: c.padX + c.padWidth / 2 - 0.67, y: 0.001, vx: 0, vy: -0.4 };
fly(overhang, c, 0, false, 0.01);
assert.equal(overhang.result, "rough", "the outer landing foot must fit the pad");
const empty = { ...spawn(c), fuel: 0 };
fly(empty, c, 1, true, 1 / 30);
assert.equal(empty.fuel, 0);
assert.ok(empty.vy < 0);
console.log("Every lunar contract is flyable within its fuel budget and both landing speeds matter.");
