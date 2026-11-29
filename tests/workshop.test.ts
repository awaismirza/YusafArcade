import assert from "node:assert/strict";
import { FREQUENCIES, makeGarden, makeMelody, makeWeighing, MISSIONS, neighbour, NOTES, PORTS, poweredTiles, rotateTile, type Tier } from "../src/games/workshop/rules";

let seed = 2957;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

assert.equal(neighbour(3, 1, 4, 3), -1, "wires must not wrap between rows");
assert.equal(neighbour(0, 0, 4, 3), -1);
assert.equal(rotateTile(9), 3, "a north-west elbow turns clockwise");
for (let mask = 0; mask < 16; mask++) assert.equal(rotateTile(rotateTile(rotateTile(rotateTile(mask)))), mask);
assert.equal(FREQUENCIES[NOTES.indexOf("A")], 440);

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let variant = 0; variant < 80; variant++) {
      const rngForCase = variant === 0 ? () => 0 : rng;
      const task = makeWeighing(tier, round, rngForCase);
      assert.ok(task.weights.every(w => w > 0 && Number.isInteger(w)));
      const match = Array.from({ length: 1 << task.weights.length }, (_, mask) => task.weights.reduce((s, w, i) => s + (mask & (1 << i) ? w : 0), 0));
      assert.ok(match.includes(task.target));
      const nums = task.clue.match(/\d+/g)?.map(Number) || [];
      const hidden = nums.length > 1 ? nums[1] - nums[0] : nums[0] / 2;
      assert.equal(task.parcels.reduce((s, label) => s + (label === "?" ? hidden : Number(label)), 0), task.target);
      const melody = makeMelody(tier, round, rngForCase);
      assert.ok(melody.length >= 3 && melody.length <= 7);
      assert.ok(melody.every(n => Number.isInteger(n) && n >= 0 && n < NOTES.length));
      assert.ok(new Set(melody).size >= 3);
      const garden = makeGarden(tier, round, rngForCase);
      const powered = poweredTiles(garden);
      assert.ok(garden.lamps.some(i => !powered.has(i)), "puzzle must start unfinished");
      const solved = poweredTiles({ ...garden, tiles: garden.solved });
      assert.ok(garden.lamps.every(i => solved.has(i)));
      garden.solved.forEach((mask, index) => {
        if (mask) assert.ok(solved.has(index), "every wire is part of the solved network");
        let rotated = garden.tiles[index];
        const options: number[] = [];
        for (let n = 0; n < 4; n++) { options.push(rotated); rotated = rotateTile(rotated); }
        assert.ok(options.includes(mask));
        if (index === garden.source || garden.lamps.includes(index)) {
          assert.equal(garden.tiles[index], mask);
          assert.ok(PORTS.some(port => mask === port), "an endpoint has a single port");
        }
      });
    }
  }
}
console.log("All 48 workshop missions checked across 80 variants each.");
