import Phaser from "phaser";
import { candidates, sudokuBoard } from "../games/puzzles/sudoku";
import { setGradientBackground } from "../ui/background";
import { addChip, Chip } from "../ui/chips";
import { PALETTES } from "../ui/palettes";
import { RoundTile } from "../ui/roundTile";
import { GAME_WIDTH } from "../config";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { addMenuButton, FONT, makeButton, pollEndTaps, resetTaps, showGameOver, showLevelPicker } from "../ui/arcadeKit";

export class SudokuScene extends Phaser.Scene {
  private n = 4;
  private stage = 1;
  private tier: 0 | 1 = 0;
  private clue!: Phaser.GameObjects.Text;
  private br = 2; // box rows
  private bc = 2; // box cols
  private cs = 84;
  private left = 0;
  private top = 0;
  private cur: number[][] = [];
  private given: boolean[][] = [];
  private sel: [number, number] | null = null;
  private cellRects: RoundTile[][] = [];
  private cellTexts: Phaser.GameObjects.Text[][] = [];
  private startTime = 0;
  private dead = false;
  private lockUntil = 0;
  private info!: Chip;
  private hint!: Phaser.GameObjects.Text;
  private hideMenu!: () => void;

  constructor() {
    super({ key: "Sudoku" });
  }

  init(data?: { stage?: number; tier?: 0 | 1 }): void {
    this.stage = data?.stage ?? 1;
    this.tier = data?.tier ?? 0;
    this.sys.settings.data = {}; // A later menu visit starts a new campaign.
    this.cur = [];
    this.given = [];
    this.sel = null;
    this.cellRects = [];
    this.cellTexts = [];
    this.dead = false;
    this.lockUntil = 0;
    resetTaps();
  }

  create(): void {
    setTouchChrome("hidden");
    setGradientBackground(this, PALETTES.sudoku);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      gameAudio.stopMusic();
      setTouchChrome("hidden");
    });

    this.info = addChip(this, GAME_WIDTH / 2, 34, { icon: "⏱", width: 130 });
    this.info.setText("0s");
    this.hint = this.add.text(GAME_WIDTH / 2, 70, "", { fontFamily: FONT, fontSize: "19px", color: "#bfdbfe" }).setOrigin(0.5);

    this.hideMenu = addMenuButton(this, () => {
      this.scene.start("Menu");
    });

    this.input.keyboard!.on("keydown", (e: KeyboardEvent) => {
      if (this.dead || this.cur.length === 0) return;
      if (/^[1-9]$/.test(e.key)) this.setValue(Number(e.key));
      else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") this.setValue(0);
    });

    const begin = (tier: 0 | 1): void => {
      this.tier = tier;
      this.n = tier === 0 ? 4 : 6;
      this.bc = this.n / 2;
      this.cs = tier === 0 ? 84 : 73;
      gameAudio.unlock();
      gameAudio.startMusic();
      this.hint.setText(`Board ${this.stage}/6 · Use 1 to ${this.n} once in each row, column and box`);
      this.startTime = this.time.now;
      this.build();
    };
    if (this.stage > 1) begin(this.tier);
    else showLevelPicker(this, "Mini Sudoku 🔢", "Solve six boards with fewer clues each time.\nEasy uses 4×4 grids. Challenge uses 6×6 grids.", begin);
  }

  private build(): void {
    const n = this.n;
    this.cur = sudokuBoard(n, this.stage, Math.random);
    this.given = this.cur.map(row => row.map(Boolean));
    const total = n * this.cs;
    this.left = 330 - total / 2;
    this.top = 305 - total / 2;

    for (let r = 0; r < n; r++) {
      this.cellRects.push([]);
      this.cellTexts.push([]);
      for (let c = 0; c < n; c++) {
        const x = this.left + c * this.cs + this.cs / 2;
        const y = this.top + r * this.cs + this.cs / 2;
        const rect = new RoundTile(this, x, y, this.cs - 3, this.cs - 3, 0xffffff, { raised: false, radius: 10 }).setInteractive({ useHandCursor: true });
        rect.on("pointerdown", () => {
          if (this.given[r][c] || this.dead) return;
          this.sel = [r, c];
          this.clue.setText("");
          this.refresh();
        });
        const text = this.add
          .text(x, y, "", { fontFamily: FONT, fontSize: `${Math.round(this.cs * 0.5)}px`, fontStyle: "700", color: "#0f172a" })
          .setOrigin(0.5);
        this.cellRects[r].push(rect);
        this.cellTexts[r].push(text);
      }
    }

    // thick box borders
    const g = this.add.graphics().setDepth(5);
    g.lineStyle(4, 0x0f172a, 1);
    for (let r = 0; r <= n; r += this.br) g.lineBetween(this.left, this.top + r * this.cs, this.left + total, this.top + r * this.cs);
    for (let c = 0; c <= n; c += this.bc) g.lineBetween(this.left + c * this.cs, this.top, this.left + c * this.cs, this.top + total);

    // number pad
    for (let i = 0; i <= n; i++) {
      const x = 700 + (i % 3) * 82;
      const y = 155 + Math.floor(i / 3) * 78;
      const label = i === n ? "⌫" : String(i + 1);
      makeButton(this, x, y, 72, 66, label, i === n ? 0x64748b : 0x2563eb, () => this.setValue(i === n ? 0 : i + 1), 32);
    }
    this.clue = this.add.text(782, 458, "", {fontFamily: FONT, fontSize: "21px", color: "#fef3c7", align: "center", wordWrap: {width: 320}}).setOrigin(0.5);
    makeButton(this, 782, 386, 225, 62, "Cell clue", 0x0369a1, () => {
      if (this.dead) return;
      if (!this.sel) {
        this.clue.setText("Choose an empty cell first.");
        return;
      }
      const [r, c] = this.sel;
      const grid = this.cur.map(row => [...row]);
      grid[r][c] = 0;
      const options = candidates(grid, r, c);
      this.clue.setText(options.length ? `Fits this row, column and box: ${options.join(", ")}` : "Check the numbers around this cell.");
    });
    this.refresh();
  }

  private conflicts(): boolean[][] {
    const n = this.n;
    const bad: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = this.cur[r][c];
        if (v === 0) continue;
        for (let i = 0; i < n; i++) {
          if (i !== c && this.cur[r][i] === v) bad[r][c] = true;
          if (i !== r && this.cur[i][c] === v) bad[r][c] = true;
        }
        const r0 = Math.floor(r / this.br) * this.br;
        const c0 = Math.floor(c / this.bc) * this.bc;
        for (let i = 0; i < this.br; i++) {
          for (let j = 0; j < this.bc; j++) {
            if ((r0 + i !== r || c0 + j !== c) && this.cur[r0 + i][c0 + j] === v) bad[r][c] = true;
          }
        }
      }
    }
    return bad;
  }

  private refresh(): void {
    const bad = this.conflicts();
    for (let r = 0; r < this.n; r++) {
      for (let c = 0; c < this.n; c++) {
        const v = this.cur[r][c];
        const selected = this.sel && this.sel[0] === r && this.sel[1] === c;
        this.cellTexts[r][c].setText(v === 0 ? "" : String(v));
        this.cellTexts[r][c].setColor(bad[r][c] ? "#dc2626" : this.given[r][c] ? "#0f172a" : "#2563eb");
        this.cellRects[r][c].setFillStyle(selected ? 0xfde047 : this.given[r][c] ? 0xe2e8f0 : 0xffffff);
      }
    }
  }

  private setValue(v: number): void {
    if (this.dead || !this.sel || v > this.n) return;
    const [r, c] = this.sel;
    if (this.given[r][c]) return;
    this.cur[r][c] = v;
    this.clue.setText("");
    gameAudio.jump();
    this.refresh();
    const bad = this.conflicts();
    const full = this.cur.every((row) => row.every((x) => x !== 0));
    if (full && !bad.some((row) => row.some(Boolean))) this.win();
  }

  private win(): void {
    this.dead = true;
    gameAudio.coin();
    gameAudio.stopMusic();
    this.lockUntil = this.time.now + 900;
    if (this.stage < 6) {
      this.hint.setText(`Board ${this.stage} solved! Your next board has fewer starting clues.`);
      makeButton(this, 782, 466, 230, 60, "Next board ▶", 0x16a34a, () => this.scene.restart({ stage: this.stage + 1, tier: this.tier }));
      return;
    }
    this.hideMenu();
    const secs = Math.floor((this.time.now - this.startTime) / 1000);
    this.time.delayedCall(450, () =>
      showGameOver(this, `Solved in ${secs} seconds`, () => this.scene.restart({ stage: 1 }), () => this.scene.start("Menu"), "Six boards solved! 🎉")
    );
  }

  update(time: number): void {
    if (this.dead) {
      if (time < this.lockUntil) return;
      const tap = pollEndTaps();
      if (tap === "restart") this.scene.restart({ stage: 1 });
      else if (tap === "menu") this.scene.start("Menu");
      return;
    }
    if (this.cur.length > 0) this.info.setText(`${Math.floor((time - this.startTime) / 1000)}s`);
  }
}
