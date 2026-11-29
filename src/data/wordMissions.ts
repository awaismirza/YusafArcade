import { pickRounds } from "./pickRounds";
import { EASY_WORDS, HARD_WORDS, type W } from "./wordBank";

const families: [string, string, string][][] = [
  [
    ["BOXES", "One box, two ___", "📦"], ["CATS", "One cat, three ___", "🐈"],
    ["RAINY", "Add a letter to RAIN to describe a wet day", "🌧️"], ["REPLAY", "Build a word that means play again", "🎮"],
    ["HELPER", "Someone who helps is a ___", "🤝"], ["JUMPING", "Turn JUMP into an action happening now", "🐇"],
    ["SUNSET", "Join SUN and SET to name the end of daylight", "🌇"],
  ], [
    ["CARRIED", "Yesterday I ___ the bags. Start with CARRY.", "🛍️"],
    ["BERRIES", "One berry, many ___", "🫐"], ["HOPELESS", "Add a suffix to HOPE to mean without hope", "💭"],
    ["REBUILD", "Add a prefix to BUILD to mean build again", "🧱"],
    ["MISREAD", "Add a prefix to READ to mean read incorrectly", "📖"],
    ["RUNNING", "Start with RUN. What are the athletes doing?", "🏃"],
    ["HAPPIEST", "One is happy, one is happier, one is the ___", "😄"],
  ],
];
const contexts: [string, string, string][][] = [
  [
    ["BRIDGE", "The stream was deep, so we crossed the wooden ___.", "🏞️"],
    ["SHADE", "The sun was hot. We rested in the tree’s ___.", "🌳"],
    ["NEST", "The bird carried twigs to build a ___.", "🐦"],
    ["MELT", "In a warm room, ice begins to ___.", "🧊"],
    ["FLOAT", "We made a paper boat and watched it ___ on the pond.", "⛵"],
    ["TRAIL", "We followed the marked ___ through the forest.", "🥾"],
  ], [
    ["ABSORB", "Dry sponges ___ the water that spills.", "🧽"],
    ["MIGRATE", "Each autumn, these birds ___ to a warmer place.", "🪶"],
    ["PREDICT", "Use the cloud pattern to ___ tomorrow’s weather.", "🌦️"],
    ["FRAGILE", "Pack the glass carefully because it is ___.", "📦"],
    ["EROSION", "The river slowly wore away the bank. This is ___.", "🏞️"],
    ["ESTIMATE", "Make a close guess before counting. First, ___.", "🔢"],
  ],
];

export function wordMissions(tier: 0 | 1): W[] {
  const chapter = (pool: [string, string, string][]) => pickRounds(pool, 4).map(([word, clue, emoji]) => ({ word, clue, emoji }));
  const later = [...chapter(families[tier]), ...chapter(contexts[tier])];
  const used = new Set(later.map(item => item.word));
  return [...pickRounds((tier ? HARD_WORDS : EASY_WORDS).filter(item => !used.has(item.word)), 4), ...later];
}
