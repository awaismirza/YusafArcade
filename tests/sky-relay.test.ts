import assert from "node:assert/strict";
import { COURSES, flightMedal, newFlight, stepFlight } from "../src/arena/relay/rules";

for (const c of COURSES) {
  const f = newFlight(c);
  for (let i = 0; i < 5000 && f.next < c.count; i++) {
    const g = f.gates[f.next];
    stepFlight(f, (g.x - f.x) * 0.6, (g.y - f.y) * 0.65, 1 / 60);
  }
  assert.equal(f.hits, c.count, c.name);
  assert.equal(f.longest, c.count);
  assert.equal(flightMedal(f), "Gold");
  assert.ok(f.score >= c.count * 150);
  const lastScore = f.score;
  stepFlight(f, 1, 1, 1 / 60);
  assert.equal(f.score, lastScore);
}
const f = newFlight(COURSES[0]);
for (let i = 0; i < 150; i++) stepFlight(f, 0, 0, 1 / 60);
assert.equal(f.score, 150);
while (f.next < 2) stepFlight(f, -1, -1, 1 / 60);
assert.equal(f.chain, 0);
assert.equal(f.hits, 1);
assert.equal(f.score, 150);
console.log("All flight courses can earn gold. Centre passes score a bonus and missed gates break the chain.");
