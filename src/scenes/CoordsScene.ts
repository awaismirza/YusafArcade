import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { hint, makeGarden, num, pt, type GardenTask, type Pt } from "../games/labs/coords";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const GX = 84, GY = 90, SIZE = 360;
const PETALS = [0xff6b8b, 0xffd166, 0xb388ff, 0xff9f43, 0x7fd8ff];
const INK = "#20351f";

export class CoordsScene extends WorkshopScene {
  private task!: GardenTask;
  private planted: Pt[] = [];
  private wrong: Pt | null = null;
  private cursor: Pt = [0, 0];
  private keys = false;
  /** Tap zone and buttons live for the whole mission, so quick taps are never dropped by a redraw. */
  private keep: (Phaser.GameObjects.Zone | Phaser.GameObjects.Container)[] = [];

  constructor() {
    super("Coords", "Graph Garden", "Plant each seed where its coordinates say.\n(x, y): x is how far across, y is how far up.",
      [0x4a8f43, 0x1c3a2a, 0xffd166], "Green fingers!");
  }

  protected startMission(): void {
    this.task = makeGarden(this.tier, this.round, Math.random);
    this.planted = [];
    this.wrong = null;
    this.cursor = [Math.max(0, this.task.min), Math.max(0, this.task.min)];
    const { min, max } = this.task, gap = SIZE / (max - min);
    const zone = this.add.zone(GX + SIZE / 2, GY + SIZE / 2, SIZE + gap, SIZE + gap).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const snap = (v: number) => Phaser.Math.Clamp(Math.round(v / gap) + min, min, max);
      this.plant([snap(p.worldX - GX), snap(GY + SIZE - p.worldY)]);
    });
    this.keep = [zone];
    this.board.add(this.keep);
    this.draw();
    this.feedback.setText("Tap where two grid lines cross to plant the seed.  Keys: arrows and Enter.");
  }

  protected keyPress(key: string): void {
    const step: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const { min, max } = this.task;
    this.keys = true;
    if (step[key]) {
      this.cursor = [Phaser.Math.Clamp(this.cursor[0] + step[key][0], min, max), Phaser.Math.Clamp(this.cursor[1] + step[key][1], min, max)];
      this.draw();
    } else if (key === "Enter" || key === " ") this.plant(this.cursor);
  }

  private plant(p: Pt): void {
    if (!this.playing) return;
    gameAudio.unlock();
    this.cursor = p;
    this.wrong = null;
    const clue = this.task.clues[this.planted.length], [x, y] = p;
    if (this.planted.some(q => q[0] === x && q[1] === y)) this.feedback.setText("A flower already grows there. Find the spot for the lit-up clue.");
    else if (clue.answer[0] !== x || clue.answer[1] !== y) {
      this.wrong = p;
      gameAudio.jump();
      this.feedback.setText(hint(p, clue));
    } else {
      this.planted.push(p);
      gameAudio.coin();
      const words = `${Math.abs(x)} ${x < 0 ? "left" : "across"} and ${Math.abs(y)} ${y < 0 ? "down" : "up"}`;
      if (this.planted.length === this.task.clues.length) this.finishMission(`The garden is in bloom! The last seed went in at ${pt(p)}: ${words}. The x number first, then the y number.`);
      else this.feedback.setText(`It grew! ${pt(p)} is ${words} from (0, 0). Now the next clue.`);
    }
    this.draw();
  }

  private draw(): void {
    this.board.each((o: Phaser.GameObjects.GameObject) => { if (!(this.keep as Phaser.GameObjects.GameObject[]).includes(o)) o.destroy(); });
    const { min, max, clues } = this.task, gap = SIZE / (max - min), g = this.art();
    const sx = (x: number) => GX + (x - min) * gap, sy = (y: number) => GY + SIZE - (y - min) * gap;
    const current = this.playing ? clues[this.planted.length] : undefined;
    g.fillStyle(0x16301f, 0.8).fillRoundedRect(28, 78, 904, 402, 26);
    g.fillStyle(0x6b4a2f).fillRoundedRect(GX - 42, GY - 8, SIZE + 62, SIZE + 36, 16);
    g.fillStyle(0x7d5837).fillRoundedRect(GX - 14, GY - 4, SIZE + 28, SIZE + 8, 10);
    for (let v = min; v <= max; v++) {
      const axis = v === 0;
      g.lineStyle(axis ? 4 : 1.5, axis ? 0xfff3c9 : 0xd9c19a, axis ? 1 : 0.7);
      g.lineBetween(sx(v), sy(min), sx(v), sy(max)).lineBetween(sx(min), sy(v), sx(max), sy(v));
      // Number the axes: along the bottom and left edge, or along the axes themselves when there are negatives.
      if (min < 0 && v === 0) continue;
      this.label(sx(v), min < 0 ? sy(0) + 13 : sy(min) + 16, num(v), 15, "#fff3c9");
      this.label(min < 0 ? sx(0) - 14 : sx(min) - 22, sy(v), num(v), 15, "#fff3c9");
    }
    this.label(sx(max) + 12, sy(Math.max(min, 0)) - 14, "x", 18, "#ffd166");
    this.label(sx(Math.max(min, 0)) + 14, sy(max) - 2, "y", 18, "#ffd166");

    if (current) {
      if (current.joined) {
        g.lineStyle(4, 0x7fd8ff, 0.9);
        current.marks.slice(1).forEach((m, i) => g.lineBetween(sx(current.marks[i][0]), sy(current.marks[i][1]), sx(m[0]), sy(m[1])));
      }
      for (const [x, y] of current.marks) {
        g.fillStyle(0xffffff).fillCircle(sx(x), sy(y), 11);
        g.fillStyle(0x2b8fd6).fillCircle(sx(x), sy(y), 8);
      }
    }
    this.planted.forEach(([x, y], i) => this.flower(g, sx(x), sy(y), PETALS[i % PETALS.length]));
    if (this.wrong) {
      const x = sx(this.wrong[0]), y = sy(this.wrong[1]);
      g.lineStyle(5, 0x2b1a10).lineBetween(x - 9, y - 9, x + 9, y + 9).lineBetween(x + 9, y - 9, x - 9, y + 9);
    }
    if (this.keys && this.playing) g.lineStyle(4, 0xffffff).strokeCircle(sx(this.cursor[0]), sy(this.cursor[1]), 15);

    // Clue cards.
    const rowH = Math.min(74, 330 / clues.length);
    clues.forEach((clue, i) => {
      const y = 94 + i * rowH, done = i < this.planted.length, live = clue === current;
      g.fillStyle(live ? 0xfff6da : done ? 0x3f7d3a : 0x29472f).fillRoundedRect(478, y, 440, rowH - 8, 14);
      if (done) this.flower(g, 508, y + (rowH - 8) / 2, PETALS[i % PETALS.length]);
      else {
        g.fillStyle(live ? 0xd9741c : 0x4a6b4f).fillCircle(508, y + (rowH - 8) / 2, 16);
        this.label(508, y + (rowH - 8) / 2, String(i + 1), 18);
      }
      const text = done && clue.kind !== "plain" ? `${clue.text}  →  ${pt(clue.answer)}` : clue.text;
      this.label(538, y + (rowH - 8) / 2, text, 19, live ? INK : done ? "#eaffd9" : "#a9c4a6").setOrigin(0, 0.5).setAlign("left").setWordWrapWidth(368);
    });
    this.bee(g, 880, 446);

    this.keep.forEach(o => this.board.bringToTop(o.setVisible(this.playing)));
  }

  private flower(g: Phaser.GameObjects.Graphics, x: number, y: number, colour: number): void {
    g.fillStyle(colour);
    for (let k = 0; k < 5; k++) g.fillCircle(x + 9 * Math.cos(k * 1.257 - 1.57), y + 9 * Math.sin(k * 1.257 - 1.57), 6.5);
    g.fillStyle(0xfff3c9).fillCircle(x, y, 5);
  }

  private bee(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(0xffffff, 0.8).fillEllipse(x - 5, y - 15, 16, 22).fillEllipse(x + 9, y - 15, 16, 22);
    g.fillStyle(0xffc21a).fillEllipse(x, y, 40, 27);
    g.fillStyle(0x2b1d14).fillRect(x - 6, y - 12, 5, 24).fillRect(x + 5, y - 11, 5, 22);
    g.fillStyle(0x2b1d14).fillCircle(x - 13, y - 3, 2.4);
  }
}
