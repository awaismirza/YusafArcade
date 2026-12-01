import { int, pickOf, shuffled } from "../rounds/rng";
import type { Rng } from "../rounds/types";
import type { Tier } from "../workshop/rules";

export interface Organism {
  emoji: string;
  name: string;
  /** Lower-case plural (or mass noun) for sentences: "foxes", "grass". */
  plural: string;
  /** Only on decoys: where the animal really lives ("the ocean"). */
  home?: string;
}

export interface Quiz {
  question: string;
  options: string[];
  correct: number;
  why: string;
}

export interface ChainMission {
  habitat: string;
  /** "a pond", "the ocean": for sentences. */
  place: string;
  emoji: string;
  /** Producer first, top predator last. */
  chain: Organism[];
  /** Shuffled cards: the chain plus any decoys. */
  cards: Organism[];
  quiz?: Quiz;
}

/** "🦊 Fox=foxes" -> organism; the plural defaults to name + "s". */
function organism(text: string): Organism {
  const [head, plural] = text.split("=");
  const space = head.indexOf(" ");
  const name = head.slice(space + 1);
  return { emoji: head.slice(0, space), name, plural: plural ?? `${name.toLowerCase()}s` };
}

const HABITATS: Record<string, [name: string, place: string, emoji: string]> = {
  pond: ["Pond", "a pond", "💧"],
  ocean: ["Ocean", "the ocean", "🌊"],
  savanna: ["Savanna", "the savanna", "☀️"],
  forest: ["Forest", "a forest", "🌳"],
  arctic: ["Arctic", "the Arctic", "❄️"],
  garden: ["Garden", "a garden", "🌻"],
  desert: ["Desert", "the desert", "🏜️"],
  rainforest: ["Rainforest", "the rainforest", "🌴"],
};

/** Real food chains, producer first. Each animal mainly eats the link before it. */
const CHAINS: [habitat: string, links: string][] = [
  ["pond", "🌿 Pondweed=pondweed, 🦆 Duck, 🦊 Fox=foxes"],
  ["pond", "🌿 Pondweed=pondweed, 🐌 Pond snail, 🦆 Duck, 🦊 Fox=foxes"],
  ["pond", "🌿 Pondweed=pondweed, 🐌 Pond snail, 🐸 Frog, 🐍 Grass snake"],
  ["pond", "🦠 Algae=algae, 🦟 Mosquito larva=mosquito larvae, 🐟 Minnow"],
  ["pond", "🦠 Algae=algae, 🦟 Mosquito larva=mosquito larvae, 🐟 Minnow, 🦦 Otter"],
  ["pond", "🦠 Algae=algae, 🦟 Mosquito larva=mosquito larvae, 🐟 Minnow, 🐠 Perch=perch, 🦦 Otter"],
  ["ocean", "🦠 Plant plankton=plant plankton, 🦐 Krill=krill, 🐋 Blue whale"],
  ["ocean", "🌿 Seagrass=seagrass, 🐢 Green turtle, 🦈 Tiger shark"],
  ["ocean", "🌿 Kelp=kelp, 🦀 Crab, 🐙 Octopus=octopuses, 🦈 Shark"],
  ["ocean", "🦠 Plant plankton=plant plankton, 🐟 Sardine, 🦭 Seal, 🦈 Great white shark"],
  ["ocean", "🦠 Plant plankton=plant plankton, 🦐 Krill=krill, 🦑 Squid=squid, 🦭 Seal, 🐋 Orca"],
  ["savanna", "🌾 Grass=grass, 🦓 Zebra, 🦁 Lion"],
  ["savanna", "🌾 Grass=grass, 🦌 Gazelle, 🐆 Cheetah"],
  ["savanna", "🌳 Acacia leaves=acacia leaves, 🦒 Giraffe, 🦁 Lion"],
  ["savanna", "🌾 Grass=grass, 🐃 Wildebeest=wildebeest, 🐊 Crocodile"],
  ["savanna", "🌾 Grass seeds=grass seeds, 🐭 Mouse=mice, 🐍 Snake, 🦅 Eagle"],
  ["savanna", "🌾 Grass=grass, 🦗 Grasshopper, 🦎 Lizard, 🐍 Snake, 🦅 Eagle"],
  ["forest", "🌰 Acorns=acorns, 🐭 Wood mouse=wood mice, 🦉 Owl"],
  ["forest", "🌱 Grass=grass, 🐇 Rabbit, 🦊 Fox=foxes"],
  ["forest", "🌰 Acorns=acorns, 🐿️ Squirrel, 🦊 Fox=foxes"],
  ["forest", "🍃 Oak leaves=oak leaves, 🐛 Caterpillar, 🐦 Blue tit, 🦅 Sparrowhawk"],
  ["forest", "🍃 Leaves=leaves, 🐌 Slug, 🦔 Hedgehog, 🦡 Badger"],
  ["forest", "🍃 Oak leaves=oak leaves, 🐛 Caterpillar, 🕷️ Spider, 🐦 Blue tit, 🦅 Sparrowhawk"],
  ["arctic", "🌱 Lichen=lichen, 🦌 Reindeer=reindeer, 🐺 Wolf=wolves"],
  ["arctic", "🌾 Tundra grass=tundra grass, 🐹 Lemming, 🦉 Snowy owl"],
  ["arctic", "🦠 Sea algae=sea algae, 🦐 Krill=krill, 🦭 Ringed seal, 🐻‍❄️ Polar bear"],
  ["arctic", "🦠 Sea algae=sea algae, 🦐 Krill=krill, 🐟 Arctic cod=arctic cod, 🦭 Seal, 🐻‍❄️ Polar bear"],
  ["garden", "🥕 Carrots=carrots, 🐇 Rabbit, 🦊 Fox=foxes"],
  ["garden", "🥬 Lettuce=lettuce, 🐌 Slug, 🐦 Thrush=thrushes, 🐈 Cat"],
  ["garden", "🥬 Cabbage=cabbage, 🐛 Caterpillar, 🐦 Robin, 🐈 Cat"],
  ["garden", "🌹 Rose leaves=rose leaves, 🪲 Aphid, 🐞 Ladybird, 🐦 Sparrow"],
  ["garden", "🌸 Flower nectar=flower nectar, 🦋 Butterfly=butterflies, 🕷️ Spider, 🐦 Robin"],
  ["garden", "🌹 Rose leaves=rose leaves, 🪲 Aphid, 🐞 Ladybird, 🐦 Sparrow, 🐈 Cat"],
  ["desert", "🌵 Cactus fruit=cactus fruit, 🐭 Pack rat, 🦊 Kit fox=kit foxes"],
  ["desert", "🌾 Desert seeds=desert seeds, 🐭 Kangaroo rat, 🐍 Rattlesnake, 🦅 Hawk"],
  ["desert", "🌿 Desert shrub, 🦗 Grasshopper, 🦂 Scorpion, 🦉 Owl"],
  ["desert", "🌿 Desert shrub, 🦗 Grasshopper, 🦎 Lizard, 🐍 Snake, 🦅 Hawk"],
  ["rainforest", "🥭 Fruit=fruit, 🐒 Monkey, 🐆 Jaguar"],
  ["rainforest", "🌿 Leaves=leaves, 🦥 Sloth, 🦅 Harpy eagle"],
  ["rainforest", "🌸 Flower nectar=flower nectar, 🦋 Butterfly=butterflies, 🐸 Tree frog, 🐍 Snake"],
  ["rainforest", "🌿 Leaves=leaves, 🦗 Cricket, 🐸 Tree frog, 🐍 Snake, 🦅 Harpy eagle"],
];

/** Animals that clearly do not live in the habitats listed after them (their own home and any similar one). */
const DECOYS: [animal: string, home: string, never: string][] = [
  ["🦈 Shark", "the ocean", "ocean arctic"],
  ["🐙 Octopus=octopuses", "the ocean", "ocean arctic"],
  ["🐋 Whale", "the ocean", "ocean arctic"],
  ["🐧 Penguin", "the Antarctic, far to the south", "ocean"],
  ["🐻‍❄️ Polar bear", "the Arctic", "arctic ocean"],
  ["🦁 Lion", "the savanna", "savanna"],
  ["🦒 Giraffe", "the savanna", "savanna"],
  ["🦓 Zebra", "the savanna", "savanna"],
  ["🐪 Camel", "the desert", "desert savanna"],
  ["🐒 Monkey", "the rainforest", "rainforest savanna forest"],
  ["🦥 Sloth", "the rainforest", "rainforest"],
];

export const CHAIN_COUNT = CHAINS.length;

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);

function makeQuiz(chain: Organism[], round: number, rng: Rng): Quiz {
  const n = chain.length;
  const top = chain[n - 1];
  const kind = round < 4 ? 0 : int(rng, 0, 2);
  let question: string, right: string, wrong: string[], why: string;
  if (kind === 0) {
    const i = int(rng, 1, n - 2);
    const gone = chain[i], eater = chain[i + 1], food = chain[i - 1];
    question = `Imagine the ${gone.plural} vanished from this habitat. What happens next?`;
    right = `${cap(eater.plural)}: fewer.  ${cap(food.plural)}: more.`;
    wrong = [`${cap(eater.plural)}: more.  ${cap(food.plural)}: fewer.`, "Nothing changes for the others."];
    why = `${cap(eater.plural)} lose their food, and nothing is left to eat the ${food.plural}.`;
  } else if (kind === 1) {
    const prey = chain[n - 2], below = chain[n - 3];
    question = `Imagine the ${top.plural} vanished from this habitat. What happens next?`;
    right = `${cap(prey.plural)}: more.  ${cap(below.plural)}: fewer.`;
    wrong = [`${cap(prey.plural)}: fewer.  ${cap(below.plural)}: more.`, `${cap(prey.plural)}: more.  ${cap(below.plural)}: more.`];
    why = `With no ${top.plural} hunting them, ${prey.plural} increase and eat more ${below.plural}.`;
  } else {
    question = `Imagine the ${chain[0].plural} vanished from this habitat. What happens next?`;
    right = "Every animal in the chain ends up short of food.";
    wrong = [`Only the ${chain[1].plural} are affected.`, `${cap(top.plural)} are fine: they never eat ${chain[0].plural}.`];
    why = "All the energy in a food chain starts with the producer, so every link above depends on it.";
  }
  const options = shuffled(rng, [right, ...wrong]);
  return { question, options, correct: options.indexOf(right), why };
}

/** Easy: 3 links, then 4. Challenge: 4 then 5 links, decoys from other habitats, and a "what if" question from round 2. */
export function makeChain(tier: Tier, round: number, rng: Rng): ChainMission {
  const length = (round < 4 ? 3 : 4) + tier;
  const [key, links] = pickOf(rng, CHAINS.filter(c => c[1].split(", ").length === length));
  const chain = links.split(", ").map(organism);
  const decoys = tier
    ? shuffled(rng, DECOYS.filter(d => !d[2].split(" ").includes(key))).slice(0, round < 4 ? 2 : 3).map(d => ({ ...organism(d[0]), home: d[1] }))
    : [];
  let cards = shuffled(rng, [...chain, ...decoys]);
  // Never hand over the answer already in order.
  if (chain.every((link, i) => cards.indexOf(link) === i)) cards = [...cards.slice(1), cards[0]];
  const [habitat, place, emoji] = HABITATS[key];
  return { habitat, place, emoji, chain, cards, quiz: tier && round >= 2 ? makeQuiz(chain, round, rng) : undefined };
}

/** Checks the card tapped as link number `built` (0 = producer) and explains the result. */
export function tryLink(mission: ChainMission, built: number, card: Organism): { ok: boolean; msg: string } {
  const { chain, place } = mission;
  if (card === chain[built]) {
    return { ok: true, msg: built ? `Yes! ${cap(card.plural)} eat ${chain[built - 1].plural}.` : "Good start! The producer makes its own food from sunlight." };
  }
  if (card.home) return { ok: false, msg: `${cap(card.plural)} live in ${card.home}, not in ${place}.` };
  if (!built) return { ok: false, msg: `${cap(card.plural)} have to eat. A chain starts with a producer: a plant or algae that makes its own food from sunlight.` };
  const food = chain[built - 1].plural;
  return { ok: false, msg: `${cap(card.plural)} come later in this chain. Look for the animal that mainly eats ${food}.` };
}
