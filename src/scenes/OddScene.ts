import { oddMission } from "../games/rounds/odd";
import { ChoiceGameScene, GameCfg, Round } from "./ChoiceGameScene";

export class OddScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Odd One Out 🧐",
    subtitle: "Solve 15 cases. Spot the outsider, name the group, then recruit a match.",
    bg: 0x831843,
    palette: "odd",
    end: "Sharp Thinker!",
    best: "odd",
    rounds: 15,
  };

  constructor() {
    super("Odd");
  }

  protected makeRound(tier: 0 | 1, round: number): Round {
    return oddMission(tier, round, Math.random);
  }
}
