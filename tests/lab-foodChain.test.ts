import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { CHAIN_COUNT, makeChain, tryLink } from "../src/games/labs/foodChain";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

assert.ok(CHAIN_COUNT >= 30, "a decent pool of chains");
const seen = new Set<string>();
let checked = 0;

for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 40; seed++) {
      const m = makeChain(tier, round, mulberry32(seed * 977 + round * 13 + tier));
      const where = `tier ${tier} round ${round} seed ${seed} (${m.habitat})`;
      seen.add(m.chain.map(o => o.name).join(">"));
      assert.equal(m.chain.length, (round < 4 ? 3 : 4) + tier, where);
      const decoys = m.cards.filter(c => c.home);
      assert.equal(decoys.length, tier ? (round < 4 ? 2 : 3) : 0, where);
      assert.equal(m.cards.length, m.chain.length + decoys.length);
      assert.ok(m.cards.length <= 8, "cards fit one row");
      assert.equal(new Set(m.cards.map(c => c.name)).size, m.cards.length, `card names are unique: ${where}`);
      assert.ok(m.chain.every(link => m.cards.includes(link)));
      assert.ok(m.cards.some((card, i) => card !== m.chain[i]), "cards must not start in order");
      for (const card of m.cards) {
        assert.ok(card.emoji.length > 0 && card.name.length > 2 && card.plural === card.plural.toLowerCase(), `${where}: ${card.name}`);
        assert.ok(card.name.split(" ").every(word => word.length <= 11), `"${card.name}" must fit on a card`);
      }

      // Solvable: tapping the chain in order always works; every other card is refused with a reason.
      m.chain.forEach((link, built) => {
        assert.equal(tryLink(m, built, link).ok, true);
        for (const card of m.cards) {
          if (card === link || m.chain.indexOf(card) >= 0 && m.chain.indexOf(card) < built) continue;
          const result = tryLink(m, built, card);
          assert.equal(result.ok, false, where);
          assert.ok(result.msg.length > 20);
          if (card.home) assert.ok(result.msg.includes(card.home));
        }
      });

      assert.equal(Boolean(m.quiz), tier === 1 && round >= 2, where);
      if (m.quiz) {
        assert.equal(m.quiz.options.length, 3);
        assert.equal(new Set(m.quiz.options).size, 3, `options differ: ${where}`);
        assert.ok(m.quiz.correct >= 0 && m.quiz.correct < 3);
        assert.ok(m.quiz.question.includes("vanished") && m.quiz.why.length > 20);
        const gone = m.chain.findIndex(o => m.quiz!.question.includes(`the ${o.plural} vanished`));
        assert.ok(gone >= 0, where);
        const answer = m.quiz.options[m.quiz.correct];
        // Removing a middle link: whatever eats it declines, whatever it ate increases.
        if (gone > 0 && gone < m.chain.length - 1) {
          assert.ok(answer.toLowerCase().includes(`${m.chain[gone + 1].plural}: fewer`), `${where}: ${answer}`);
          assert.ok(answer.toLowerCase().includes(`${m.chain[gone - 1].plural}: more`), `${where}: ${answer}`);
        }
        // Removing the top predator: its prey increases and eats more of the link below.
        if (gone === m.chain.length - 1) {
          assert.ok(answer.toLowerCase().includes(`${m.chain[gone - 1].plural}: more`), `${where}: ${answer}`);
          assert.ok(answer.toLowerCase().includes(`${m.chain[gone - 2].plural}: fewer`), `${where}: ${answer}`);
        }
        if (gone === 0) assert.ok(answer.startsWith("Every animal"));
      }
      checked++;
    }
  }
}
assert.ok(seen.size >= 30, `runs should vary: saw ${seen.size} different chains`);
console.log(`Food Chain Builder: ${checked} missions checked, ${seen.size} different chains seen.`);
