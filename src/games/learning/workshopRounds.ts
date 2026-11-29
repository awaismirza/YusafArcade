import { pickRounds } from "../../data/pickRounds";

export type Tier = 0 | 1;
type Random = () => number;
export type OrchardWord = { picture: string; clue: string; chunks: string[] };
const word = (picture: string, clue: string, spelling: string): OrchardWord => ({ picture, clue, chunks: spelling.split(" ") });

const WORDS = [
  [
    word("🐚", "A crab might live in this hard case.", "sh ell"),
    word("🐥", "A baby hen just out of its egg.", "ch ick"),
    word("🛎️", "Ring this to make a ding!", "b ell"),
    word("🦆", "This bird paddles and quacks.", "d uck"),
    word("🐟", "It has fins and breathes through gills.", "f i sh"),
    word("🌙", "It circles Earth and lights up the night.", "m oo n"),
    word("🌧️", "It falls from clouds in drops.", "r ai n"),
    word("🐐", "This farm animal has horns and says maa.", "g oa t"),
  ],
  [
    word("🪑", "A seat with a back and legs.", "ch air"),
    word("🦐", "A small sea creature with a curved body.", "shr i mp"),
    word("🥣", "Use this to scoop up soup.", "sp oo n"),
    word("🚂", "It rolls along a railway track.", "tr ai n"),
    word("👻", "A spooky visitor in a haunted house.", "gh o s t"),
    word("🧣", "Wrap this around your neck on a cold day.", "s c ar f"),
    word("🦷", "You brush these after breakfast.", "t ee th"),
    word("🏕️", "Pegs and poles hold this shelter up.", "t e n t"),
    word("🍞", "The crunchy outer layer of a loaf.", "cr u s t"),
  ],
];

const SOUND_GROUPS = [
  ["sh", "ch", "th", "f", "b", "d", "m", "r", "g", "t", "n", "s", "c", "gh"],
  ["i", "e", "u", "o", "ai", "oa", "oo", "ee", "ar", "air"],
  ["ell", "ick", "uck"],
  ["shr", "sp", "tr", "cr"],
  ["mp", "nd", "nt"],
];

const ANCHORS: Record<string, string> = {
  sh: "ship", ch: "chin", th: "thin", f: "fin", b: "bat", d: "dig", m: "mud", r: "red",
  g: "gap", t: "tap", n: "net", s: "sun", c: "cup", gh: "ghoul", i: "sit", e: "hen",
  u: "mud", o: "go", ai: "sail", oa: "boat", oo: "pool", ee: "seed", ar: "star",
  air: "hair", ell: "well", ick: "quick", uck: "luck", shr: "shrub", sp: "spin",
  tr: "trip", cr: "crab", mp: "lamp",
};

export function soundAnchor(chunk: string): string {
  return ANCHORS[chunk];
}

export function wordDeck(tier: Tier, rng: Random = Math.random): OrchardWord[] {
  const boundary = tier === 0 ? 2 : 3;
  const pool = WORDS[tier];
  return [
    ...pickRounds(pool.filter(w => w.chunks.length <= boundary), 2, rng).sort((a, b) => a.chunks.length - b.chunks.length),
    ...pickRounds(pool.filter(w => w.chunks.length > boundary), 3, rng),
  ];
}

export function soundChoices(w: OrchardWord, slot: number, rng: Random = Math.random): string[] {
  const target = w.chunks[slot];
  const group = SOUND_GROUPS.find(parts => parts.includes(target))!;
  const others = pickRounds(group.filter(c => c !== target), 2, rng);
  return pickRounds([target, ...others], 3, rng);
}

export type LoomStory = { title: string; beats: string[]; hints: string[] };
const STORIES: LoomStory[][] = [
  [
    { title: "The paper fleet", beats: ["Ari folds a paper boat.", "The boat floats into a drain.", "Ari fishes it out with a stick."], hints: ["Which part makes the boat?", "It has to float away before Ari can rescue it."] },
    { title: "The tall shelf", beats: ["Mia spots a book up high.", "Mia fetches a step stool.", "Standing on it, she gets the book."], hints: ["What makes Mia need a stool?", "She needs the stool before she can stand on it."] },
    { title: "One muddy print", beats: ["Pip walks through a puddle.", "His wet paw marks the floor.", "Jo wipes the print away."], hints: ["How does Pip get a wet paw?", "A print must exist before Jo can clean it."] },
    { title: "The sleepy seed", beats: ["Lee plants a sunflower seed.", "A green shoot pokes out.", "The shoot grows a yellow flower."], hints: ["What goes into the soil first?", "Look for the shoot a flower can grow on."] },
    { title: "The loose wheel", beats: ["A wheel falls off Mo’s cart.", "Mo clips the wheel back on.", "The repaired cart rolls home."], hints: ["What goes wrong with the cart?", "Mo has to repair it before it rolls home."] },
    { title: "A chilly rabbit", beats: ["Bea finds a shivering rabbit.", "She tucks it into a blanket.", "The warm rabbit falls asleep."], hints: ["What makes Bea reach for a blanket?", "The blanket warms the rabbit."] },
  ],
  [
    { title: "The ink map", beats: ["Rain washes away Kim’s ink map.", "Kim follows muddy boot prints instead.", "The prints end at a red gate.", "Behind the gate, Kim finds camp."], hints: ["Why does Kim need a new route?", "Which clue does Kim follow?", "The trail has to reach the gate before Kim goes inside."] },
    { title: "The night signal", beats: ["Fog hides Ren’s boat from shore.", "Ren flashes a torch through the fog.", "A keeper spots the flash.", "The keeper guides Ren to the dock."], hints: ["What makes a signal necessary?", "What creates the flash?", "The keeper must spot Ren before helping."] },
    { title: "The crooked cake", beats: ["One table leg cracks.", "The table tilts the cake.", "Jam slides onto the table.", "Sol wipes up the sticky spill."], hints: ["What starts the tilt?", "Which movement makes the jam slide?", "The jam has to spill before Sol can wipe it up."] },
    { title: "The seed swap", beats: ["Aya saves seeds from a pumpkin.", "She swaps the seeds for beans.", "She plants the beans by a fence.", "A bean vine climbs the fence."], hints: ["What does Aya need for the swap?", "How does Aya get her beans?", "Which step puts the beans in soil?"] },
    { title: "The broken bell", beats: ["A bicycle bell loses its spring.", "Nia fits a spare spring inside.", "She rings the mended bell.", "Hearing it, a walker steps aside."], hints: ["Which part breaks?", "The spring must be fitted before the bell rings.", "What sound does the walker react to?"] },
    { title: "The frozen key", beats: ["Frost traps a key in its lock.", "Cal warms the lock with a cloth.", "The loosened key turns.", "Cal opens the door to the hut."], hints: ["What stops the key from turning?", "Which action loosens the key?", "The lock must turn before the door opens."] },
  ],
];

export function storyDeck(tier: Tier, rng: Random = Math.random): LoomStory[] {
  return pickRounds(STORIES[tier], 4, rng);
}

export function firstMisplaced(order: number[]): number {
  return order.findIndex((beat, slot) => beat !== slot);
}

export function shuffleStory(story: LoomStory, round: number, rng: Random = Math.random): number[] {
  const order = story.beats.map((_, i) => i);
  // A two-card swap first, then longer cycles that need multiple moves.
  const cycle = pickRounds(order, Math.min(order.length, 2 + round), rng);
  cycle.forEach((position, i) => { order[position] = cycle[(i + 1) % cycle.length]; });
  return order;
}

export const AU_COINS = [5, 10, 20, 50, 100, 200] as const;
export type MarketOrder = { items: { name: string; picture: string; cents: number }[]; paid: number | null };
const PRODUCE = [
  ["Apple", "🍎"], ["Carrot", "🥕"], ["Pear", "🍐"], ["Lemon", "🍋"],
  ["Tomato", "🍅"], ["Corn", "🌽"], ["Banana", "🍌"], ["Peach", "🍑"],
];

export function marketOrder(tier: Tier, round: number, rng: Random = Math.random): MarketOrder {
  const count = tier === 1 && round >= 2 ? 2 : 1;
  const items = pickRounds(PRODUCE, count, rng).map(([name, picture]) => ({
    name, picture, cents: tier === 0 ? 15 + 5 * Math.floor(rng() * (round === 0 ? 8 : 16)) : 55 + 5 * Math.floor(rng() * 34),
  }));
  const total = items.reduce((n, item) => n + item.cents, 0);
  const paid = tier === 0 && round < 3 ? null : [100, 200, 500].find(note => note > total)!;
  return { items, paid };
}

export function changeDue(order: MarketOrder): number {
  const price = order.items.reduce((n, item) => n + item.cents, 0);
  return order.paid === null ? price : order.paid - price;
}

export function money(cents: number): string {
  return cents < 100 ? `${cents}c` : `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
