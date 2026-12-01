import { gameAudio } from "../audio/sfx";
import { colOf, makeNonogram, rowOf, runs, type Nonogram } from "../games/labs/nonogram";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#4a2545";
const same = (a: readonly number[], b: readonly number[]): boolean => a.join() === b.join();

export class NonogramScene extends WorkshopScene {
  private puzzle!: Nonogram;
  /** 0 empty, 1 filled, 2 crossed out. */
  private marks: number[] = [];
  private cursor = 0;
  private usingKeys = false;
  private hint = -1;

  constructor() {
    super("Nonogram", "Picture Cross", "The numbers say how long the filled runs are in each row and column.\nTap a square to fill it, tap again to cross it out. Find the hidden picture!",
      [0x8a4a6f, 0x3d1f3f, 0xffd6a5], "Every picture found!");
  }

  protected startMission(): void {
    this.puzzle = makeNonogram(this.tier, this.round, Math.random);
    this.marks = this.puzzle.cells.map(() => 0);
    this.cursor = 0;
    this.usingKeys = false;
    this.hint = -1;
    this.feedback.setText("Start with the biggest numbers: they leave the fewest choices.");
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
    else if (key === "x") this.press(this.cursor, this.marks[this.cursor] === 2 ? 0 : 2);
    else if (key === "r") this.reset();
    else if (key === "h") this.showHint();
  }

  private filled(): boolean[] {
    return this.marks.map(v => v === 1);
  }

  private linesDone(): number {
    const { n, rows, cols } = this.puzzle;
    const cells = this.filled();
    return rows.filter((clue, r) => same(clue, runs(rowOf(cells, n, r)))).length + cols.filter((clue, c) => same(clue, runs(colOf(cells, n, c)))).length;
  }

  private press(i: number, value = (this.marks[i] + 1) % 3): void {
    if (!this.playing) return;
    this.marks[i] = value;
    this.hint = -1;
    gameAudio.playNote([330, 494, 392][value]);
    this.afterChange();
  }

  private afterChange(): void {
    const { n, name } = this.puzzle;
    const done = this.linesDone();
    this.draw();
    if (done === n * 2) {
      gameAudio.coin();
      this.finishMission(`It is ${name}! Every row and column matches its numbers.`);
      this.draw();
    } else this.feedback.setText(`${done} of ${n * 2} rows and columns match their numbers.`);
  }

  private reset(): void {
    if (!this.playing) return;
    this.marks.fill(0);
    this.hint = -1;
    this.draw();
    this.feedback.setText("Grid cleared.");
  }

  private showHint(): void {
    if (!this.playing) return;
    const wrong = this.marks.map((v, i) => ((v === 1) !== this.puzzle.cells[i] ? i : -1)).filter(i => i >= 0);
    if (!wrong.length) return;
    // Prefer a square that should be filled: it teaches more than a cross.
    const i = wrong.find(c => this.puzzle.cells[c]) ?? wrong[0];
    this.marks[i] = this.puzzle.cells[i] ? 1 : 2;
    this.hint = i;
    this.afterChange();
    if (this.playing) this.feedback.setText(this.puzzle.cells[i] ? "The ringed square is filled." : "The ringed square stays empty.");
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
    const { n, rows, cols } = this.puzzle;
    const cells = this.filled();
    const g = this.art();
    g.fillStyle(0x000000, 0.22).fillRoundedRect(33, 98, 249, 346, 24);
    g.fillStyle(0xfbeee6).fillRoundedRect(33, 92, 249, 346, 24);
    this.label(157, 121, "How to play", 25, INK);
    this.label(157, 204, "\"3 1\" means a run of 3\nfilled squares, a gap,\nthen 1 more.\nTap once to fill, twice\nfor a cross (empty).", 17, INK);
    g.fillStyle(0x8a4a6f).fillRoundedRect(49, 272, 217, 58, 14);
    this.label(157, 290, `Lines matched  ${this.linesDone()} / ${n * 2}`, 19);
    this.label(157, 314, `${n} x ${n} picture`, 16, "#ffd6a5");
    this.button(100, 388, 104, "Reset", 0x9a5a7a, () => this.reset());
    this.button(214, 388, 104, "Hint", 0x2f7f72, () => this.showHint());

    const font = n <= 5 ? 21 : 16;
    const clueW = Math.max(...rows.map(c => c.length)) * (font * 0.95) + 12;
    const clueH = Math.max(...cols.map(c => c.length)) * (font + 1) + 8;
    const size = Math.min(62, Math.floor((366 - clueH) / n));
    const left = 617 - (n * size + clueW) / 2 + clueW, top = 274 - (n * size + clueH) / 2 + clueH;
    g.fillStyle(0x000000, 0.25).fillRoundedRect(left - 8, top - 2, n * size + 16, n * size + 16, 18);
    g.fillStyle(0xb98aa8).fillRoundedRect(left - 8, top - 8, n * size + 16, n * size + 16, 18);
    for (let k = 0; k < n; k++) {
      // Soft bands behind the clues make it easy to follow a line across.
      if (k % 2 === 0) {
        g.fillStyle(0xffffff, 0.07).fillRoundedRect(left - clueW - 6, top + k * size + 3, clueW, size - 6, 8);
        g.fillRoundedRect(left + k * size + 3, top - clueH - 6, size - 6, clueH, 8);
      }
      const rowDone = same(rows[k], runs(rowOf(cells, n, k))), colDone = same(cols[k], runs(colOf(cells, n, k)));
      this.label(left - 14, top + (k + 0.5) * size, rows[k].join(" "), font, rowDone ? "#9be3b0" : "#ffffff").setOrigin(1, 0.5);
      this.label(left + (k + 0.5) * size, top - 12, cols[k].join("\n"), font, colDone ? "#9be3b0" : "#ffffff").setOrigin(0.5, 1).setLineSpacing(n <= 5 ? -7 : -5);
    }
    this.marks.forEach((mark, i) => {
      const x = left + ((i % n) + 0.5) * size, y = top + (Math.floor(i / n) + 0.5) * size;
      const r = size / 2 - 2.5;
      g.fillStyle(mark === 1 ? 0x3a1d3d : 0xfdf3ea).fillRoundedRect(x - r, y - r, r * 2, r * 2, 8);
      if (mark === 1) g.fillStyle(0x6b3f68).fillRoundedRect(x - r + 4, y - r + 4, r * 2 - 8, 5, 2.5);
      if (mark === 2) {
        const d = r * 0.42;
        g.lineStyle(4, 0xc28aa6).lineBetween(x - d, y - d, x + d, y + d).lineBetween(x - d, y + d, x + d, y - d);
      }
      if (this.hint === i) g.lineStyle(4, 0xf5a524).strokeCircle(x, y, r - 4);
      if (this.usingKeys && this.cursor === i) g.lineStyle(4, 0x22d3ee).strokeRoundedRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2, 8);
      const zone = this.add.zone(x, y, size, size).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => {
        this.usingKeys = false;
        this.cursor = i;
        this.press(i);
      });
      this.board.add(zone);
    });
    if (this.playing) this.label(617, 474, "Keys:  arrows move  ·  Space fills  ·  X crosses  ·  R reset  ·  H hint", 15, "#f3dbe8");
  }
}
