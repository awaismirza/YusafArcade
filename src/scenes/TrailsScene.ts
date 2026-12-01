import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { makeTrails, neighbours, trailsSolved, type Trails } from "../games/labs/trails";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const COLOURS = [0xff7b7b, 0x5cb8ff, 0xffd84d, 0x63d977, 0xd48bf2, 0xffa24d, 0x3fdccb];
const LETTERS = "ABCDEFG";
const INK = "#22304a";

export class TrailsScene extends WorkshopScene {
  private puzzle!: Trails;
  /** The player's path for each colour, starting at one of its dots. */
  private paths: number[][] = [];
  private active = -1;
  private dragging = false;
  private cursor = 0;
  private usingKeys = false;
  private held = false;
  private g!: Phaser.GameObjects.Graphics;
  private status!: Phaser.GameObjects.Text;
  private cell = 72;
  private left = 0;
  private top = 0;

  constructor() {
    super("Trails", "Colour Trails", "Join each pair of matching dots with a trail.\nTrails cannot cross, and every square must be used.",
      [0x3b4a78, 0x1b2340, 0xffd84d], "Every trail fits!");
  }

  protected startMission(): void {
    this.puzzle = makeTrails(this.tier, this.round, Math.random);
    this.paths = this.puzzle.ends.map(() => []);
    this.active = -1;
    this.dragging = this.usingKeys = this.held = false;
    this.cursor = this.puzzle.ends[0][0];
    const { size, ends } = this.puzzle;
    this.cell = Math.floor(372 / size);
    const span = this.cell * size;
    this.left = 600 - span / 2;
    this.top = 268 - span / 2;

    const back = this.art();
    back.fillStyle(0x0b1022, 0.35).fillRoundedRect(31, 98, 236, 346, 24);
    back.fillStyle(0xeef2fb).fillRoundedRect(27, 92, 236, 346, 24);
    back.fillStyle(0xd5ddf2).fillRoundedRect(41, 106, 208, 48, 14);
    this.label(145, 130, "How to play", 25, INK);
    this.label(145, 200, "Drag from a dot to\nits twin. Use every\nsquare on the board.", 19, INK);
    this.label(145, 276, "Dragging over a trail\ncuts it. Tap a dot to\nstart that colour again.", 17, INK);
    this.status = this.label(145, 338, "", 19, INK);
    this.board.add(makeButton(this, 145, 400, 196, 56, "Reset", 0x5567a8, () => this.reset(), 22).container);
    back.fillStyle(0x0b1022, 0.4).fillRoundedRect(this.left - 12, this.top - 6, span + 24, span + 24, 22);
    back.fillStyle(0x111933).fillRoundedRect(this.left - 12, this.top - 12, span + 24, span + 24, 22);

    this.g = this.art();
    ends.forEach((pair, c) => pair.forEach(cell => {
      const [x, y] = this.centre(cell);
      this.label(x, y, LETTERS[c], this.cell * 0.4, INK);
    }));
    const zone = this.add.zone(600, 268, span + 24, span + 24).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const cell = this.cellAt(p);
      if (cell < 0 || !this.playing) return;
      this.usingKeys = this.held = false;
      this.dragging = true;
      this.press(cell);
    });
    zone.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (this.dragging && p.isDown && this.playing) this.dragTo(this.cellAt(p));
    });
    zone.on("pointerup", () => { this.dragging = false; });
    zone.on("pointerout", () => { this.dragging = false; });
    this.board.add(zone);
    this.label(884, 268, "Keyboard\n\nArrows move\n\nSpace picks up\nor drops a trail\n\nR resets", 15);
    this.changed();
  }

  private centre(cell: number): [number, number] {
    const { size } = this.puzzle;
    return [this.left + (cell % size + 0.5) * this.cell, this.top + (Math.floor(cell / size) + 0.5) * this.cell];
  }

  private cellAt(p: Phaser.Input.Pointer): number {
    const { size } = this.puzzle;
    const x = Math.floor((p.worldX - this.left) / this.cell), y = Math.floor((p.worldY - this.top) / this.cell);
    return x >= 0 && y >= 0 && x < size && y < size ? y * size + x : -1;
  }

  private endOf(cell: number): number { return this.puzzle.ends.findIndex(pair => pair.includes(cell)); }
  private ownerOf(cell: number): number { return this.paths.findIndex(path => path.includes(cell)); }
  private joined(c: number): boolean {
    const path = this.paths[c];
    return path.length > 1 && this.endOf(path[path.length - 1]) === c;
  }

  /** A tap, or the start of a drag. */
  private press(cell: number): void {
    const end = this.endOf(cell), owner = this.ownerOf(cell);
    const path = this.active >= 0 ? this.paths[this.active] : [];
    const beside = path.length > 0 && !this.joined(this.active) && neighbours(path[path.length - 1], this.puzzle.size).includes(cell);
    if (end >= 0 && !(end === this.active && beside)) {
      this.paths[end] = [cell];
      this.active = end;
      gameAudio.playNote(330 + end * 40);
    } else if (beside && this.step(cell)) {
      // stepped one square on from the trail in hand
    } else if (owner >= 0) {
      this.active = owner;
      this.paths[owner].length = this.paths[owner].indexOf(cell) + 1;
    } else {
      this.feedback.setText("Start on a coloured dot, then drag square by square to its twin.");
      return;
    }
    this.changed();
  }

  /** Grows (or shortens) the trail in hand by one square. Returns false when the square is blocked. */
  private step(cell: number): boolean {
    const c = this.active, path = this.paths[c];
    const at = path.indexOf(cell);
    if (at >= 0) {
      if (at === path.length - 1) return false;
      path.length = at + 1;
      return true;
    }
    const end = this.endOf(cell);
    if (this.joined(c) || (end >= 0 && end !== c)) return false;
    const owner = this.ownerOf(cell);
    if (owner >= 0) this.paths[owner].length = this.paths[owner].indexOf(cell);
    path.push(cell);
    if (end === c) gameAudio.coin();
    return true;
  }

  private dragTo(cell: number): void {
    if (cell < 0 || this.active < 0) return;
    const { size } = this.puzzle;
    let moved = false;
    // Walk in a straight line so a fast finger that skips a square still draws it.
    for (let guard = 0; guard < size; guard++) {
      const path = this.paths[this.active], head = path[path.length - 1];
      if (head === cell) break;
      const dx = cell % size - head % size, dy = Math.floor(cell / size) - Math.floor(head / size);
      if (dx && dy) break;
      if (!this.step(head + Math.sign(dx) + Math.sign(dy) * size)) break;
      moved = true;
    }
    if (moved) this.changed();
  }

  private reset(): void {
    if (!this.playing) return;
    this.paths = this.puzzle.ends.map(() => []);
    this.active = -1;
    this.held = false;
    this.changed();
  }

  protected keyPress(key: string): void {
    const { size } = this.puzzle;
    const dir = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(key);
    this.usingKeys = true;
    if (dir >= 0) {
      const x = this.cursor % size + [0, 1, 0, -1][dir], y = Math.floor(this.cursor / size) + [-1, 0, 1, 0][dir];
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      const next = y * size + x;
      if (this.held && this.active >= 0) {
        if (!this.step(next)) return;
        if (this.joined(this.active)) this.held = false;
      }
      this.cursor = next;
    } else if (key === " " || key === "Enter") {
      if (this.held) this.held = false;
      else {
        this.press(this.cursor);
        this.held = this.active >= 0 && this.paths[this.active].includes(this.cursor);
      }
    } else if (key === "r" || key === "R") return this.reset();
    this.changed();
  }

  private changed(): void {
    const { size, ends } = this.puzzle;
    const g = this.g.clear(), s = this.cell;
    for (let cell = 0; cell < size * size; cell++) {
      const [x, y] = this.centre(cell);
      const owner = this.ownerOf(cell);
      g.fillStyle(0x1d2848).fillRoundedRect(x - s / 2 + 3, y - s / 2 + 3, s - 6, s - 6, 10);
      if (owner >= 0) g.fillStyle(COLOURS[owner], 0.26).fillRoundedRect(x - s / 2 + 3, y - s / 2 + 3, s - 6, s - 6, 10);
    }
    this.paths.forEach((path, c) => {
      g.fillStyle(COLOURS[c]).lineStyle(s * 0.34, COLOURS[c]);
      path.forEach((cell, i) => {
        const [x, y] = this.centre(cell);
        g.fillCircle(x, y, s * 0.17);
        if (i) g.lineBetween(...this.centre(path[i - 1]), x, y);
      });
    });
    ends.forEach((pair, c) => pair.forEach(cell => {
      const [x, y] = this.centre(cell);
      g.fillStyle(0x0b1022, 0.35).fillCircle(x, y + 3, s * 0.34);
      g.fillStyle(COLOURS[c]).fillCircle(x, y, s * 0.34);
      g.fillStyle(0xffffff, 0.35).fillCircle(x - s * 0.1, y - s * 0.12, s * 0.09);
    }));
    if (this.active >= 0 && this.paths[this.active].length && !this.joined(this.active)) {
      const path = this.paths[this.active], [x, y] = this.centre(path[path.length - 1]);
      g.lineStyle(3, 0xffffff, 0.9).strokeCircle(x, y, s * 0.26);
    }
    if (this.usingKeys) {
      const [x, y] = this.centre(this.cursor);
      g.lineStyle(4, this.held ? 0xffd84d : 0xffffff).strokeRoundedRect(x - s / 2 + 2, y - s / 2 + 2, s - 4, s - 4, 11);
    }
    const done = ends.filter((_, c) => this.joined(c)).length;
    const empty = size * size - new Set([...this.paths.flat(), ...ends.flat()]).size;
    this.status.setText(`${done} / ${ends.length} pairs joined\n${empty} empty`);
    if (!this.playing) return;
    if (trailsSolved(this.puzzle, this.paths)) {
      this.finishMission("Perfect! Every pair is joined and no square is left over.");
    } else if (done === ends.length) {
      this.feedback.setText(`All joined, but ${empty} ${empty === 1 ? "square is" : "squares are"} still empty. Reroute a trail through them.`);
    } else {
      this.feedback.setText(done ? "Dots near the edge usually hug the edge. Leave room for the others." : "Drag from a dot to its matching letter.");
    }
  }
}
