import { gameAudio } from "../audio/sfx";
import { makeLanterns, solveLanterns, tapLantern, type Lanterns } from "../games/labs/lanterns";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#3b2f52";

export class LanternsScene extends WorkshopScene {
  private puzzle!: Lanterns;
  private lit: boolean[] = [];
  private taps: number[] = [];
  private cursor = 0;
  private usingKeys = false;
  private hint = -1;

  constructor() {
    super("Lanterns", "Lantern Flip", "Tap a lantern to flip it and the lanterns right next to it.\nLight every lantern. Challenge adds a tap limit and cracked lanterns.",
      [0x34315f, 0x17162f, 0xffd27a], "Every lantern glows!");
  }

  protected startMission(): void {
    this.puzzle = makeLanterns(this.tier, this.round, Math.random);
    this.lit = [...this.puzzle.lit];
    this.taps = [];
    this.hint = -1;
    this.usingKeys = false;
    this.cursor = Math.floor((this.puzzle.n * this.puzzle.n) / 2);
    this.feedback.setText(this.puzzle.limit ? `Light them all in ${this.puzzle.limit} taps or fewer.` : "Tap a lantern. It flips, and so do its neighbours.");
    this.draw();
  }

  protected keyPress(key: string): void {
    const { n } = this.puzzle;
    const step = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 }[key];
    this.usingKeys = true;
    if (step !== undefined) {
      const next = this.cursor + step;
      const sameRow = Math.abs(step) !== 1 || Math.floor(next / n) === Math.floor(this.cursor / n);
      if (next >= 0 && next < n * n && sameRow) this.cursor = next;
      this.draw();
    } else if (key === " " || key === "Enter") this.press(this.cursor);
    else if (key === "u" || key === "z" || key === "Backspace") this.undo();
    else if (key === "r") this.reset();
    else if (key === "h") this.showHint();
  }

  private press(i: number): void {
    if (!this.playing) return;
    const { broken, limit, best, n } = this.puzzle;
    if (broken[i]) {
      gameAudio.hit();
      this.feedback.setText("That lantern is cracked. It only flips when a neighbour is tapped.");
      return;
    }
    if (limit && this.taps.length >= limit) {
      this.feedback.setText("No taps left. Press Undo or Reset and try another way.");
      return;
    }
    tapLantern(this.lit, n, i);
    this.taps.push(i);
    this.hint = -1;
    const dark = this.lit.filter(on => !on).length;
    const used = this.taps.length;
    gameAudio.playNote(dark ? 392 + (n * n - dark) * 14 : 784);
    this.draw();
    if (!dark) {
      gameAudio.coin();
      this.finishMission(used <= best ? `Perfect! All lit in ${used} taps, the fewest possible.` : `All lit in ${used} taps. The fewest possible is ${best}.`);
      this.draw();
    } else if (limit && used >= limit) this.feedback.setText(`Out of taps with ${dark} still dark. Press Undo or Reset.`);
    else this.feedback.setText(dark === 1 ? "Just 1 lantern is still dark." : `${dark} lanterns are still dark.`);
  }

  private undo(): void {
    if (!this.playing || !this.taps.length) return;
    tapLantern(this.lit, this.puzzle.n, this.taps.pop()!);
    this.hint = -1;
    this.feedback.setText("Took back one tap.");
    this.draw();
  }

  private reset(): void {
    if (!this.playing) return;
    this.lit = [...this.puzzle.lit];
    this.taps = [];
    this.hint = -1;
    this.feedback.setText("Back to the start.");
    this.draw();
  }

  private showHint(): void {
    if (!this.playing) return;
    const answer = solveLanterns(this.lit, this.puzzle.broken, this.puzzle.n);
    if (!answer?.length) return;
    this.hint = answer[0];
    this.feedback.setText(`The ringed lantern is part of the shortest answer (${answer.length} more taps).`);
    this.draw();
  }

  private button(x: number, y: number, w: number, text: string, color: number, onTap: () => void): void {
    const g = this.art();
    g.fillStyle(0x000000, 0.2).fillRoundedRect(x - w / 2, y - 20, w, 48, 14);
    g.fillStyle(color).fillRoundedRect(x - w / 2, y - 24, w, 48, 14);
    this.label(x, y, text, 20);
    const zone = this.add.zone(x, y, w, 52).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", onTap);
    this.board.add(zone);
  }

  private draw(): void {
    this.board.removeAll(true);
    const { n, broken, best, limit } = this.puzzle;
    const g = this.art();
    g.fillStyle(0x000000, 0.22).fillRoundedRect(33, 98, 249, 346, 24);
    g.fillStyle(0xf6ecd9).fillRoundedRect(33, 92, 249, 346, 24);
    this.label(157, 122, "How to play", 25, INK);
    const rules = this.tier
      ? "A tap flips the lantern\nand its 4 neighbours.\nCracked ones cannot\nbe tapped."
      : "A tap flips the lantern\nand the ones above,\nbelow, left and right.\nLight them all!";
    this.label(157, 191, rules, 18, INK);
    g.fillStyle(0x4a4380).fillRoundedRect(49, 246, 217, 62, 14);
    const used = this.taps.length;
    this.label(157, 264, limit ? `Taps  ${used} / ${limit}` : `Taps  ${used}`, 21, limit && used >= limit ? "#ffb4a8" : "#ffffff");
    this.label(157, 291, `Fewest possible  ${best}`, 17, "#ffe3a6");
    this.button(100, 345, 104, "Undo", 0x6c5fb5, () => this.undo());
    this.button(214, 345, 104, "Reset", 0x9a5a7a, () => this.reset());
    this.button(157, 402, 218, "Hint", 0x2f7f72, () => this.showHint());

    const size = Math.min(104, Math.floor(354 / n));
    const left = 617 - (n * size) / 2, top = 272 - (n * size) / 2;
    g.fillStyle(0x000000, 0.25).fillRoundedRect(left - 12, top - 6, n * size + 24, n * size + 24, 24);
    g.fillStyle(0x232148).fillRoundedRect(left - 12, top - 12, n * size + 24, n * size + 24, 24);
    this.lit.forEach((on, i) => {
      const x = left + ((i % n) + 0.5) * size, y = top + (Math.floor(i / n) + 0.5) * size;
      const r = size / 2 - 5, s = size / 100;
      g.fillStyle(on ? 0x4d3f73 : 0x2f2d5c).fillRoundedRect(x - r, y - r, r * 2, r * 2, 14);
      if (on) {
        g.fillStyle(0xffd27a, 0.16).fillCircle(x, y, 44 * s);
        g.fillStyle(0xffd27a, 0.22).fillCircle(x, y, 34 * s);
      }
      // The lantern: cap, paper body, base, and a flame when lit.
      g.fillStyle(broken[i] ? 0x6f6c80 : on ? 0xb6563f : 0x5a567f).fillRoundedRect(x - 13 * s, y - 31 * s, 26 * s, 8 * s, 3 * s);
      g.fillRoundedRect(x - 13 * s, y + 23 * s, 26 * s, 8 * s, 3 * s);
      g.fillStyle(broken[i] ? (on ? 0xd9c9a0 : 0x55536c) : on ? 0xffe08a : 0x47457a).fillRoundedRect(x - 21 * s, y - 24 * s, 42 * s, 48 * s, 15 * s);
      if (on) g.fillStyle(0xfff6d6).fillEllipse(x, y + 2 * s, 15 * s, 24 * s);
      else g.lineStyle(2, 0x6d6aa3, 0.8).lineBetween(x, y - 22 * s, x, y + 22 * s);
      if (broken[i]) {
        g.lineStyle(3 * s + 1, 0x2a2840).beginPath();
        g.moveTo(x - 9 * s, y - 24 * s).lineTo(x + 2 * s, y - 8 * s).lineTo(x - 7 * s, y + 3 * s).lineTo(x + 6 * s, y + 24 * s).strokePath();
      }
      const zone = this.add.zone(x, y, size, size).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => {
        this.usingKeys = false;
        this.cursor = i;
        this.press(i);
      });
      this.board.add(zone);
      if (this.hint === i) g.lineStyle(4, 0x7af0d2).strokeCircle(x, y, r - 3);
      if (this.usingKeys && this.cursor === i) g.lineStyle(4, 0xffffff).strokeRoundedRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2, 14);
    });
    if (this.playing) this.label(617, 474, "Keys:  arrows move  ·  Space taps  ·  U undo  ·  R reset  ·  H hint", 15, "#d9d6f5");
  }
}
