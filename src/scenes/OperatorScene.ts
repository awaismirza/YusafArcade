import Phaser from "phaser";
import { FONT } from "../ui/arcadeKit";
import { operatorRound } from "../games/rounds/operator";
import { ChoiceGameScene, GameCfg, Round } from "./ChoiceGameScene";

export class OperatorScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Missing Sign ➕",
    subtitle: "Find missing signs, compare expressions, then balance both sides.",
    bg: 0x3b0764,
    palette: "operator",
    end: "Sign Master!",
    best: "operator",
    rounds: 15,
  };

  constructor() {
    super("Operator");
  }

  private eq(text: string): Phaser.GameObjects.GameObject[] {
    return [this.add.text(480, 211, text, { fontFamily: FONT, fontSize: "58px", color: "#ffffff", fontStyle: "700" }).setOrigin(0.5)];
  }

  protected makeRound(tier: 0 | 1, round: number): Round {
    const r = operatorRound(tier, Math.random, round);
    const v = r.visual;
    const balance = r.balance;
    return {
      ...r, boardY: 350,
      visual: () => {
        if (!balance) return v?.kind === "text" ? this.eq(v.text) : [];
        const g = this.add.graphics();
        g.fillStyle(0xfacc15).fillTriangle(480, 232, 454, 272, 506, 272);
        g.lineStyle(6, 0xe9d5ff).lineBetween(248, 230, 712, 230);
        return [g, ...balance.map((side, i) => this.add.text(330 + 300 * i, 192, side, {
          fontFamily: FONT, fontSize: "38px", fontStyle: "800", color: "#ffffff",
        }).setOrigin(0.5))];
      },
    };
  }
}
