import assert from "node:assert/strict";
import { wordMissions } from "../src/data/wordMissions";
import { quizMission } from "../src/data/quizInvestigations";
import { solarSurvey } from "../src/solar/survey";
import { PLANETS } from "../src/solar/solarData";

for (const tier of [0, 1] as const) {
  for (let run = 0; run < 60; run++) {
    const words = wordMissions(tier);
    assert.equal(new Set(words.map(item => item.word)).size, 12);
    assert.ok(words.every(item => /^[A-Z]+$/.test(item.word)));
    const quiz = quizMission(tier);
    assert.equal(quiz.length, 12);
    for (const [, , right, wrong] of quiz.slice(4)) assert.equal(new Set([right, ...wrong]).size, 4);
    const survey = solarSurvey(tier);
    assert.equal(survey.length, 6);
    for (const clue of survey) {
      const readings = clue.readings.split("|").map(part => {
        const [name, value] = part.trim().split(" · ");
        return { planet: PLANETS.find(p => p.name === name)!, value: parseFloat(value.replaceAll(",", "")) };
      }).sort((a, b) => a.value - b.value);
      assert.equal(readings.length, tier === 0 ? 2 : 3);
      const rank = clue.q.includes("greatest") ? readings.length - 1 : clue.q.includes("middle") ? 1 : 0;
      assert.equal(clue.answer, readings[rank].planet.id);
    }
  }
}
