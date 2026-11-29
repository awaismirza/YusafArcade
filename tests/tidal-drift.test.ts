import assert from "node:assert/strict";
import { CONTRACTS, PORT, REEFS, launchRescue, rescueMedal, rescueScore, steerTug, type WaterPoint } from "../src/arena/tide/rules";

for (const contract of CONTRACTS) {
  const s = launchRescue(contract);
  const goTo = (dest: WaterPoint) => {
    let steps = 0;
    while (Math.hypot(dest.x - s.x, dest.z - s.z) > 0.5 && steps++ < 1500 && !s.ended) {
      const dx = dest.x - s.x,
        dz = dest.z - s.z,
        d = Math.hypot(dx, dz);
      steerTug(s, dx / d, dz / d, 1 / 60);
    }
  };
  for (const [i, p] of contract.rafts.entries()) {
    const lane =
      p.x < -6
        ? [{ x: -7.7, z: 3.7 }]
        : p.z > 1
          ? [{ x: 0, z: 5.2 }]
          : [
              { x: -6.5, z: 2 },
              { x: 0, z: -0.7 },
            ];
    lane.forEach(goTo);
    goTo(p);
    assert.equal(s.cargo, i, contract.name);
    lane.reverse().forEach(goTo);
    goTo(PORT);
    assert.equal(s.saved.length, i + 1);
  }
  assert.equal(s.ended, true);
  assert.equal(rescueMedal(s), "Gold");
  assert.ok(rescueScore(s) > 300 * s.saved.length);
}

const hull = launchRescue(CONTRACTS[0]);
Object.assign(hull, REEFS[1]);
assert.equal(steerTug(hull, 0, 0, 1 / 60), "bump");
assert.equal(hull.strikes, 1);
Object.assign(hull, REEFS[1]);
steerTug(hull, 0, 0, 1 / 60);
assert.equal(hull.strikes, 1);
hull.left = 0.01;
assert.equal(steerTug(hull, 0, 0, 1 / 60), "timeout");
assert.equal(hull.ended, true);
assert.equal(rescueMedal(hull), "Time up");
console.log("Every contract can be completed through steering alone. Reef bumps have a cooldown and timeouts end the run.");
