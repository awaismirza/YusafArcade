import { pickRounds } from "../data/pickRounds";
import { type Clue, PLANETS } from "./solarData";

export type SurveyClue = Clue & { readings: string; finding: string };

export function solarSurvey(tier: 0 | 1): SurveyClue[] {
  return Array.from({ length: 6 }, (_, i) => {
    const candidates = pickRounds(PLANETS, tier ? 3 : 2);
    const width = i % 2 === 0;
    const value = (p: typeof PLANETS[number]) => width ? p.diameterKm : p.periodYears;
    const ordered = [...candidates].sort((a, b) => value(a) - value(b));
    const middle = tier === 1 && i >= 4;
    const high = i === 1 || i === 2 || i === 5;
    const target = middle ? ordered[1] : ordered[high ? ordered.length - 1 : 0];
    const property = width ? "width" : "orbital period";
    const descriptor = middle ? "middle" : high ? "greatest" : "smallest";
    const unit = width ? "km" : "Earth years";
    const reading = (p: typeof target) => value(p).toLocaleString("en-AU", { maximumFractionDigits: 3 });
    return {
      q: `Which planet has the ${descriptor} ${property} in this survey?`,
      readings: candidates.map(p => `${p.name} · ${reading(p)} ${unit}`).join("   |   "),
      finding: `From smallest to greatest: ${ordered.map(p => p.name).join(" → ")}.`,
      answer: target.id, tier,
    };
  });
}
