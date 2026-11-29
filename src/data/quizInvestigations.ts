import { pickRounds } from "./pickRounds";
import { type QA, QUIZ_EASY, QUIZ_HARD } from "./quizBank";

const fieldwork: QA[][] = [
  [
    ["🌷", "A gardener wants to count visiting bees. What should she record?", "One mark per visit", ["The fence colour", "The day’s date only", "The tallest tree"], "A tally gives each visit one mark, even if a bee comes back."],
    ["🧊", "Two ice cubes start the same size. Which is likely to melt first?", "The one in warm water", ["The one in a freezer", "Both stay frozen", "The roundest one"], "Heat flows from the warm water into the ice."],
    ["🔍", "You find tiny tracks in mud. What can you observe directly?", "Their shape", ["The animal’s name", "Its exact age", "Its favourite food"], "Track shape is visible. Identifying the animal takes more evidence."],
    ["🌱", "How could you see if a seedling grew this week?", "Measure it twice", ["Count its neighbours", "Smell its leaves", "Weigh the watering can"], "Compare its height at the start and end of the week."],
    ["🪵", "A twig floats in water. Which claim did this test show?", "This twig floats", ["All wood floats", "Everything light floats", "Twigs never sink"], "One test tells you about the twig you tested."],
    ["🌤️", "How can you check if a shadow moves during the day?", "Mark its tip each hour", ["Move the object", "Paint it darker", "Count the clouds once"], "Keep the object still and compare the marks."],
  ], [
    ["🌱", "To test how light affects growth, what should differ between pots?", "Light exposure", ["Water and soil too", "Seed type and pot size", "Every condition"], "Change one condition and keep the others alike for a fair test."],
    ["🛝", "A toy car rolls 40, 42 and 41 cm. Why repeat the run?", "To see how results vary", ["To change the ramp", "To pick the largest only", "To make the car heavier"], "Repeated trials show the spread of distances."],
    ["☁️", "It rained on two cloudy days. Which claim fits the evidence?", "Some cloudy days were wet", ["Every cloud makes rain", "All wet days are cold", "Rain is impossible at night"], "These observations support a claim about those two days."],
    ["🧲", "A magnet attracts a steel nail. Which test explores the material?", "Try a similar copper nail", ["Change three things", "Try the same nail twice", "Use a bigger magnet"], "Keeping the shape similar helps isolate the material."],
    ["🌡️", "Two thermometers disagree. What is a fair first check?", "Put them side by side", ["Choose the warmer one", "Hide the colder one", "Put one in sunlight"], "Both instruments should measure the same place at the same time."],
    ["🐦", "A survey finds more birds at dawn. What should you compare next?", "Equal-length observations", ["Only the longest count", "Different habitats and times", "Only rainy afternoons"], "Equal observation time helps compare visits fairly."],
  ],
];

const logs = [
  ["Birds spotted", "garden", "pond", "wood"], ["Seeds sprouted", "tray A", "tray B", "tray C"],
  ["Visitors counted", "gate A", "gate B", "gate C"], ["Shells counted", "cove", "beach", "pool"],
  ["Books read", "team A", "team B", "team C"], ["Butterflies seen", "roses", "herbs", "lilies"],
];

export function quizMission(tier: 0 | 1): QA[] {
  const observations = pickRounds(logs, 4).map(([title, ...labels], i): QA => {
    const [a, b, c] = pickRounds([2, 3, 4, 5, 6, 7, 8, 9], 3);
    const log = labels.map((label, j) => label + "  " + [a, b, c][j]).join("     ·     ");
    if (tier) {
      const difference = Math.abs(a - b);
      const ordered = [a, b, c].sort((x, y) => x - y);
      const tasks = [
        { ask: "How far apart are the first two counts?", value: difference, why: `${Math.max(a, b)} − ${Math.min(a, b)} = ${difference}.` },
        { ask: "What is the total for the last two groups?", value: b + c, why: `Add the last two counts: ${b} + ${c} = ${b + c}.` },
        { ask: "How many were counted in all?", value: a + b + c, why: `Add each group once: ${a} + ${b} + ${c} = ${a + b + c}.` },
        { ask: "What is the middle count when you sort them?", value: ordered[1],
          why: `In order, the counts are ${ordered.join(", ")}. Choose the middle one.` },
      ];
      const task = tasks[i];
      const alternatives = [a, b, c, difference, a + b, b + c, a + b + c, task.value - 1, task.value + 1];
      const wrong = pickRounds([...new Set(alternatives.filter(n => n !== task.value && n >= 0))], 3);
      return [log, title + " · " + task.ask, String(task.value), [String(wrong[0]), String(wrong[1]), String(wrong[2])], task.why];
    }
    const value = i % 2 === 0 ? Math.max(a, b, c) : Math.min(a, b, c);
    const right = labels[[a, b, c].indexOf(value)];
    return [log, title + (i % 2 === 0 ? " · Where was the highest count?" : " · Where was the lowest count?"),
      right, [...labels.filter(label => label !== right), "All equal"] as [string, string, string], `The count for ${right} was ${value}.`];
  });
  return [...pickRounds(tier ? QUIZ_HARD : QUIZ_EASY, 4), ...observations, ...pickRounds(fieldwork[tier], 4)];
}
