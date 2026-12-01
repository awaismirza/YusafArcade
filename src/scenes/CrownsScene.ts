import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { crownConflicts, makeCrowns, type Crowns } from "../games/labs/crowns";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#2b2440";
// Soft versions of the Okabe-Ito colour-blind-safe set. Each region also gets its own faint pattern and a bold outline.
const REGION = [0x9fd4f3, 0xf7c98f, 0x9fdcc2, 0xf6ec9a, 0x9aaee6, 0xf2a593, 0xe0acd5];

export class CrownsScene extends WorkshopScene {
  private puzzle!: Crowns;
  /** 0 empty, 1 crossed out, 2 crown. */
  private marks: number[] = [];
  private cursor = 0;
  private usingKeys = false;
  private hint = -1;

  constructor() {
    super("Crowns", "Crown Garden", "Place one crown in every row, every column and every coloured bed.\nCrowns may never touch, not even at the corners. Tap once for an X note, twice for a crown.",
      [0x5c6fb3, 0x27305c, 0xffd166], "The garden is crowned!");
  }

  protected startMission(): void {
    this.puzzle = makeCrowns(this.tier, this.round, Math.random);
    this.marks = this.puzzle.region.map((_, i) => (this.puzzle.given.includes(i) ? 2 : 0));
    this.cursor = 0;
    this.usingKeys = false;
    this.hint = -1;
    this.feedback.setText(this.puzzle.given.length ? "The crowns with a dot are already right. Work out the rest." : "Look for a small bed: its crown has few places to go.");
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
    else if (key === "r") this.reset();
    else if (key === "h") this.showHint();
  }

  private crowns(): number[] {
    return this.marks.flatMap((v, i) => (v === 2 ? [i] : []));
  }

  private press(i: number): void {
    if (!this.playing) return;
    if (this.puzzle.given.includes(i)) {
      this.feedback.setText("That crown was placed for you. It stays.");
      return;
    }
    this.marks[i] = (this.marks[i] + 1) % 3;
    this.hint = -1;
    gameAudio.playNote([330, 392, 587][this.marks[i]]);
    this.afterChange();
  }

  private afterChange(): void {
    const { n, region } = this.puzzle;
    const crowns = this.crowns();
    const clashes = crownConflicts(n, region, crowns).size;
    this.draw();
    if (crowns.length === n && !clashes) {
      gameAudio.coin();
      this.finishMission(`All ${n} crowns placed: one in each row, column and bed, and none touching.`);
      this.draw();
    } else if (clashes) this.feedback.setText("Red crowns clash: same row, column or bed, or they touch.");
    else this.feedback.setText(`${crowns.length} of ${n} crowns placed, and no clashes.`);
  }

  private reset(): void {
    if (!this.playing) return;
    this.marks = this.marks.map((_, i) => (this.puzzle.given.includes(i) ? 2 : 0));
    this.hint = -1;
    this.draw();
    this.feedback.setText("Garden cleared.");
  }

  private showHint(): void {
    if (!this.playing) return;
    const { n, solution } = this.puzzle;
    const right = solution.map((c, r) => r * n + c);
    const wrong = this.crowns().find(c => !right.includes(c));
    const i = wrong ?? right.find(c => this.marks[c] !== 2);
    if (i === undefined) return;
    this.marks[i] = wrong === undefined ? 2 : 1;
    this.hint = i;
    this.afterChange();
    if (this.playing) this.feedback.setText(wrong === undefined ? "The ringed crown is right." : "The ringed square cannot hold a crown.");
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

  /** A faint mark that differs per region, so beds can be told apart without relying on colour. */
  private pattern(g: Phaser.GameObjects.Graphics, k: number, x: number, y: number, r: number): void {
    const d = r * 0.62;
    g.lineStyle(2, 0x2b2440, 0.17).fillStyle(0x2b2440, 0.17);
    if (k === 1) g.lineBetween(x - d, y + d, x + d, y - d);
    else if (k === 2) g.fillCircle(x - d, y - d, 2.5).fillCircle(x + d, y - d, 2.5).fillCircle(x - d, y + d, 2.5).fillCircle(x + d, y + d, 2.5);
    else if (k === 3) g.lineBetween(x - d, y - d, x + d, y - d).lineBetween(x - d, y + d, x + d, y + d);
    else if (k === 4) g.lineBetween(x - d, y - d, x - d, y + d).lineBetween(x + d, y - d, x + d, y + d);
    else if (k === 5) g.strokeCircle(x, y, d);
    else if (k === 6) g.lineBetween(x - d, y - d, x + d, y + d).lineBetween(x - d, y + d, x + d, y - d);
  }

  private draw(): void {
    this.board.removeAll(true);
    const { n, region, given } = this.puzzle;
    const crowns = this.crowns();
    const clashes = crownConflicts(n, region, crowns);
    const g = this.art();
    g.fillStyle(0x000000, 0.22).fillRoundedRect(33, 98, 249, 346, 24);
    g.fillStyle(0xf3f0fa).fillRoundedRect(33, 92, 249, 346, 24);
    this.label(157, 121, "How to play", 25, INK);
    this.label(157, 204, "One crown in each row,\ncolumn and colour bed.\nCrowns never touch,\neven at corners.\nTap: X note, then crown.", 17, INK);
    g.fillStyle(0x5c6fb3).fillRoundedRect(49, 272, 217, 58, 14);
    this.label(157, 290, `Crowns  ${crowns.length} / ${n}`, 20);
    this.label(157, 314, clashes.size ? `${clashes.size} crowns clash` : "No clashes", 16, clashes.size ? "#ffc2b8" : "#ffe3a6");
    this.button(100, 388, 104, "Reset", 0x9a5a7a, () => this.reset());
    this.button(214, 388, 104, "Hint", 0x2f7f72, () => this.showHint());

    const size = Math.min(72, Math.floor(364 / n));
    const left = 617 - (n * size) / 2, top = 272 - (n * size) / 2;
    g.fillStyle(0x000000, 0.25).fillRoundedRect(left - 9, top - 3, n * size + 18, n * size + 18, 18);
    g.fillStyle(0x2b2440).fillRoundedRect(left - 9, top - 9, n * size + 18, n * size + 18, 18);
    const r = size / 2, u = size / 60;
    region.forEach((k, i) => {
      const x = left + ((i % n) + 0.5) * size, y = top + (Math.floor(i / n) + 0.5) * size;
      g.fillStyle(REGION[k]).fillRect(x - r, y - r, size, size);
      this.pattern(g, k, x, y, r);
      g.lineStyle(1, 0x2b2440, 0.25).strokeRect(x - r, y - r, size, size);
    });
    // Bold lines wherever two different beds meet.
    g.lineStyle(5, 0x2b2440);
    region.forEach((k, i) => {
      const x = left + (i % n) * size, y = top + Math.floor(i / n) * size;
      if (i % n < n - 1 && region[i + 1] !== k) g.lineBetween(x + size, y - 2, x + size, y + size + 2);
      if (i < n * n - n && region[i + n] !== k) g.lineBetween(x - 2, y + size, x + size + 2, y + size);
    });
    this.marks.forEach((mark, i) => {
      const x = left + ((i % n) + 0.5) * size, y = top + (Math.floor(i / n) + 0.5) * size;
      if (mark === 1) {
        const d = 9 * u;
        g.lineStyle(4, 0x2b2440, 0.6).lineBetween(x - d, y - d, x + d, y + d).lineBetween(x - d, y + d, x + d, y - d);
      } else if (mark === 2) {
        const bad = clashes.has(i);
        if (bad) g.fillStyle(0xd92d20, 0.3).fillRoundedRect(x - r + 4, y - r + 4, size - 8, size - 8, 8).lineStyle(4, 0xb42318).strokeRoundedRect(x - r + 4, y - r + 4, size - 8, size - 8, 8);
        const points = [[-18, 14], [-20, -10], [-9, 1], [0, -15], [9, 1], [20, -10], [18, 14]].map(([px, py]) => ({ x: x + px * u, y: y + py * u }));
        g.fillStyle(0x2b2440, 0.35).fillPoints(points.map(p => ({ x: p.x, y: p.y + 3 })), true);
        g.fillStyle(bad ? 0xd92d20 : 0xffc531).fillPoints(points, true);
        g.lineStyle(2.5, bad ? 0x7a1e14 : 0x8a5a00).strokePoints(points, true);
        g.fillStyle(bad ? 0xffd9d4 : 0xfff3c4).fillCircle(x - 20 * u, y - 11 * u, 3.4 * u).fillCircle(x, y - 16 * u, 3.4 * u).fillCircle(x + 20 * u, y - 11 * u, 3.4 * u);
        if (given.includes(i)) g.fillStyle(0x2b2440).fillCircle(x, y + 6 * u, 3.6 * u);
      }
      if (this.hint === i) g.lineStyle(4, 0xffffff).strokeCircle(x, y, r - 5).lineStyle(2, 0x2b2440).strokeCircle(x, y, r - 2);
      if (this.usingKeys && this.cursor === i) g.lineStyle(5, 0xffffff).strokeRoundedRect(x - r + 3, y - r + 3, size - 6, size - 6, 8).lineStyle(2, 0x0b63ce).strokeRoundedRect(x - r + 3, y - r + 3, size - 6, size - 6, 8);
      const zone = this.add.zone(x, y, size, size).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => {
        this.usingKeys = false;
        this.cursor = i;
        this.press(i);
      });
      this.board.add(zone);
    });
    if (this.playing) this.label(617, 474, "Keys:  arrows move  ·  Space marks  ·  R reset  ·  H hint", 15, "#dfe3fb");
  }
}
