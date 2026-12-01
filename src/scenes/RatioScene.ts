import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { checkBrew, INKS, makePotion, MAX_DROPS, type Potion } from "../games/labs/ratio";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#241536";
const PARCHMENT = 0xf7ecd2;
const POT = 0x2a2438;

export class RatioScene extends WorkshopScene {
  private potion!: Potion;
  private counts: number[] = [];
  private cursor = 0;

  constructor() {
    super("Ratio", "Potion Ratios", "Squeeze the droppers to follow each recipe, then press Brew.\nChallenge adds three colours, fractions, percentages and recipes to simplify.",
      [0x5b2a86, 0x1b1030, 0x7ee8a2], "Potion master!");
  }

  protected startMission(): void {
    this.potion = makePotion(this.tier, this.round, Math.random);
    this.counts = this.potion.inks.map(() => 0);
    this.cursor = 0;
    this.draw();
    this.feedback.setText("Tap + and − to add or remove drops. Keys: arrows, then Enter to brew.");
  }

  protected keyPress(key: string): void {
    const last = this.counts.length - 1;
    if (key === "ArrowLeft") this.cursor = Math.max(0, this.cursor - 1);
    else if (key === "ArrowRight") this.cursor = Math.min(last, this.cursor + 1);
    else if (key === "ArrowUp" || key === "+" || key === "=") return this.drip(this.cursor, 1);
    else if (key === "ArrowDown" || key === "-") return this.drip(this.cursor, -1);
    else if (/^[1-3]$/.test(key) && Number(key) - 1 <= last) return this.drip(Number(key) - 1, 1);
    else if (key === "Enter" || key === " ") return this.brew();
    else return;
    this.draw();
  }

  private drip(ink: number, by: number): void {
    if (!this.playing) return;
    this.cursor = ink;
    const next = this.counts[ink] + by;
    if (next < 0 || next > MAX_DROPS) return;
    this.counts[ink] = next;
    gameAudio.playNote(by > 0 ? 500 + ink * 80 : 300);
    this.draw();
  }

  private brew(): void {
    if (!this.playing) return;
    const result = checkBrew(this.potion, this.counts);
    if (!result.ok) {
      gameAudio.playNote(150);
      this.feedback.setText(result.msg);
      return;
    }
    gameAudio.coin();
    this.draw(true);
    this.finishMission(`Perfect potion! ${result.msg}`);
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", onTap);
    this.board.add(hit);
  }

  private draw(done = false): void {
    this.board.removeAll(true);
    const g = this.art();
    const { clue, inks } = this.potion;
    const total = this.counts.reduce((s, c) => s + c, 0);

    // Recipe scroll.
    g.fillStyle(PARCHMENT).fillRoundedRect(40, 84, 880, 72, 18);
    g.fillStyle(0xd9c79a).fillRoundedRect(40, 84, 16, 72, 8).fillRoundedRect(904, 84, 16, 72, 8);
    this.label(480, 120, clue, clue.length > 62 ? 21 : 24, INK).setWordWrapWidth(830);

    // The mix as one coloured bar.
    this.label(215, 184, total ? `Your mix: ${this.counts.join(" : ")}   (${total} drop${total === 1 ? "" : "s"})` : "Your mix: empty", 18);
    g.fillStyle(0x0d0718, 0.7).fillRoundedRect(46, 202, 338, 40, 10);
    let x = 50;
    this.counts.forEach((count, i) => {
      if (!count) return;
      const w = 330 * count / total;
      g.fillStyle(INKS[inks[i]].hex).fillRect(x, 206, w, 32);
      if (w >= 26) this.label(x + w / 2, 222, String(count), 19, INK);
      x += w;
    });
    g.lineStyle(3, 0xffffff).strokeRoundedRect(46, 202, 338, 40, 10);

    this.cauldron(g, 240, 362, total, done);
    this.cat(g, 82, 420);

    // One dropper column per ink: +, the count, −.
    const n = inks.length;
    inks.forEach((ink, i) => {
      const cx = (n === 3 ? 470 : 510) + i * (n === 3 ? 112 : 140);
      const { name, hex } = INKS[ink];
      if (i === this.cursor && !done) {
        g.lineStyle(3, 0xffffff, 0.8).strokeRoundedRect(cx - 53, 168, 106, 300, 18);
      }
      g.fillStyle(0x140b22, 0.5).fillRoundedRect(cx - 50, 171, 100, 294, 16);
      for (const [y, sign] of [[207, "+"], [397, "−"]] as [number, string][]) {
        g.fillStyle(0x0d0718).fillRoundedRect(cx - 44, y - 27, 88, 62, 14);
        g.fillStyle(sign === "+" ? 0x2f9e6b : 0x8b5fbf).fillRoundedRect(cx - 44, y - 31, 88, 62, 14);
        this.label(cx, y - 2, sign, 40);
        this.zone(cx, y, 100, 70, () => this.drip(i, sign === "+" ? 1 : -1));
      }
      // Dropper bulb and glass.
      g.fillStyle(0x3a2a52).fillRoundedRect(cx - 9, 244, 18, 14, 4);
      g.fillStyle(hex).fillCircle(cx, 296, 37);
      g.fillStyle(0xffffff, 0.35).fillCircle(cx - 14, 282, 9);
      g.lineStyle(4, 0xffffff).strokeCircle(cx, 296, 37);
      this.label(cx, 296, String(this.counts[i]), 34, INK);
      this.label(cx, 350, name, 19);
    });

    // Brew button.
    g.fillStyle(0x0b3d2a).fillRoundedRect(n === 3 ? 794 : 776, 268, 124, 88, 18);
    g.fillStyle(done ? 0x2f9e6b : 0x12805c).fillRoundedRect(n === 3 ? 794 : 776, 262, 124, 88, 18);
    this.label(n === 3 ? 856 : 838, 305, done ? "Done!" : "Brew", 29);
    this.zone(n === 3 ? 856 : 838, 306, 134, 100, () => this.brew());
  }

  private cauldron(g: Phaser.GameObjects.Graphics, x: number, y: number, total: number, done: boolean): void {
    const channel = (shift: number) => Math.round(this.counts.reduce((s, c, i) => s + c * ((INKS[this.potion.inks[i]].hex >> shift) & 255), 0) / total);
    const liquid = total ? (channel(16) << 16) | (channel(8) << 8) | channel(0) : 0x3a344a;
    g.fillStyle(POT).fillEllipse(x, y + 10, 250, 150);
    g.fillStyle(0x3b3350).fillEllipse(x, y - 52, 236, 46);
    g.fillStyle(liquid).fillEllipse(x, y - 52, 208, 32);
    g.lineStyle(7, 0x4a4163).strokeEllipse(x, y - 52, 236, 46);
    g.fillStyle(0xff8a3c).fillTriangle(x - 62, y + 96, x - 26, y + 96, x - 44, y + 62).fillTriangle(x + 22, y + 96, x + 58, y + 96, x + 40, y + 60);
    g.fillStyle(0xffd166).fillTriangle(x - 22, y + 96, x + 18, y + 96, x - 2, y + 56);
    if (total) {
      g.fillStyle(0xffffff, 0.45);
      for (let b = 0; b < Math.min(total, 7); b++) g.fillCircle(x - 78 + b * 26, y - 54 + (b % 2) * 7, 5 + (b % 3));
    }
    if (done) {
      g.fillStyle(0xffffff, 0.8);
      for (const [dx, dy, r] of [[-50, -84, 8], [-10, -100, 10], [36, -86, 7], [60, -104, 5]]) g.fillCircle(x + dx, y + dy, r);
    }
  }

  /** The wizard's cat watching the brew. */
  private cat(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(0x0f0a1a).fillEllipse(x, y + 16, 46, 56).fillCircle(x, y - 22, 20);
    g.fillTriangle(x - 18, y - 30, x - 14, y - 50, x - 3, y - 36).fillTriangle(x + 18, y - 30, x + 14, y - 50, x + 3, y - 36);
    g.lineStyle(6, 0x0f0a1a).beginPath().arc(x + 24, y + 22, 18, -0.4 * Math.PI, 0.5 * Math.PI).strokePath();
    g.fillStyle(0x7ee8a2).fillEllipse(x - 8, y - 24, 8, 10).fillEllipse(x + 8, y - 24, 8, 10);
    g.fillStyle(0x0f0a1a).fillRect(x - 9, y - 28, 2, 9).fillRect(x + 7, y - 28, 2, 9);
  }
}
