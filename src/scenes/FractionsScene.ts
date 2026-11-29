import Phaser from "phaser";
import { FONT } from "../ui/arcadeKit";
import { fractionRound } from "../games/rounds/fractions";
import { ChoiceGameScene, GameCfg, Round } from "./ChoiceGameScene";

export class FractionsScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Fraction Pizza 🍕",
    subtitle: "Read slices, compare equal-length bars, then fill pizza orders.",
    bg: 0x7f1d1d,
    palette: "fractions",
    end: "Fraction Hero!",
    best: "fractions",
    rounds: 15,
  };

  constructor() {
    super("Fractions");
  }

  private drawPizza(k: number, n: number): Phaser.GameObjects.GameObject[] {
    const g = this.add.graphics();
    const cx = 480;
    const cy = 215;
    const r = 77;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
      g.fillStyle(i < k ? 0xf97316 : 0xfef3c7, 1);
      g.slice(cx, cy, r, a0, a1, false);
      g.fillPath();
      g.lineStyle(3, 0x7c2d12, 1);
      g.slice(cx, cy, r, a0, a1, false);
      g.strokePath();
    }
    return [g];
  }

  private bigText(text: string): Phaser.GameObjects.GameObject[] {
    return [this.add.text(480, 215, text, { fontFamily: FONT, fontSize: "56px", color: "#ffffff", fontStyle: "700" }).setOrigin(0.5)];
  }

  protected makeRound(tier: 0 | 1, round: number): Round {
    const r = fractionRound(tier, Math.random, round);
    const { bars, visual } = r;
    return {
      ...r, boardY: 350,
      visual: () => {
        if (!bars) return visual?.kind === "pizza" ? this.drawPizza(visual.k, visual.n) : visual ? this.bigText(visual.text) : [];
        const graphics = this.add.graphics();
        const objects: Phaser.GameObjects.GameObject[] = [graphics];
        bars.forEach(({ filled, total, label }, row) => {
          const y = bars.length === 1 ? 202 : 174 + row * 62;
          const width = 390 / total;
          for (let i = 0; i < total; i++) {
            graphics.fillStyle(i < filled ? 0xfb923c : 0xfff1c7).fillRect(325 + i * width, y, width, 30);
            graphics.lineStyle(2, 0x7c2d12).strokeRect(325 + i * width, y, width, 30);
          }
          objects.push(this.add.text(300, y + 15, label, { fontFamily: FONT, fontSize: "27px", color: "#ffffff" }).setOrigin(1, 0.5));
        });
        return objects;
      },
    };
  }
}
