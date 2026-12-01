import { gameAudio } from "../audio/sfx";
import { conflicts, isSolved, makeFutoshiki, type Futoshiki } from "../games/labs/futoshiki";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#2d2a55";

export class FutoshikiScene extends WorkshopScene {
  private puzzle!: Futoshiki;
  private grid: number[] = [];
  private cursor = 0;

  constructor() {
    super("Futoshiki", "Greater Grid", "Fill the grid so every row and column has each number once.\nThe < and > signs between squares must all be true.",
      [0x6a6fd6, 0x2f2c73, 0xffc98b], "Every sign agrees!");
  }

  protected startMission(): void {
    this.puzzle = makeFutoshiki(this.tier, this.round, Math.random);
    this.grid = [...this.puzzle.givens];
    this.cursor = this.grid.indexOf(0);
    this.draw();
    this.feedback.setText("Tap a square, then tap a number. The small end of a sign points at the smaller number.");
  }

  protected keyPress(key: string): void {
    const { n } = this.puzzle;
    const x = this.cursor % n, y = Math.floor(this.cursor / n);
    if (key === "ArrowLeft" && x > 0) this.cursor--;
    else if (key === "ArrowRight" && x < n - 1) this.cursor++;
    else if (key === "ArrowUp" && y > 0) this.cursor -= n;
    else if (key === "ArrowDown" && y < n - 1) this.cursor += n;
    else if (key === " " || key === "Enter") return this.set((this.grid[this.cursor] + 1) % (n + 1));
    else if (key === "Backspace" || key === "Delete" || key === "0") return this.set(0);
    else if (Number(key) >= 1 && Number(key) <= n) return this.set(Number(key));
    this.draw();
  }

  private set(value: number): void {
    if (!this.playing) return;
    if (this.puzzle.givens[this.cursor]) {
      this.feedback.setText("That number is part of the puzzle. Pick an empty square.");
      return;
    }
    this.grid[this.cursor] = value;
    gameAudio.playNote(300 + value * 40);
    const bad = conflicts(this.puzzle, this.grid).size;
    const left = this.grid.filter(v => !v).length;
    if (isSolved(this.puzzle, this.grid)) {
      gameAudio.coin();
      this.finishMission("Solved! Every row, column and sign is right.");
    } else if (bad) {
      this.feedback.setText("Red squares clash: a number repeats in a line, or a sign is not true.");
    } else {
      this.feedback.setText(left ? `${left} ${left === 1 ? "square" : "squares"} to go. Look for a square that only one number fits.` : "");
    }
    this.draw();
  }

  private draw(): void {
    this.board.removeAll(true);
    const { n, givens, right, down } = this.puzzle;
    const bad = conflicts(this.puzzle, this.grid);
    const g = this.art();
    // Rules card.
    g.fillStyle(0x17153f, 0.28).fillRoundedRect(31, 98, 236, 346, 24);
    g.fillStyle(0xf4f1ff).fillRoundedRect(27, 92, 236, 346, 24);
    g.fillStyle(0xdcd6fb).fillRoundedRect(41, 106, 208, 48, 14);
    this.label(145, 130, "How to play", 25, INK);
    this.label(145, 208, `Use 1 to ${n} once in\nevery row and\nevery column.`, 19, INK);
    this.label(145, 302, "A sign opens toward\nthe bigger number:\n2 < 4   and   5 > 1", 19, INK);
    g.fillStyle(0x6a6fd6).fillRoundedRect(49, 366, 192, 52, 14);
    this.label(145, 392, `${this.grid.filter(v => !v).length} left`, 24);

    const cell = n === 4 ? 70 : 58, gap = n === 4 ? 24 : 18, step = cell + gap;
    const span = n * cell + (n - 1) * gap;
    const left = 520 - span / 2, top = 272 - span / 2;
    g.fillStyle(0x17153f, 0.3).fillRoundedRect(left - 20, top - 14, span + 40, span + 40, 26);
    g.fillStyle(0xe7e3fb).fillRoundedRect(left - 20, top - 20, span + 40, span + 40, 26);
    this.grid.forEach((value, i) => {
      const x = left + (i % n) * step, y = top + Math.floor(i / n) * step;
      const given = !!givens[i], clash = bad.has(i), picked = i === this.cursor;
      g.fillStyle(0x8f89c9, 0.45).fillRoundedRect(x, y + 4, cell, cell, 14);
      g.fillStyle(clash ? 0xffd0d0 : given ? 0xcfc8f5 : 0xffffff).fillRoundedRect(x, y, cell, cell, 14);
      if (picked) g.lineStyle(5, 0xff9d3c).strokeRoundedRect(x - 2, y - 2, cell + 4, cell + 4, 15);
      if (value) this.label(x + cell / 2, y + cell / 2, String(value), cell * 0.52, clash ? "#c22b3a" : given ? INK : "#4a4fc4");
      // Signs: sign 1 means "this square is smaller", so the point of the arrow faces this square.
      const chevron = (cx: number, cy: number, sign: number, vertical: boolean, other: number): void => {
        const broken = bad.has(i) && bad.has(other) && value && this.grid[other] && (sign === 1 ? value > this.grid[other] : value < this.grid[other]);
        const d = sign === 1 ? -1 : 1, a = 5, b = 8;
        g.lineStyle(4, broken ? 0xd43a4a : 0x4d4a8f);
        g.beginPath();
        if (vertical) { g.moveTo(cx - b, cy - a * d); g.lineTo(cx, cy + a * d); g.lineTo(cx + b, cy - a * d); }
        else { g.moveTo(cx - a * d, cy - b); g.lineTo(cx + a * d, cy); g.lineTo(cx - a * d, cy + b); }
        g.strokePath();
      };
      if (right[i]) chevron(x + cell + gap / 2, y + cell / 2, right[i], false, i + 1);
      if (down[i]) chevron(x + cell / 2, y + cell + gap / 2, down[i], true, i + n);
      const hit = this.add.zone(x + cell / 2, y + cell / 2, step, step).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => {
        if (!this.playing) return;
        if (this.cursor === i && !given) return this.set((this.grid[i] + 1) % (n + 1));
        this.cursor = i;
        this.draw();
      });
      this.board.add(hit);
    });

    // Number pad: two columns of big keys.
    const keys = [...Array.from({ length: n }, (_, k) => k + 1), 0];
    keys.forEach((value, k) => {
      const x = 806 + (k % 2) * 86, y = 150 + Math.floor(k / 2) * 86;
      const wide = value === 0 && n === 4;
      const cx = wide ? 849 : x, w = wide ? 158 : 72;
      g.fillStyle(0x17153f, 0.3).fillRoundedRect(cx - w / 2, y - 32, w, 72, 18);
      g.fillStyle(value ? 0xffffff : 0xffc98b).fillRoundedRect(cx - w / 2, y - 36, w, 72, 18);
      this.label(cx, y, value ? String(value) : wide ? "Erase" : "⌫", value ? 34 : 24, value ? "#4a4fc4" : "#5a3410");
      const hit = this.add.zone(cx, y, w + 14, 86).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => this.set(value));
      this.board.add(hit);
    });
    this.label(849, 428, "Keys: arrows, 1 to " + n + ",\n0 erases", 16);
  }
}
