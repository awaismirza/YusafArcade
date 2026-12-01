import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { checkVault, dialValue, fmt, makeVault, placeName, type Vault } from "../games/labs/placeValue";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const GOLD = 0xf4c95d;
const STEEL = 0x8fa3b8;
const INK = "#14263b";

export class PlaceValueScene extends WorkshopScene {
  private vault!: Vault;
  private digits: number[] = [];
  private cursor = 0;

  constructor() {
    super("PlaceValue", "Place Value Vault", "Spin the dials to the number in the clue, then press Unlock.\nChallenge adds regrouping, rounding and decimals.",
      [0x1f4068, 0x0c1a2e, GOLD], "Vault cracker!");
  }

  protected startMission(): void {
    this.vault = makeVault(this.tier, this.round, Math.random);
    this.digits = this.vault.answer.map(() => 0);
    this.cursor = 0;
    this.draw();
    this.feedback.setText("Tap the top of a dial to spin up, the bottom to spin down. Keys: arrows, digits, Enter.");
  }

  protected keyPress(key: string): void {
    const last = this.digits.length - 1;
    if (key === "ArrowLeft") this.cursor = Math.max(0, this.cursor - 1);
    else if (key === "ArrowRight") this.cursor = Math.min(last, this.cursor + 1);
    else if (key === "ArrowUp") return this.spin(this.cursor, 1);
    else if (key === "ArrowDown") return this.spin(this.cursor, -1);
    else if (/^\d$/.test(key)) {
      this.digits[this.cursor] = Number(key);
      this.cursor = Math.min(last, this.cursor + 1);
    } else if (key === "Enter" || key === " ") return this.unlock();
    else return;
    this.draw();
  }

  private spin(dial: number, by: number): void {
    if (!this.playing) return;
    this.cursor = dial;
    this.digits[dial] = (this.digits[dial] + by + 10) % 10;
    gameAudio.playNote(330 + this.digits[dial] * 22);
    this.draw();
  }

  private unlock(): void {
    if (!this.playing) return;
    const result = checkVault(this.vault, this.digits);
    if (!result.ok) {
      gameAudio.playNote(150);
      this.feedback.setText(`Locked. ${result.hint}`);
      return;
    }
    gameAudio.coin();
    this.draw(true);
    this.finishMission(`Click! ${fmt(dialValue(this.digits), this.vault.decimals)} opens it. ${this.vault.why}`);
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", onTap);
    this.board.add(hit);
  }

  private draw(open = false): void {
    this.board.removeAll(true);
    const g = this.art();
    const { clue, decimals } = this.vault;
    const n = this.digits.length;

    // Clue plate.
    g.fillStyle(0xfff6dc).fillRoundedRect(40, 84, 880, 72, 18);
    g.lineStyle(4, GOLD).strokeRoundedRect(40, 84, 880, 72, 18);
    this.label(480, 120, clue, clue.length > 62 ? 21 : 25, INK).setWordWrapWidth(850);

    // Vault door with bolts, and the wheel keeper on the left.
    g.fillStyle(0x0a1422, 0.5).fillRoundedRect(34, 172, 900, 290, 30);
    g.fillStyle(0x52677d).fillRoundedRect(28, 164, 900, 290, 30);
    g.fillStyle(0x6d8399).fillRoundedRect(40, 176, 876, 266, 22);
    for (const [bx, by] of [[58, 194], [898, 194], [58, 424], [898, 424]]) {
      g.fillStyle(0x3b4c5e).fillCircle(bx, by, 8);
      g.fillStyle(0xb9c8d6).fillCircle(bx - 2, by - 2, 3);
    }
    this.keeper(g, 122, 300, open);

    // Dials: a little gap after the ones dial leaves room for the decimal point.
    const pitch = n > 4 ? 100 : 108;
    const gap = decimals ? 26 : 0;
    const left = 470 - ((n - 1) * pitch + gap) / 2;
    for (let i = 0; i < n; i++) {
      const x = left + i * pitch + (decimals && i >= n - decimals ? gap : 0);
      const picked = i === this.cursor && !open;
      g.fillStyle(0x24364a).fillRoundedRect(x - 46, 186, 92, 218, 16);
      g.fillStyle(open ? 0xc9f2d3 : 0xfdfaf0).fillRoundedRect(x - 40, 252, 80, 86, 10);
      g.lineStyle(4, picked ? GOLD : 0x24364a).strokeRoundedRect(x - 46, 186, 92, 218, 16);
      g.fillStyle(picked ? GOLD : STEEL).fillTriangle(x - 24, 236, x + 24, 236, x, 200);
      g.fillStyle(picked ? GOLD : STEEL).fillTriangle(x - 24, 354, x + 24, 354, x, 390);
      this.label(x, 295, String(this.digits[i]), 58, INK);
      this.label(x, 422, placeName(this.vault, i).replace("ten thousands", "ten\nthousands"), 16, "#ffffff").setLineSpacing(-4);
      this.zone(x, 240, pitch, 110, () => this.spin(i, 1));
      this.zone(x, 350, pitch, 110, () => this.spin(i, -1));
      if (decimals && i === n - decimals - 1) g.fillStyle(0xfdfaf0).fillCircle(x + (pitch + gap) / 2, 330, 9);
    }

    // Unlock button.
    g.fillStyle(0x07402f).fillRoundedRect(772, 262, 136, 84, 18);
    g.fillStyle(open ? 0x2f9e6b : 0x0d7a56).fillRoundedRect(772, 256, 136, 84, 18);
    this.label(840, 298, open ? "Open!" : "Unlock", 27);
    this.zone(840, 298, 150, 100, () => this.unlock());
  }

  /** The vault wheel with a face: it smiles and turns when the door opens. */
  private keeper(g: Phaser.GameObjects.Graphics, x: number, y: number, open: boolean): void {
    g.lineStyle(12, 0x33475c).strokeCircle(x, y, 58);
    for (let spoke = 0; spoke < 6; spoke++) {
      const a = spoke * Math.PI / 3 + (open ? 0.5 : 0);
      g.lineStyle(9, 0x33475c).lineBetween(x, y, x + Math.cos(a) * 56, y + Math.sin(a) * 56);
      g.fillStyle(GOLD).fillCircle(x + Math.cos(a) * 58, y + Math.sin(a) * 58, 8);
    }
    g.fillStyle(GOLD).fillCircle(x, y, 34);
    g.fillStyle(0x14263b).fillCircle(x - 12, y - 7, 5).fillCircle(x + 12, y - 7, 5);
    g.lineStyle(4, 0x14263b);
    if (open) g.beginPath().arc(x, y + 4, 15, 0.15 * Math.PI, 0.85 * Math.PI).strokePath();
    else g.lineBetween(x - 10, y + 13, x + 10, y + 13);
  }
}
