import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { wordDeck, soundChoices, storyDeck, shuffleStory, firstMisplaced, soundAnchor, marketOrder, AU_COINS, changeDue, money } from "../src/games/learning/workshopRounds";

for (const tier of [0, 1] as const) {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = mulberry32(seed);
    const words = wordDeck(tier, rng);
    assert.equal(words.length, 5);
    assert.equal(new Set(words.map(w => w.chunks.join(""))).size, 5);
    assert.ok(words[4].chunks.length > words[0].chunks.length);
    for (const word of words) {
      assert.match(word.chunks.join(""), /^[a-z]+$/);
      for (let i = 0; i < word.chunks.length; i++) {
        const options = soundChoices(word, i, rng);
        assert.equal(new Set(options).size, 3);
        assert.ok(options.includes(word.chunks[i]));
        assert.ok(soundAnchor(word.chunks[i]));
      }
    }
    const stories = storyDeck(tier, rng);
    assert.equal(stories.length, 4);
    assert.equal(new Set(stories.map(s => s.title)).size, 4);
    for (const story of stories) {
      const first = shuffleStory(story, 0, rng);
      assert.equal(first.filter((id, position) => id !== position).length, 2);
      const order = shuffleStory(story, 3, rng);
      assert.ok(order.every((id, position) => id !== position));
      assert.ok(firstMisplaced(order) >= 0);
      order.sort((a, b) => a - b);
      assert.equal(firstMisplaced(order), -1);
      assert.equal(story.beats.length, tier === 0 ? 3 : 4);
      assert.equal(story.hints.length, story.beats.length - 1);
    }
    for (let round = 0; round < 5; round++) {
      const order = marketOrder(tier, round, rng);
      const price = order.items.reduce((n, item) => n + item.cents, 0);
      const target = changeDue(order);
      assert.ok(Number.isSafeInteger(target) && target > 0 && target % 5 === 0);
      assert.equal(target, order.paid === null ? price : order.paid - price);
      assert.equal(order.paid === null, tier === 0 && round < 3);
      assert.equal(order.items.length, tier === 1 && round >= 2 ? 2 : 1);
    }
  }
}
assert.deepEqual(AU_COINS, [5, 10, 20, 50, 100, 200]);
assert.equal(money(105), "$1.05");
assert.equal(money(5), "5c");
console.log("Word decks, sound choices, story sequencing and Australian coin orders passed.");
