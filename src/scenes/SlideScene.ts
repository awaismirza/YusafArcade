import Phaser from "phaser";
import { makeSlideBoard } from "../games/puzzles/slide";
import { setGradientBackground } from "../ui/background";
import { addChip, Chip } from "../ui/chips";
import { PALETTES } from "../ui/palettes";
import { RoundTile } from "../ui/roundTile";
import { GAME_WIDTH } from "../config";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { addMenuButton, FONT, makeButton, pollEndTaps, resetTaps, showGameOver, showLevelPicker } from "../ui/arcadeKit";

export class SlideScene extends Phaser.Scene {
  private n = 3;
  private stage = 1;
  private tier: 0 | 1 = 0;
  private goal: number[] = [];
  private trail: number[] = [];
  private size = 110;
  private grid: number[][] = [];
  private tiles = new Map<number, Phaser.GameObjects.Container>();
  private moves = 0;
  private startTime = 0;
  private started = false;
  private dead = false;
  private lockUntil = 0;
  private info!: Chip;
  private hint!: Phaser.GameObjects.Text;
  private hideMenu!: () => void;

  constructor() {
    super({ key: "Slide" });
  }

  init(data?: { stage?: number; tier?: 0 | 1 }): void {
    this.stage = data?.stage ?? 1;
    this.tier = data?.tier ?? 0;
    this.sys.settings.data = {}; // A later menu visit starts a new campaign.
    this.grid = [];
    this.tiles = new Map();
    this.moves = 0;
    this.started = false;
    this.dead = false;
    this.lockUntil = 0;
    resetTaps();
  }

  create(): void {
    setTouchChrome("hidden");
    setGradientBackground(this, PALETTES.slide);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTouchChrome("hidden"));

    this.info = addChip(this, GAME_WIDTH / 2, 34, { width: 240 });
    this.info.setText("Moves 0 · 0s");
    this.hint = this.add.text(GAME_WIDTH / 2, 76, "", { fontFamily: FONT, fontSize: "20px", color: "#fed7aa" }).setOrigin(0.5);

    this.hideMenu = addMenuButton(this, () => {
      this.scene.start("Menu");
    });

    this.input.keyboard!.on("keydown", (e: KeyboardEvent) => {
      if (this.dead || this.grid.length === 0) return;
      const [br, bc] = this.blank();
      if (e.key === "ArrowLeft") this.tryMoveCell(br, bc + 1);
      else if (e.key === "ArrowRight") this.tryMoveCell(br, bc - 1);
      else if (e.key === "ArrowUp") this.tryMoveCell(br + 1, bc);
      else if (e.key === "ArrowDown") this.tryMoveCell(br - 1, bc);
    });

    const begin = (tier: 0 | 1): void => {
      this.tier = tier;
      this.n = tier === 0 ? 3 : 4;
      this.size = tier === 0 ? 112 : 94;
      gameAudio.unlock();
      this.build();
    };
    if (this.stage > 1) begin(this.tier);
    else showLevelPicker(this, "Slide Puzzle 🧩", "Slide tiles to match six destination maps.\nEasy uses 3×3 boards. Challenge uses 4×4 boards.", begin);
  }

  private pos(r: number, c: number): { x: number; y: number } {
    const total = this.n * this.size;
    return { x: 330 - total / 2 + this.size / 2 + c * this.size, y: 305 - total / 2 + this.size / 2 + r * this.size };
  }

  private blank(): [number, number] {
    for (let r = 0; r < this.n; r++) for (let c = 0; c < this.n; c++) if (this.grid[r][c] === 0) return [r, c];
    return [0, 0];
  }

  private build(): void {
    const n = this.n;
    const board = makeSlideBoard(n, this.stage, Math.random);
    this.grid = Array.from({length: n}, (_, r) => board.tiles.slice(r * n, (r + 1) * n));
    this.goal = board.goal;
    this.trail = board.trail;
    this.hint.setText(`Board ${this.stage}/6 · ${board.name}`);
    this.add.text(740, 138, "Destination", { fontFamily: FONT, fontSize: "28px", color: "#ffedd5", fontStyle: "800" }).setOrigin(0.5);
    board.goal.forEach((v, i) => {
      const x = 740 + (i % n - (n - 1) / 2) * 42;
      const y = 245 + (Math.floor(i / n) - (n - 1) / 2) * 42;
      new RoundTile(this, x, y, 38, 38, v ? 0x14532d : 0x431407, {raised: false});
      this.add.text(x, y, v ? String(v) : "·", {fontFamily: FONT, fontSize: "22px", color: "#ffffff"}).setOrigin(0.5);
    });
    makeButton(this, 740, 374, 230, 58, "Route hint", 0x92400e, () => {
      if (this.dead) return;
      this.hint.setText(`Slide ${this.trail.at(-1)} toward the empty space`);
    });

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = this.grid[r][c];
        if (v === 0) continue;
        const { x, y } = this.pos(r, c);
        const rect = new RoundTile(this, 0, 0, this.size - 8, this.size - 8, 0xf59e0b).setInteractive({ useHandCursor: true });
        const text = this.add
          .text(0, 0, String(v), { fontFamily: FONT, fontSize: `${Math.round(this.size * 0.42)}px`, color: "#451a03", fontStyle: "700" })
          .setOrigin(0.5);
        const box = this.add.container(x, y, [rect, text]).setDepth(10);
        rect.on("pointerdown", () => {
          const [tr, tc] = this.find(v);
          this.tryMoveCell(tr, tc);
        });
        this.tiles.set(v, box);
      }
    }
    this.refreshColors();
  }

  private find(v: number): [number, number] {
    for (let r = 0; r < this.n; r++) for (let c = 0; c < this.n; c++) if (this.grid[r][c] === v) return [r, c];
    return [0, 0];
  }

  private isSolved(): boolean {
    const n = this.n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const expected = this.goal[r * n + c];
        if (this.grid[r][c] !== expected) return false;
      }
    }
    return true;
  }

  /** Tiles that are in the right place turn green. */
  private refreshColors(): void {
    this.tiles.forEach((box, v) => {
      const [r, c] = this.find(v);
      const right = v === this.goal[r * this.n + c];
      (box.list[0] as RoundTile).setFillStyle(right ? 0x4ade80 : 0xf59e0b);
    });
  }

  private tryMoveCell(r: number, c: number): void {
    if (this.dead || r < 0 || c < 0 || r >= this.n || c >= this.n) return;
    const [br, bc] = this.blank();
    if (Math.abs(r - br) + Math.abs(c - bc) !== 1) return;
    const v = this.grid[r][c];
    this.grid[br][bc] = v;
    this.grid[r][c] = 0;
    if (!this.started) {
      this.started = true;
      this.startTime = this.time.now;
    }
    if (this.trail.at(-1) === v) this.trail.pop();
    else this.trail.push(v);
    this.hint.setText(`Board ${this.stage}/6 · Match the destination map`);
    this.moves += 1;
    gameAudio.jump();
    const target = this.pos(br, bc);
    const box = this.tiles.get(v);
    if (box) {
      this.tweens.killTweensOf(box);
      this.tweens.add({ targets: box, x: target.x, y: target.y, duration: 90 });
    }
    this.refreshColors();
    if (this.isSolved()) this.win();
  }

  private win(): void {
    this.dead = true;
    gameAudio.coin();
    this.lockUntil = this.time.now + 700;
    if (this.stage < 6) {
      this.hint.setText(`Board ${this.stage} solved in ${this.moves} moves!`);
      makeButton(this, 740, 462, 230, 58, "Next board ▶", 0x16a34a, () => this.scene.restart({ stage: this.stage + 1, tier: this.tier }));
      return;
    }
    this.hideMenu();
    const secs = Math.floor((this.time.now - this.startTime) / 1000);
    this.time.delayedCall(450, () =>
      showGameOver(this, `Solved in ${this.moves} moves · ${secs}s`, () => this.scene.restart({ stage: 1 }), () => this.scene.start("Menu"), "Six maps solved! 🎉")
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
    if (this.started) this.info.setText(`Moves ${this.moves} · ${Math.floor((time - this.startTime) / 1000)}s`);
  }
}
