import Phaser from "phaser";
import { FONT } from "../ui/arcadeKit";
import { ChoiceGameScene, GameCfg, Round } from "./ChoiceGameScene";

import { clockRound } from "../games/rounds/clock";

export class ClockScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Clock Reader ⏰",
    subtitle: "Read the hands, plan a trip, then measure elapsed time.",
    bg: 0x0c4a6e,
    palette: "clock",
    end: "Time Master!",
    best: "clock",
    rounds: 15,
  };

  constructor() {
    super("Clock");
  }

  private drawClock(h: number, m: number): Phaser.GameObjects.GameObject[] {
    const objs: Phaser.GameObjects.GameObject[] = [];
    const cx = 360;
    const cy = 215;
    const r = 80;
    const g = this.add.graphics();
    objs.push(g);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, r + 4);
    g.lineStyle(5, 0x0f172a, 1);
    g.strokeCircle(cx, cy, r + 4);
    for (let i = 0; i < 12; i++) {
      const a = Phaser.Math.DegToRad(i * 30 - 90);
      g.lineStyle(2, 0x475569, 1);
      g.lineBetween(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6), cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      const n = i === 0 ? 12 : i;
      objs.push(
        this.add
          .text(cx + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19), String(n), { fontFamily: FONT, fontSize: "16px", color: "#0f172a", fontStyle: "700" })
          .setOrigin(0.5)
      );
    }
    const hourA = Phaser.Math.DegToRad(((h % 12) + m / 60) * 30 - 90);
    const minA = Phaser.Math.DegToRad(m * 6 - 90);
    g.lineStyle(6, 0x0f172a, 1);
    g.lineBetween(cx, cy, cx + Math.cos(hourA) * 41, cy + Math.sin(hourA) * 41);
    g.lineStyle(4, 0x2563eb, 1);
    g.lineBetween(cx, cy, cx + Math.cos(minA) * 60, cy + Math.sin(minA) * 60);
    g.fillStyle(0xdc2626, 1);
    g.fillCircle(cx, cy, 4);
    return objs;
  }

  protected makeRound(tier: 0 | 1, round: number): Round {
    const q = clockRound(tier, round, Math.random);
    return {
      ...q,
      visual: () => [
        ...this.drawClock(Math.floor(q.start / 60), q.start % 60),
        this.add.text(610, 215, q.model, { fontFamily: FONT, fontSize: "24px", color: "#e0f2fe", align: "center", lineSpacing: 8 }).setOrigin(0.5),
      ],
      cols: 4, w: 190, fontSize: 34, boardY: 350,
    };
  }
}
