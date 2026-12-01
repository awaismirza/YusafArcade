import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { BAG_MAX, makeChance, MARBLES, type ChanceMission } from "../games/labs/chance";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#10243a";
const SKY = 0xe8f6ff;
const SACK = 0xc99a5b;

export class ChanceScene extends WorkshopScene {
  private mission!: ChanceMission;
  private bag: number[] = [];
  private draws: number[] = [];
  private cursor = 0;
  private busy = false;

  constructor() {
    super("Chance", "Chance Spinner", "Fill the bag with marbles so the chance in the clue comes true, then press Test.\nChallenge adds fractions, exact totals and spinners to compare.",
      [0x0f6e8c, 0x0a2540, 0xffd166], "Probability pro!");
  }

  protected startMission(): void {
    this.mission = makeChance(this.tier, this.round, Math.random);
    this.bag = Array<number>(this.mission.colours).fill(0);
    this.draws = [];
    this.cursor = 0;
    this.busy = false;
    this.draw();
    this.feedback.setText(`Tap + and − to fill the bag (up to ${BAG_MAX} marbles). Keys: arrows, then Enter to test.`);
  }

  protected keyPress(key: string): void {
    const last = this.bag.length - 1;
    if (this.busy) return;
    if (key === "ArrowLeft") this.cursor = Math.max(0, this.cursor - 1);
    else if (key === "ArrowRight") this.cursor = Math.min(last, this.cursor + 1);
    else if (key === "ArrowUp" || key === "+" || key === "=") return this.change(this.cursor, 1);
    else if (key === "ArrowDown" || key === "-") return this.change(this.cursor, -1);
    else if (/^[1-3]$/.test(key) && Number(key) - 1 <= last) return this.change(Number(key) - 1, 1);
    else if (key === "Enter" || key === " ") return this.test();
    else return;
    this.draw();
  }

  private get total(): number {
    return this.bag.reduce((s, c) => s + c, 0);
  }

  private change(colour: number, by: number): void {
    if (!this.playing || this.busy) return;
    this.cursor = colour;
    if (by > 0 && this.total >= BAG_MAX) {
      this.feedback.setText(`The bag is full: ${BAG_MAX} marbles is the most it holds.`);
      return;
    }
    if (this.bag[colour] + by < 0) return;
    this.bag[colour] += by;
    this.draws = [];
    gameAudio.playNote(by > 0 ? 520 + colour * 70 : 300);
    this.draw();
  }

  /** Pulls five marbles out (putting each one back), then checks the bag exactly. */
  private test(): void {
    if (!this.playing || this.busy) return;
    const total = this.total;
    if (!total) {
      this.feedback.setText(this.mission.check(this.bag).msg);
      return;
    }
    this.busy = true;
    this.draws = [];
    this.feedback.setText("Shaking the bag and drawing five marbles, one at a time...");
    this.time.addEvent({
      delay: 260, repeat: 4,
      callback: () => {
        let pick = Math.floor(Math.random() * total), colour = 0;
        while (pick >= this.bag[colour]) pick -= this.bag[colour++];
        this.draws.push(colour);
        gameAudio.playNote(440 + colour * 90);
        if (this.draws.length < 5) return this.draw();
        this.busy = false;
        const result = this.mission.check(this.bag);
        this.draw(result.ok);
        if (result.ok) {
          gameAudio.coin();
          this.finishMission(result.msg);
        } else {
          this.feedback.setText(`${result.msg} Draws are only luck: count the marbles to be sure.`);
        }
      },
    });
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", onTap);
    this.board.add(hit);
  }

  private marble(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, colour: number): void {
    g.fillStyle(0x06192b, 0.35).fillCircle(x + 1, y + 3, r);
    g.fillStyle(MARBLES[colour].hex).fillCircle(x, y, r);
    g.fillStyle(0xffffff, 0.55).fillCircle(x - r * 0.35, y - r * 0.35, r * 0.28);
  }

  private draw(done = false): void {
    this.board.removeAll(true);
    const g = this.art();
    const { clue, spinners } = this.mission;
    const total = this.total;
    const n = this.bag.length;

    // Clue card.
    g.fillStyle(SKY).fillRoundedRect(40, 84, 880, 76, 18);
    g.lineStyle(4, 0xffd166).strokeRoundedRect(40, 84, 880, 76, 18);
    this.label(480, 122, clue, clue.length > 130 ? 18 : clue.length > 64 ? 20 : 24, INK).setWordWrapWidth(850).setLineSpacing(-2);

    // The bag, with every marble on show.
    this.label(170, 186, `${total} marble${total === 1 ? "" : "s"} in the bag`, 18);
    g.fillStyle(0x7a5a2e).fillRoundedRect(128, 204, 84, 20, 8);
    g.fillStyle(SACK).fillRoundedRect(58, 216, 224, 246, { tl: 60, tr: 60, bl: 34, br: 34 });
    g.fillStyle(0xdcb47a).fillRoundedRect(70, 232, 200, 218, { tl: 50, tr: 50, bl: 26, br: 26 });
    g.lineStyle(5, 0x7a5a2e).lineBetween(120, 214, 220, 214);
    let slot = 0;
    this.bag.forEach((count, colour) => {
      for (let k = 0; k < count; k++, slot++) this.marble(g, 98 + (slot % 4) * 48, 420 - Math.floor(slot / 4) * 50, 20, colour);
    });
    if (!total) this.label(170, 350, "empty", 20, "#7a5a2e");

    // One column per colour: +, how many, −.
    this.bag.forEach((count, i) => {
      const cx = (n === 3 ? 372 : 410) + i * (n === 3 ? 112 : 140);
      if (i === this.cursor && !done) g.lineStyle(3, 0xffffff, 0.8).strokeRoundedRect(cx - 53, 168, 106, 300, 18);
      g.fillStyle(0x061a2e, 0.5).fillRoundedRect(cx - 50, 171, 100, 294, 16);
      for (const [y, sign] of [[207, "+"], [397, "−"]] as [number, string][]) {
        g.fillStyle(0x041220).fillRoundedRect(cx - 44, y - 27, 88, 62, 14);
        g.fillStyle(sign === "+" ? 0x2f9e6b : 0x4a7fb5).fillRoundedRect(cx - 44, y - 31, 88, 62, 14);
        this.label(cx, y - 2, sign, 40);
        this.zone(cx, y, 100, 70, () => this.change(i, sign === "+" ? 1 : -1));
      }
      this.marble(g, cx, 294, 36, i);
      this.label(cx, 294, String(count), 34, "#ffffff").setStroke(INK, 5);
      this.label(cx, 350, MARBLES[i].name, 19);
    });

    // Right panel: spinners to compare, or the chance line.
    const px = 808;
    g.fillStyle(0x061a2e, 0.5).fillRoundedRect(px - 110, 171, 220, 294, 16);
    if (spinners) {
      spinners.forEach((spinner, i) => {
        const sx = px - 54 + i * 108, sy = 232, turn = Math.PI * 2 * spinner.red / spinner.of;
        g.fillStyle(0xf1f5f9).fillCircle(sx, sy, 42);
        g.fillStyle(MARBLES[0].hex).slice(sx, sy, 42, -Math.PI / 2, -Math.PI / 2 + turn).fillPath();
        g.lineStyle(2, 0x10243a, 0.6);
        for (let k = 0; k < spinner.of; k++) {
          const a = -Math.PI / 2 + Math.PI * 2 * k / spinner.of;
          g.lineBetween(sx, sy, sx + Math.cos(a) * 42, sy + Math.sin(a) * 42);
        }
        g.lineStyle(3, 0xffffff).strokeCircle(sx, sy, 42);
        g.fillStyle(0x10243a).fillCircle(sx, sy, 5);
        this.label(sx, 290, `${spinner.label}: ${spinner.red} of ${spinner.of}`, 17);
      });
    } else {
      // Chance line: where each colour sits between impossible and certain.
      this.label(px, 190, "chance line", 16, "#bfe3f5");
      g.lineStyle(6, 0xffffff).lineBetween(px - 84, 240, px + 84, 240);
      for (const t of [0, 0.5, 1]) g.fillStyle(0xffffff).fillRect(px - 86 + t * 168, 228, 4, 24);
      this.label(px - 70, 272, "impossible", 15, "#bfe3f5");
      this.label(px + 2, 288, "even", 15, "#bfe3f5");
      this.label(px + 78, 272, "certain", 15, "#bfe3f5");
      if (total) this.bag.forEach((count, i) => this.marble(g, px - 84 + 168 * count / total, 240 - 14 + i * 14, 9, i));
    }

    // Test draws and the Test button.
    this.label(px, 318, this.draws.length ? "test draws" : "", 16, "#bfe3f5");
    this.draws.forEach((colour, i) => this.marble(g, px - 76 + i * 38, 350, 15, colour));
    g.fillStyle(0x7a4a00).fillRoundedRect(px - 92, 392, 184, 66, 16);
    g.fillStyle(done ? 0x2f9e6b : 0xf59f00).fillRoundedRect(px - 92, 386, 184, 66, 16);
    this.label(px, 418, done ? "Proved!" : this.busy ? "Drawing..." : "Test", 27, done ? "#ffffff" : INK);
    this.zone(px, 420, 196, 78, () => this.test());
  }
}
