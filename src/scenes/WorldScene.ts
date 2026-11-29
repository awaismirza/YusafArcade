import { FONT } from "../ui/arcadeKit";
import { COUNTRIES, type Country } from "../data/countries";
import { ChoiceGameScene, GameCfg, Round, shuffle, withAnswer } from "./ChoiceGameScene";

// Each itinerary visits six regions twice. Use unambiguous capital and region examples.
const ATLAS = COUNTRIES.filter(c => !["Turkey", "Egypt", "South Africa", "Sri Lanka", "Indonesia", "Switzerland"].includes(c.name));
const REGIONS = [...new Set(ATLAS.map(c => c.continent))];

export class WorldScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "World Explorer 🌍", subtitle: "Collect flag stamps, read the atlas and plan a route.",
    bg: 0x1e3a8a, palette: "world", end: "Atlas complete!", best: "world", rounds: 12,
  };
  private stops: Country[] = [];

  constructor() { super("World"); }

  protected makeRound(tier: 0 | 1, round: number): Round {
    if (round === 1) {
      this.stops = shuffle(REGIONS.flatMap(region => shuffle(ATLAS.filter(c => c.continent === region)).slice(0, 2)));
    }
    const stop = this.stops[round - 1];
    const others = shuffle(ATLAS.filter(c => c.continent !== stop.continent));
    let prompt: string, label: string, right: string, distractors: string[];
    if (round <= 4) {
      prompt = tier ? "Flag stamp · Which capital belongs to this flag?" : "Flag stamp · Which country uses this flag?";
      label = stop.flag;
      right = tier ? stop.capital : stop.name;
      distractors = others.map(c => tier ? c.capital : c.name);
    } else if (round <= 8) {
      prompt = tier ? "Atlas desk · Which country has this capital?" : "Atlas desk · Find this country’s continent.";
      label = tier ? stop.capital + "  •  " + stop.continent : stop.flag + "  " + stop.name;
      right = tier ? stop.name : stop.continent;
      distractors = tier ? others.map(c => c.name) : shuffle(REGIONS);
    } else {
      const origin = others[0];
      const sameRegion = shuffle(ATLAS.filter(c => c.continent === origin.continent && c !== origin));
      prompt = tier ? "Route planner · Which capital takes you to the destination region?" : "Route planner · Which country could be your next stop?";
      label = `${origin.name}   →   ${stop.continent}`;
      right = tier ? stop.capital : stop.name;
      distractors = [...sameRegion, ...others].map(c => tier ? c.capital : c.name);
    }
    return {
      prompt, ...withAnswer(right, distractors),
      visual: () => [this.add.text(480, 178, label, { fontFamily: FONT, fontSize: round <= 4 ? "76px" : "34px", color: "#ffffff", fontStyle: "800" }).setOrigin(0.5)],
      explain: `${stop.capital} is the capital of ${stop.name}, in ${stop.continent}.`, fontSize: 25,
    };
  }
}
