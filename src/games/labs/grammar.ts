import { pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

/** n noun, v verb, a adjective, r adverb, p pronoun, s preposition, c conjunction, d determiner, x punctuation. */
export type Tag = "n" | "v" | "a" | "r" | "p" | "s" | "c" | "d" | "x";

export const CLASSES: Record<Tag, { name: string; job: string }> = {
  n: { name: "noun", job: "it names a person, place or thing" },
  v: { name: "verb", job: "it tells what someone or something does or is" },
  a: { name: "adjective", job: "it describes a noun" },
  r: { name: "adverb", job: "it tells how, when, where or how often something happens" },
  p: { name: "pronoun", job: "it stands in for a noun" },
  s: { name: "preposition", job: "it links a noun to the rest of the sentence, often showing where or when" },
  c: { name: "conjunction", job: "it joins words or clauses together" },
  d: { name: "determiner", job: "it points to a noun, like the, a or some" },
  x: { name: "punctuation mark", job: "it is not a word" },
};

/**
 * Hand-written sentences, tagged word by word ("word:tag"). Every sentence ends with a full stop, added by the code.
 * A leading "!" marks a sentence that is only used for "hammer the word": its words could be put in more than one
 * sensible order (movable adverbs, adjectives that fit either noun), so it would be unfair as a word-order puzzle.
 * Deliberately avoided: possessives (my, his), "to" + verb, numbers, and words whose class is open to argument.
 */
const BANK: [string[], string[]] = [
  [
    "Sam:n fed:v the:d hungry:a ducks:n",
    "She:p found:v a:d shiny:a coin:n",
    "Mia:n painted:v a:d colourful:a rainbow:n",
    "He:p kicked:v the:d muddy:a ball:n",
    "Omar:n reads:v exciting:a stories:n",
    "We:p watched:v a:d funny:a film:n",
    "Ali:n climbed:v the:d tallest:a tree:n",
    "I:p heard:v a:d strange:a noise:n",
    "They:p built:v a:d huge:a sandcastle:n",
    "Zara:n baked:v some:d tasty:a biscuits:n",
    "The:d owl:n hunts:v mice:n at:s night:n",
    "The:d frog:n jumped:v into:s the:d pond:n",
    "The:d kite:n flew:v over:s the:d hill:n",
    "The:d rabbit:n hid:v under:s the:d hedge:n",
    "The:d rocket:n zoomed:v past:s the:d moon:n",
    "The:d children:n played:v football:n in:s the:d park:n",
    "!The:d hungry:a dog:n ate:v a:d bone:n",
    "!A:d little:a bird:n built:v a:d nest:n",
    "!The:d tall:a giraffe:n eats:v leaves:n",
    "!The:d old:a clock:n ticked:v loudly:r",
    "!The:d chef:n baked:v a:d delicious:a cake:n",
    "!The:d clever:a girl:n solved:v the:d puzzle:n",
    "!The:d farmer:n planted:v tiny:a seeds:n",
    "!The:d pirate:n buried:v the:d golden:a treasure:n",
    "!The:d rabbit:n nibbled:v a:d crunchy:a carrot:n",
    "!The:d brave:a knight:n polished:v a:d rusty:a shield:n",
    "!The:d sleepy:a cat:n found:v a:d warm:a blanket:n",
    "!A:d small:a spider:n spun:v a:d sticky:a web:n",
    "!The:d shiny:a robot:n carried:v a:d heavy:a box:n",
    "!The:d fierce:a wind:n shook:v the:d tall:a trees:n",
    "!A:d red:a kite:n floated:v above:s the:d green:a hills:n",
    "!The:d noisy:a monkey:n grabbed:v a:d ripe:a banana:n",
  ],
  [
    "Before:s breakfast:n ,:x he:p feeds:v the:d chickens:n",
    "If:c you:p heat:v ice:n ,:x it:p melts:v",
    "If:c it:p snows:v ,:x the:d school:n closes:v",
    "Because:c it:p rained:v ,:x we:p stayed:v inside:r",
    "The:d river:n flooded:v because:c the:d snow:n melted:v",
    "The:d kettle:n whistled:v ,:x so:c Dad:n made:v tea:n",
    "Bees:n visit:v flowers:n because:c they:p need:v nectar:n",
    "During:s the:d night:n ,:x an:d owl:n hooted:v outside:r",
    "She:p solved:v the:d puzzle:n although:c it:p looked:v hard:a",
    "The:d door:n creaked:v ,:x and:c a:d bat:n flew:v out:r",
    "Cyclists:n wear:v helmets:n because:c roads:n are:v dangerous:a",
    "The:d moon:n looks:v bright:a because:c it:p reflects:v sunlight:n",
    "We:p cheered:v because:c the:d team:n scored:v a:d goal:n",
    "Under:s the:d bridge:n ,:x a:d troll:n counted:v shiny:a coins:n",
    "After:s the:d storm:n ,:x a:d rainbow:n appeared:v above:s the:d hills:n",
    "She:p opened:v the:d box:n and:c found:v a:d key:n inside:s it:p",
    "Penguins:n waddle:v on:s land:n ,:x but:c they:p glide:v through:s water:n",
    "!She:p whispered:v quietly:r because:c the:d baby:n slept:v",
    "!The:d spider:n waited:v patiently:r in:s the:d web:n",
    "!He:p ran:v quickly:r ,:x but:c he:p missed:v the:d bus:n",
    "!The:d fox:n crept:v silently:r through:s the:d frosty:a grass:n",
    "!The:d rain:n fell:v heavily:r ,:x so:c we:p played:v indoors:r",
    "!He:p never:r eats:v sprouts:n ,:x yet:c he:p loves:v cabbage:n",
    "!She:p waved:v at:s us:p from:s the:d crowded:a platform:n",
    "!It:p suddenly:r jumped:v over:s the:d fence:n and:c vanished:v",
    "!A:d curious:a seal:n swam:v beside:s the:d boat:n and:c watched:v them:p",
    "!The:d old:a lighthouse:n stood:v proudly:r on:s the:d rocky:a cliff:n",
    "!We:p carefully:r carried:v the:d fragile:a vase:n across:s the:d room:n",
    "!Although:c the:d cave:n looked:v dark:a ,:x she:p bravely:r stepped:v inside:r",
    "!The:d tired:a explorers:n slowly:r climbed:v towards:s the:d icy:a summit:n",
    "!They:p packed:v sandwiches:n and:c they:p carried:v them:p up:s the:d mountain:n",
    "!Wolves:n often:r hunt:v in:s packs:n ,:x but:c tigers:n usually:r hunt:v alone:r",
  ],
];

export interface Word { text: string; tag: Tag }
export interface Sentence { words: Word[]; forge: boolean }

/** The whole bank, parsed, with the closing full stop as the last token. */
export const SENTENCES: [Sentence[], Sentence[]] = [0, 1].map(tier => BANK[tier].map(raw => {
  const forge = !raw.startsWith("!");
  const words = raw.replace("!", "").split(" ").map(token => {
    const cut = token.lastIndexOf(":");
    return { text: token.slice(0, cut), tag: token.slice(cut + 1) as Tag };
  });
  return { words: [...words, { text: ".", tag: "x" as Tag }], forge };
})) as [Sentence[], Sentence[]];

export interface Hammer {
  kind: "hammer";
  cls: Tag;
  /** Punctuation is glued to the word before it, so every tile is a real word. */
  words: Word[];
}

export interface Forge {
  kind: "forge";
  /** Shuffled tiles. */
  tiles: string[];
  /** The tiles in sentence order. */
  answer: string[];
}

export type Mission = Hammer | Forge;

/** Joins tiles into a readable sentence: no space before punctuation. */
export const joinTiles = (tiles: readonly string[]): string => tiles.join(" ").replace(/ ([,.])/g, "$1");

function glue(sentence: Sentence): Word[] {
  const out: Word[] = [];
  for (const word of sentence.words) {
    if (word.tag === "x") out[out.length - 1] = { ...out[out.length - 1], text: out[out.length - 1].text + word.text };
    else out.push({ ...word });
  }
  return out;
}

/** Word classes asked for on hammer rounds 0, 2, 4, 6. */
const ASK: [Tag[][], Tag[][]] = [
  [["v"], ["a"], ["n"], ["n", "a"]],
  [["a", "n"], ["p", "s"], ["r"], ["c", "s", "p"]],
];

/** Picks from a window of the pool that slides towards the longer sentences as the round number rises. */
function pickByRound<T>(rng: Rng, pool: T[], round: number, size: (item: T) => number): T {
  const sorted = [...pool].sort((a, b) => size(a) - size(b));
  const width = Math.max(1, Math.ceil(sorted.length / 3));
  const start = Math.round((sorted.length - width) * round / 7);
  return pickOf(rng, sorted.slice(start, start + width));
}

/** Even rounds: tap every word of one class. Odd rounds: put shuffled tiles back into the sentence. */
export function makeMission(tier: Tier, round: number, rng: Rng): Mission {
  const bank = SENTENCES[tier];
  if (round % 2 === 0) {
    const cls = pickOf(rng, ASK[tier][round / 2]);
    const pool = bank.map(glue).filter(words => words.some(w => w.tag === cls));
    return { kind: "hammer", cls, words: pickByRound(rng, pool, round, words => words.length) };
  }
  const sentence = pickByRound(rng, bank.filter(s => s.forge), round, s => s.words.length);
  // Easy keeps the full stop on the last word; Challenge makes commas and the full stop tiles of their own.
  const answer = tier ? sentence.words.map(w => w.text) : glue(sentence).map(w => w.text);
  let tiles = shuffled(rng, answer);
  while (tiles.every((tile, i) => tile === answer[i])) tiles = [...tiles.slice(1), tiles[0]];
  return { kind: "forge", tiles, answer };
}

const article = (name: string) => `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
const bare = (text: string) => text.replace(/[,.]/g, "");

/** Checks the words picked on a hammer mission and explains the first thing that is wrong. */
export function strike(mission: Hammer, picked: ReadonlySet<number>): { ok: boolean; msg: string } {
  const { cls, words } = mission;
  const { name, job } = CLASSES[cls];
  const stray = [...picked].find(i => words[i].tag !== cls);
  if (stray !== undefined) {
    const other = CLASSES[words[stray].tag];
    return { ok: false, msg: `"${bare(words[stray].text)}" is ${article(other.name)}, not ${article(name)}: ${other.job}.` };
  }
  const wanted = words.filter(w => w.tag === cls);
  const missing = wanted.length - picked.size;
  if (missing > 0) {
    return { ok: false, msg: picked.size ? `Right so far, but ${missing} more ${name}${missing > 1 ? "s are" : " is"} hiding. Remember: ${job}.` : `Tap the words first. ${article(name)[0].toUpperCase()}${article(name).slice(1)}: ${job}.` };
  }
  return { ok: true, msg: `Struck! ${wanted.map(w => bare(w.text)).join(", ")}. ${name[0].toUpperCase()}${name.slice(1)}: ${job}.` };
}

/** Is `tile` the right tile to place after `built` tiles? Compared as text, so twin tiles ("the", "the") are interchangeable. */
export const fits = (mission: Forge, built: number, tile: string): boolean => mission.answer[built] === tile;
