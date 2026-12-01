import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { makeJugs, pour, type Jugs } from "../games/labs/jugs";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const INK = "#17414a";
const TAP = -1, DRAIN = -2, BASE = 420;

export class JugsScene extends WorkshopScene {
  private puzzle!: Jugs;
  private amounts: number[] = [];
  /** Water levels as drawn: they glide toward `amounts` after each move. */
  private shown: number[] = [];
  private history: number[][] = [];
  /** What was tapped first: a jug index, TAP, or null. */
  private source: number | null = null;
  private cursor = 0;
  private usingKeys = false;
  private water!: Phaser.GameObjects.Graphics;
  private flow?: Phaser.Tweens.Tween;

  constructor() {
    super("Jugs", "Water Jugs", "Fill, pour and empty the jugs to measure an exact amount.\nThe jugs have no half marks, so think about what is left over!",
      [0x3aa6a0, 0x14505e, 0xbdf3ff], "Measured to the litre!");
  }

  protected startMission(): void {
    this.puzzle = makeJugs(this.tier, this.round, Math.random);
    this.cursor = 0;
    this.usingKeys = false;
    this.restart();
    this.feedback.setText(this.puzzle.tap ? "Tap the tap, then a jug to fill it. Tap a jug, then another to pour." : "No tap this time. Tap a jug, then another jug to pour between them.");
  }

  private restart(): void {
    this.flow?.stop();
    this.amounts = [...this.puzzle.start];
    this.shown = [...this.amounts];
    this.history = [];
    this.source = null;
    this.draw();
  }

  /** Tap, jugs, drain: the things that can be tapped, in screen order. */
  private spots(): number[] {
    const jugs = this.puzzle.caps.map((_, i) => i);
    return this.puzzle.tap ? [TAP, ...jugs, DRAIN] : jugs;
  }

  protected keyPress(key: string): void {
    const spots = this.spots(), k = key.toLowerCase();
    this.usingKeys = true;
    if (key === "ArrowLeft") this.cursor = Math.max(0, this.cursor - 1);
    else if (key === "ArrowRight") this.cursor = Math.min(spots.length - 1, this.cursor + 1);
    else if (key === " " || key === "Enter") return this.tapSpot(spots[this.cursor]);
    else if (k === "u" || key === "Backspace") return this.undo();
    else if (k === "r") return this.reset();
    else if (k === "t" && this.puzzle.tap) return this.tapSpot(TAP);
    else if (k === "d" && this.puzzle.tap) return this.tapSpot(DRAIN);
    else if (Number(key) >= 1 && Number(key) <= this.puzzle.caps.length) return this.tapSpot(Number(key) - 1);
    this.draw();
  }

  private undo(): void {
    const back = this.history.pop();
    if (!back || !this.playing) return;
    this.amounts = back;
    this.source = null;
    this.draw();
    this.glide();
    this.feedback.setText("Took back one move.");
  }

  private reset(): void {
    if (!this.playing) return;
    this.restart();
    this.feedback.setText("Fresh start. What amounts can you make by pouring one jug into another?");
  }

  private tapSpot(spot: number): void {
    if (!this.playing) return;
    const { caps, limit, target } = this.puzzle;
    if (spot === TAP || this.source === null || this.source === spot) {
      if (spot === DRAIN) this.feedback.setText("Tap a jug first, then the drain to empty it.");
      else this.source = this.source === spot ? null : spot;
      return this.draw();
    }
    if (limit && this.history.length >= limit) {
      this.feedback.setText(`No moves left. It can be done in ${this.puzzle.best}. Tap Undo or Reset.`);
      return;
    }
    const from = this.source, next = pour(this.puzzle, this.amounts, from, spot === DRAIN ? -1 : spot);
    this.source = null;
    if (!next) {
      this.feedback.setText(from === TAP && spot === DRAIN ? "Tap the tap, then a jug to fill it." : spot === DRAIN ? "That jug is already empty." : from === TAP || this.amounts[from] ? "That jug is already full." : "The first jug is empty. Nothing to pour.");
      return this.draw();
    }
    this.history.push(this.amounts);
    this.amounts = next;
    gameAudio.playNote(from === TAP ? 520 : spot === DRAIN ? 240 : 380);
    this.draw();
    this.glide();
    const moves = this.history.length, at = next.indexOf(target);
    if (at >= 0) {
      gameAudio.coin();
      this.finishMission(moves === this.puzzle.best
        ? `Exactly ${target} litres in ${moves} moves. That is the fewest possible!`
        : `Exactly ${target} litres in the ${caps[at]} L jug, in ${moves} moves. The fewest is ${this.puzzle.best}.`);
    } else if (limit && moves >= limit) {
      this.feedback.setText(`Out of moves! It can be done in ${this.puzzle.best}. Tap Undo or Reset to try another way.`);
    } else {
      this.feedback.setText(`Jugs now hold ${next.join(" L, ")} L. You need ${target} L in one jug.`);
    }
  }

  private jugX(i: number): number {
    const n = this.puzzle.caps.length;
    return 612 + (i - (n - 1) / 2) * (n === 2 ? 180 : 142);
  }

  /** Pixels per litre. */
  private unit(): number { return Math.min(26, 256 / Math.max(...this.puzzle.caps)); }

  private glide(): void {
    this.flow?.stop();
    const from = [...this.shown], to = [...this.amounts];
    this.flow = this.tweens.addCounter({
      from: 0, to: 1, duration: 380, ease: "Sine.easeInOut",
      onUpdate: tween => {
        const k = tween.getValue() ?? 1;
        this.shown = from.map((v, i) => v + (to[i] - v) * k);
        this.drawWater();
      },
    });
  }

  private drawWater(): void {
    if (!this.water.active) return;
    const { target } = this.puzzle;
    const unit = this.unit();
    const w = this.water.clear();
    this.shown.forEach((level, i) => {
      if (level < 0.02) return;
      const x = this.jugX(i), h = level * unit;
      w.fillStyle(this.amounts[i] === target ? 0x58d9a0 : 0x4db8f5).fillRoundedRect(x - 46, BASE - h, 92, h, { tl: 0, tr: 0, bl: Math.min(12, h / 2), br: Math.min(12, h / 2) });
      w.fillStyle(0xffffff, 0.45).fillRect(x - 46, BASE - h, 92, Math.min(4, h));
    });
  }

  private draw(): void {
    this.board.removeAll(true);
    const { caps, target, tap, limit, best } = this.puzzle;
    const spots = this.spots(), keyAt = this.usingKeys ? spots[this.cursor] : null;
    const g = this.art();
    g.fillStyle(0x08303a, 0.3).fillRoundedRect(31, 98, 236, 346, 24);
    g.fillStyle(0xeefbfa).fillRoundedRect(27, 92, 236, 346, 24);
    g.fillStyle(0xc9eeea).fillRoundedRect(41, 106, 208, 48, 14);
    this.label(145, 130, "How to play", 25, INK);
    this.label(145, 164, tap
      ? "Tap, then jug: fill it.\nJug, then jug: pour.\nJug, then drain: empty."
      : "No tap and no drain!\nTap a jug, then another\nto pour. Share the water.", 17, INK).setOrigin(0.5, 0).setLineSpacing(4);
    g.fillStyle(0x1f8a86).fillRoundedRect(41, 252, 208, 62, 14);
    this.label(145, 283, `Goal: exactly ${target} L\nin any one jug`, 19);
    const moves = this.history.length;
    this.label(145, 342, limit ? `Moves ${moves} / ${limit}` : `Moves ${moves}   ·   Best ${best}`, 20, limit && moves >= limit ? "#b3261e" : INK);
    this.board.add(makeButton(this, 90, 402, 100, 52, "Undo", 0x2f9aa0, () => this.undo(), 20).container);
    this.board.add(makeButton(this, 200, 402, 100, 52, "Reset", 0x3f7f9c, () => this.reset(), 20).container);

    // Shelf.
    g.fillStyle(0x08303a, 0.35).fillRoundedRect(300, BASE + 8, 624, 20, 10);
    g.fillStyle(0xd9b98a).fillRoundedRect(300, BASE + 2, 624, 18, 9);
    const hit = (x: number, y: number, w: number, h: number, spot: number): void => {
      const zone = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => {
        this.usingKeys = false;
        this.tapSpot(spot);
      });
      this.board.add(zone);
    };
    const ring = (x: number, y: number, w: number, h: number, spot: number): void => {
      if (this.source === spot) g.lineStyle(5, 0xffc94d).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 18);
      else if (keyAt === spot) g.lineStyle(3, 0xffffff).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 18);
    };
    if (tap) {
      // Tap station, top left.
      g.fillStyle(0x08303a, 0.3).fillRoundedRect(300, 108, 96, 96, 18);
      g.fillStyle(0xe6f7f6).fillRoundedRect(300, 102, 96, 96, 18);
      g.fillStyle(0x7d8f99).fillRoundedRect(322, 128, 44, 14, 6).fillRoundedRect(352, 128, 14, 34, 6).fillRoundedRect(330, 116, 12, 16, 4);
      g.fillStyle(0xe2574c).fillRoundedRect(320, 110, 32, 10, 5);
      g.fillStyle(0x4db8f5).fillCircle(359, 172, 6).fillTriangle(353, 170, 365, 170, 359, 160);
      this.label(348, 188, "Tap", 15, INK);
      ring(348, 150, 104, 104, TAP);
      hit(348, 150, 104, 104, TAP);
      // Drain station, top right.
      g.fillStyle(0x08303a, 0.3).fillRoundedRect(828, 108, 96, 96, 18);
      g.fillStyle(0xe6f7f6).fillRoundedRect(828, 102, 96, 96, 18);
      g.fillStyle(0x7d8f99).fillCircle(876, 140, 26);
      g.fillStyle(0x34444d).fillCircle(876, 140, 20);
      g.lineStyle(3, 0x7d8f99).lineBetween(858, 140, 894, 140).lineBetween(876, 122, 876, 158);
      this.label(876, 188, "Drain", 15, INK);
      ring(876, 150, 104, 104, DRAIN);
      hit(876, 150, 104, 104, DRAIN);
    }
    this.water = this.art();
    const glass = this.art();
    const unit = this.unit();
    caps.forEach((cap, i) => {
      const x = this.jugX(i), h = cap * unit + 12, top = BASE - h;
      const done = this.amounts[i] === target;
      glass.fillStyle(0xffffff, 0.14).fillRoundedRect(x - 50, top, 100, h + 2, { tl: 6, tr: 6, bl: 14, br: 14 });
      glass.lineStyle(4, done ? 0x9dffd0 : 0xf4ffff, 0.95).strokeRoundedRect(x - 50, top, 100, h + 2, { tl: 6, tr: 6, bl: 14, br: 14 });
      glass.lineStyle(4, 0xf4ffff, 0.95).lineBetween(x - 58, top, x - 48, top).lineBetween(x + 48, top, x + 58, top);
      const every = unit >= 22 ? 1 : 2;
      for (let litre = 1; litre <= cap; litre++) {
        const y = BASE - litre * unit;
        glass.lineStyle(2, 0xffffff, 0.85).lineBetween(x + 46, y, x + (litre % every ? 41 : 37), y);
        if (litre % every === 0) this.label(x + 24, y, String(litre), 15, "#06323b");
      }
      this.label(x - 18, Math.min(BASE - 22, BASE - this.amounts[i] * unit / 2), `${this.amounts[i]} L`, 22, "#ffffff").setShadow(0, 2, "#0b3d48", 4, false, true);
      this.label(x, BASE + 34, `${cap} L jug`, 17);
      ring(x, BASE - h / 2 - 2, 116, h + 22, i);
      hit(x, (top + BASE + 46) / 2 - 4, 130, Math.max(h + 60, 90), i);
    });
    this.drawWater();
    g.fillStyle(0x08303a, 0.3).fillRoundedRect(452, 96, 320, 44, 22);
    g.fillStyle(0xfff3c4).fillRoundedRect(452, 92, 320, 44, 22);
    this.label(612, 114, `Measure exactly ${target} litres`, 21, "#5a3d00");
    this.label(612, 478, tap ? "Keyboard   ·   T tap   ·   1 2 3 jugs   ·   D drain   ·   U undo   ·   R reset" : "Keyboard   ·   1 2 3 pick jugs   ·   U undo   ·   R reset", 15);
  }
}
