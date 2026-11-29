import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeWeighing, type Weighing } from "../games/workshop/rules";

const BRASS = 0xcb8733;
const INK = "#342a22";

export class BalanceScene extends WorkshopScene {
  private puzzle!: Weighing;
  private selected = new Set<number>();

  constructor() {
    super("Balance", "Balance Bureau", "Move brass weights onto the empty pan until both sides balance.\nLater, clues reveal how much each sealed parcel weighs.",
      [0x593f34, 0x302a31, BRASS], "Parcel inspector!");
  }

  protected startMission(): void {
    this.puzzle = makeWeighing(this.tier, this.round, Math.random);
    this.selected = new Set();
    this.drawScale();
    this.feedback.setText("Tap weights or press their rack numbers to move them on and off.");
  }

  protected keyPress(key: string): void {
    if (/^[1-5]$/.test(key)) this.move(Number(key) - 1);
  }

  private move(index: number): void {
    if (!this.playing || index >= this.puzzle.weights.length) return;
    if (this.selected.has(index)) this.selected.delete(index);
    else this.selected.add(index);
    const total = this.drawScale();
    const difference = total - this.puzzle.target;
    if (difference === 0) {
      const sum = [...this.selected].map(i => this.puzzle.weights[i]).join(" + ");
      this.finishMission(`Balanced!  ${sum} = ${total} units.`);
    } else {
      this.feedback.setText(difference < 0 ? "The parcel side is lower. Add weight to the brass pan." : "The brass side is lower. Try a lighter combination.");
    }
  }

  private drawScale(): number {
    this.board.removeAll(true);
    const { weights, target, parcels, clue } = this.puzzle;
    const total = [...this.selected].reduce((sum, i) => sum + weights[i], 0);
    const slope = Math.max(-24, Math.min(24, (target - total) * 6));
    const leftY = 273 + slope, rightY = 273 - slope;
    const g = this.art();
    g.fillStyle(0xf5e8c8).fillRoundedRect(28, 82, 904, 283, 28);
    g.fillStyle(0xfbf2df).fillRoundedRect(45, 96, 870, 56, 18);
    this.label(480, 124, clue, 24, INK);
    g.fillStyle(0xcbb48d).fillEllipse(480, 339, 234, 16);
    g.fillStyle(0x685c4a).fillRoundedRect(393, 328, 174, 13, 6);
    g.fillStyle(0x35776c).fillTriangle(433, 329, 527, 329, 480, 256);
    g.lineStyle(11, 0x224e48).lineBetween(246, leftY + 10, 714, rightY + 10);
    g.fillStyle(0xd9a751).fillCircle(480, 283, 11);
    g.fillStyle(0x44372d).fillCircle(480, 283, 4);
    for (const [x, y] of [[246, leftY], [714, rightY]]) {
      g.fillStyle(0xb58242).fillRoundedRect(x - 190, y - 3, 380, 10, 5);
      g.fillStyle(0x426b60).fillTriangle(x - 59, y + 7, x + 59, y + 7, x, y + 25);
    }
    parcels.forEach((parcel, i) => {
      const x = 246 + (i - (parcels.length - 1) / 2) * 77;
      g.fillStyle(0xab744e).fillRoundedRect(x - 34, leftY - 66, 68, 63, 5);
      g.fillStyle(0xd0996a).fillRoundedRect(x - 34, leftY - 66, 68, 14, 3);
      g.fillStyle(0xe6c495).fillRect(x - 7, leftY - 66, 14, 63);
      g.fillStyle(0xffefd0).fillRoundedRect(x - 21, leftY - 47, 42, 35, 5);
      this.label(x, leftY - 30, parcel, 27, INK);
    });
    g.fillStyle(0x705b4f).fillRoundedRect(53, 381, 854, 87, 20);
    this.label(133, 410, "WEIGHT", 17, "#f2dcbc");
    this.label(133, 433, "RACK", 17, "#f2dcbc");
    let inPan = 0;
    weights.forEach((weight, i) => {
      const rackX = 252 + i * 140;
      g.fillStyle(0x4e423b).fillRoundedRect(rackX - 48, 389, 96, 70, 12);
      this.label(rackX - 39, 401, String(i + 1), 13, "#ffffff");
      const aboard = this.selected.has(i);
      const x = aboard ? 714 + (inPan++ - (this.selected.size - 1) / 2) * 73 : rackX;
      const y = aboard ? rightY - 37 : 423;
      g.fillStyle(0x7f5425).fillRoundedRect(x - 31, y - 16, 62, 49, 8);
      g.fillStyle(BRASS).fillRoundedRect(x - 30, y - 18, 60, 47, 8);
      g.lineStyle(6, 0x9f692e).strokeCircle(x, y - 19, 10);
      g.fillStyle(0xf6ce7b).fillRoundedRect(x - 23, y - 10, 46, 31, 5);
      this.label(x, y + 5, String(weight), 24, INK);
      const hit = this.add.zone(x, y, aboard ? 73 : 100, 76).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => this.move(i));
      this.board.add(hit);
    });
    this.label(246, 344, "PARCEL PAN", 15, INK);
    this.label(714, 344, `BRASS PAN  ·  ${total} units`, 17, INK);
    return total;
  }
}
