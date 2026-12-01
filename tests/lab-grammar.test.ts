import assert from "node:assert/strict";
import { mulberry32 } from "../src/arena/kit/math";
import { CLASSES, fits, joinTiles, makeMission, SENTENCES, strike, type Tag } from "../src/games/labs/grammar";
import { MISSIONS, type Tier } from "../src/games/workshop/rules";

// The bank itself: big enough, fully tagged, and consistent.
const CLOSED: Record<string, Tag> = {
  the: "d", a: "d", an: "d", some: "d",
  i: "p", you: "p", he: "p", she: "p", it: "p", we: "p", they: "p", us: "p", them: "p",
  and: "c", but: "c", because: "c", although: "c", if: "c", so: "c", yet: "c",
  in: "s", on: "s", at: "s", under: "s", over: "s", into: "s", past: "s", through: "s", across: "s", from: "s", beside: "s", during: "s",
};
const lexicon = new Map<string, Tag>();
for (const tier of [0, 1] as Tier[]) {
  assert.ok(SENTENCES[tier].length >= 20, "at least 20 sentences per tier");
  assert.ok(SENTENCES[tier].filter(s => s.forge).length >= 12, "enough sentences with one sensible word order");
  for (const { words } of SENTENCES[tier]) {
    const text = joinTiles(words.map(w => w.text));
    assert.match(text, /^[A-Z].*[a-z]\.$/, text);
    assert.ok(words.some(w => w.tag === "n" || w.tag === "p") && words.some(w => w.tag === "v"), `needs a subject and a verb: ${text}`);
    for (const word of words) {
      assert.ok(word.tag in CLASSES, `bad tag in: ${text}`);
      assert.equal(word.tag === "x", /^[,.]$/.test(word.text), text);
      const key = word.text.toLowerCase();
      if (CLOSED[key]) assert.equal(word.tag, CLOSED[key], `"${word.text}" in: ${text}`);
      // "inside" is the one word used both as an adverb and as a preposition.
      if (key !== "inside") assert.equal(lexicon.get(key) ?? word.tag, word.tag, `"${word.text}" is tagged two ways`);
      lexicon.set(key, word.tag);
    }
    if (tier === 0) assert.ok(!words.some(w => w.text === ","), "easy sentences have no commas");
  }
}

let checked = 0;
const kinds = new Set<string>();
for (const tier of [0, 1] as Tier[]) {
  for (let round = 0; round < MISSIONS; round++) {
    for (let seed = 1; seed <= 40; seed++) {
      const m = makeMission(tier, round, mulberry32(seed * 541 + round * 17 + tier));
      const where = `tier ${tier} round ${round} seed ${seed}`;
      assert.equal(m.kind, round % 2 ? "forge" : "hammer", "the two mission kinds alternate");
      if (m.kind === "hammer") {
        kinds.add(`${tier}${m.cls}`);
        assert.ok(tier ? true : "nva".includes(m.cls), "easy asks only for nouns, verbs and adjectives");
        assert.ok(m.words.length >= 3 && m.words.length <= 12, where);
        assert.ok(m.words.every(w => w.tag !== "x"), "punctuation is never a tile of its own here");
        const right = new Set(m.words.map((w, i) => (w.tag === m.cls ? i : -1)).filter(i => i >= 0));
        assert.ok(right.size >= 1, where);
        assert.equal(strike(m, right).ok, true, where);
        assert.equal(strike(m, new Set()).ok, false);
        if (right.size > 1) {
          const short = new Set([...right].slice(1));
          const result = strike(m, short);
          assert.equal(result.ok, false);
          assert.ok(result.msg.includes("1 more"), result.msg);
        }
        const strayIndex = m.words.findIndex(w => w.tag !== m.cls);
        const result = strike(m, new Set([...right, strayIndex]));
        assert.equal(result.ok, false, where);
        assert.ok(result.msg.includes(CLASSES[m.words[strayIndex].tag].name), result.msg);
      } else {
        assert.ok(m.answer.length >= 4 && m.answer.length <= 12, where);
        assert.deepEqual([...m.tiles].sort(), [...m.answer].sort());
        assert.notDeepEqual(m.tiles, m.answer, "tiles must start shuffled");
        assert.match(joinTiles(m.answer), /^[A-Z].*\.$/);
        assert.equal(m.answer.includes("."), tier === 1, "challenge has punctuation tiles; easy does not");
        m.answer.forEach((tile, built) => {
          assert.equal(fits(m, built, tile), true);
          for (const other of m.tiles) if (other !== tile) assert.equal(fits(m, built, other), false);
        });
      }
      checked++;
    }
  }
}
for (const need of ["0n", "0v", "0a", "1r", "1p", "1s", "1c"]) assert.ok(kinds.has(need), `never asked for ${need}`);
console.log(`Sentence Forge: ${SENTENCES[0].length} + ${SENTENCES[1].length} sentences, ${checked} missions checked.`);
