import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { explain, makeLine, stepText, tickText, type LineTask } from "../games/labs/numberLine";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const X0 = 90, X1 = 870, Y = 322, PAD_Y = Y - 36;
const INK = "#17333a";

export class NumberLineScene extends WorkshopScene {
  private task!: LineTask;
  private at = 0;
  private misses = 0;
  /** Wrong pads keep their number, so every miss teaches a little more of the scale. */
  private tried = new Set<number>();
  /** Tap zone and buttons live for the whole mission, so quick taps are never dropped by a redraw. */
  private keep: (Phaser.GameObjects.Zone | Phaser.GameObjects.Container)[] = [];

  constructor() {
    super("NumberLine", "Number Line Leap", "Hop the frog to the lily pad where the number belongs.\nOnly some pads are labelled: work out what each tick is worth.",
      [0x1d7a72, 0x0c3948, 0xf6c453], "Lily pad legend!");
  }

  protected startMission(): void {
    this.task = makeLine(this.tier, this.round, Math.random);
    this.at = this.task.labelled[0];
    this.misses = 0;
    this.tried = new Set();
    const gap = (X1 - X0) / this.task.count;
    const zone = this.add.zone(480, Y - 10, 900, 170).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => this.moveTo(Math.round((p.worldX - X0) / gap)));
    this.keep = [zone, makeButton(this, 480, 432, 240, 58, "Leap!", 0xd9741c, () => this.leap(), 26).container];
    this.board.add(this.keep);
    this.draw();
    this.feedback.setText("Tap a lily pad to move the frog, then press Leap.  Keys: ← → and Enter.");
  }

  protected keyPress(key: string): void {
    if (key === "ArrowLeft") this.moveTo(this.at - 1);
    else if (key === "ArrowRight") this.moveTo(this.at + 1);
    else if (key === "Enter" || key === " ") this.leap();
  }

  private moveTo(index: number): void {
    if (!this.playing) return;
    this.at = Phaser.Math.Clamp(index, 0, this.task.count);
    gameAudio.unlock();
    this.draw();
  }

  private leap(): void {
    if (!this.playing) return;
    const t = this.task;
    if (this.at === t.target) {
      gameAudio.coin();
      this.finishMission(`Splash! ${explain(t)}`);
      this.draw();
      return;
    }
    gameAudio.jump();
    this.misses++;
    this.tried.add(this.at);
    const known = t.labelled.includes(this.at);
    this.feedback.setText(`That pad is ${tickText(t, this.at)}. ${this.at < t.target ? "Too small: hop to the right." : "Too big: hop back to the left."}`
      + (this.misses >= 2 || known ? `  Hint: each tick is worth ${stepText(t)}.` : ""));
    this.draw();
  }

  private draw(): void {
    this.board.each((o: Phaser.GameObjects.GameObject) => { if (!(this.keep as Phaser.GameObjects.GameObject[]).includes(o)) o.destroy(); });
    const t = this.task, gap = (X1 - X0) / t.count, g = this.art();
    const x = (i: number) => X0 + i * gap;
    g.fillStyle(0x0a4658, 0.92).fillRoundedRect(28, 84, 904, 386, 26);
    g.lineStyle(3, 0x2c8c9c, 0.55);
    for (const [rx, ry, rw] of [[150, 212, 70], [770, 228, 90], [470, 236, 60], [250, 416, 80], [720, 432, 70]]) g.strokeEllipse(rx, ry, rw, rw / 4);
    g.fillStyle(0xfdf6d8).fillRoundedRect(255, 98, 450, 72, 22);
    this.label(480, 134, `Leap to   ${tickText(t, t.target)}`, 36, INK);

    g.lineStyle(6, 0xe9f7ef).lineBetween(X0 - 30, Y, X1 + 30, Y);
    g.fillStyle(0xe9f7ef).fillTriangle(X0 - 44, Y, X0 - 28, Y - 10, X0 - 28, Y + 10).fillTriangle(X1 + 44, Y, X1 + 28, Y - 10, X1 + 28, Y + 10);
    const padW = Math.min(46, gap - 6);
    for (let i = 0; i <= t.count; i++) {
      const printed = t.labelled.includes(i), solved = !this.playing && i === t.target;
      g.lineStyle(printed ? 6 : 4, 0xe9f7ef).lineBetween(x(i), Y - (printed ? 17 : 11), x(i), Y + (printed ? 17 : 11));
      g.fillStyle(0x0d2f2a, 0.35).fillEllipse(x(i), PAD_Y + 5, padW, 20);
      g.fillStyle(solved ? 0xf6c453 : i === this.at ? 0x9be36b : 0x3fae6a).fillEllipse(x(i), PAD_Y, padW, 20);
      g.fillStyle(0x0a4658).fillTriangle(x(i), PAD_Y, x(i) + padW / 2, PAD_Y - 7, x(i) + padW / 2, PAD_Y + 2);
      if (printed) this.label(x(i), Y + 40, tickText(t, i), 23);
      else if (!this.playing || this.tried.has(i)) this.label(x(i), Y + 38, tickText(t, i), 15, solved ? "#ffe08a" : this.tried.has(i) ? "#ffc9a3" : "#bdebe0");
    }
    this.frog(g, x(this.at), PAD_Y);

    this.keep.forEach(o => this.board.bringToTop(o.setVisible(this.playing)));
  }

  private frog(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    const green = 0x2a8f3f;
    g.fillStyle(green).fillEllipse(x - 16, y - 3, 13, 8).fillEllipse(x + 16, y - 3, 13, 8);
    g.fillStyle(green).fillEllipse(x, y - 14, 36, 28);
    g.fillStyle(0xc9f2a8).fillEllipse(x, y - 9, 20, 13);
    g.fillStyle(green).fillCircle(x - 10, y - 28, 8).fillCircle(x + 10, y - 28, 8);
    g.fillStyle(0xffffff).fillCircle(x - 10, y - 29, 5).fillCircle(x + 10, y - 29, 5);
    g.fillStyle(0x10231a).fillCircle(x - 10, y - 29, 2.4).fillCircle(x + 10, y - 29, 2.4);
    g.lineStyle(2, 0x10231a).beginPath().arc(x, y - 17, 8, 0.3, Math.PI - 0.3).strokePath();
  }
}
