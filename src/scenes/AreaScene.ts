import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { judge, makeArea, type AreaTask } from "../games/labs/area";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const INK = "#14305a";
const SHAPES = { rect: "A rectangle", any: "Any joined-up shape", notRect: "NOT a rectangle" };

export class AreaScene extends WorkshopScene {
  private task!: AreaTask;
  private cells = new Set<number>();
  private cursor = 0;
  private keys = false;
  /** Tap zone and buttons live for the whole mission, so quick taps are never dropped by a redraw. */
  private keep: (Phaser.GameObjects.Zone | Phaser.GameObjects.Container)[] = [];

  constructor() {
    super("Area", "Area Architect", "Tap squares to build a shape that matches the brief.\nArea counts the squares inside. Perimeter counts the edges around the outside.",
      [0x2a5fa8, 0x0f2747, 0xffb347], "Master builder!");
  }

  protected startMission(): void {
    this.task = makeArea(this.tier, this.round, Math.random);
    this.cells = new Set();
    this.cursor = 0;
    const t = this.task, { cell, left, top } = this.layout();
    const zone = this.add.zone(631, 277, t.cols * cell, t.rows * cell).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const cx = Phaser.Math.Clamp(Math.floor((p.worldX - left) / cell), 0, t.cols - 1), cy = Phaser.Math.Clamp(Math.floor((p.worldY - top) / cell), 0, t.rows - 1);
      this.toggle(cy * t.cols + cx);
    });
    this.keep = [
      zone,
      makeButton(this, 204, 372, 200, 54, "Check", 0x1f8a4c, () => this.check(), 25).container,
      makeButton(this, 204, 434, 200, 50, "Clear", 0x5b6b85, () => this.clear(), 22).container,
    ];
    this.board.add(this.keep);
    this.draw();
    this.feedback.setText("Tap squares to lay bricks, tap again to lift them. Then press Check.");
  }

  protected keyPress(key: string): void {
    const { cols, rows } = this.task, x = this.cursor % cols, y = Math.floor(this.cursor / cols);
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    this.keys = true;
    if (step[key]) {
      this.cursor = Phaser.Math.Clamp(y + step[key][1], 0, rows - 1) * cols + Phaser.Math.Clamp(x + step[key][0], 0, cols - 1);
      this.draw();
    } else if (key === " ") this.toggle(this.cursor);
    else if (key === "Enter") this.check();
    else if (key === "Backspace") this.clear();
  }

  private toggle(i: number): void {
    if (!this.playing) return;
    this.cursor = i;
    if (this.task.blocked.includes(i)) this.feedback.setText("That square is solid rock. Build around it.");
    else {
      if (!this.cells.delete(i)) this.cells.add(i);
      gameAudio.playNote(330 + this.cells.size * 12);
      this.feedback.setText(this.tier ? "Press Check to measure your shape." : `Your shape has ${this.cells.size} square${this.cells.size === 1 ? "" : "s"} so far.`);
    }
    this.draw();
  }

  private clear(): void {
    if (!this.playing) return;
    this.cells.clear();
    this.feedback.setText("Cleared. Start again.");
    this.draw();
  }

  private check(): void {
    if (!this.playing) return;
    const result = judge(this.cells, this.task);
    if (result.ok) {
      gameAudio.coin();
      this.finishMission(result.message);
    } else this.feedback.setText(result.message);
    this.draw();
  }

  private layout(): { cell: number; left: number; top: number } {
    const cell = this.task.cols === 6 ? 68 : 60;
    return { cell, left: 631 - this.task.cols * cell / 2, top: 277 - this.task.rows * cell / 2 };
  }

  private draw(): void {
    this.board.each((o: Phaser.GameObjects.GameObject) => { if (!(this.keep as Phaser.GameObjects.GameObject[]).includes(o)) o.destroy(); });
    const t = this.task, g = this.art();
    // The brief, on a clipboard.
    g.fillStyle(0x8b5a2b).fillRoundedRect(28, 84, 292, 386, 22);
    g.fillStyle(0xfdf8ea).fillRoundedRect(40, 100, 268, 238, 12);
    g.fillStyle(0x9aa4b5).fillRoundedRect(134, 88, 80, 22, 8);
    this.label(174, 128, "THE BRIEF", 17, "#8b5a2b");
    this.label(174, 160, SHAPES[t.shape], 22, t.shape === "notRect" ? "#b3261e" : INK);
    this.label(174, 204, `Area  ${t.area}`, 32, INK);
    this.label(174, 232, "squares inside", 15, "#5b6b85");
    if (t.perimeter !== null) {
      this.label(174, 272, `Perimeter  ${t.perimeter}`, 27, "#b8560f");
      this.label(174, 298, "edges around the outside", 15, "#5b6b85");
    } else this.label(174, 282, "Any perimeter will do", 17, "#5b6b85");
    if (t.blocked.length) this.label(174, 322, "Keep off the rocks", 15, "#5b6b85");

    const { cell, left, top } = this.layout(), w = t.cols * cell, h = t.rows * cell;
    g.fillStyle(0x0c2f66).fillRoundedRect(left - 14, top - 14, w + 28, h + 28, 16);
    for (let i = 0; i < t.cols * t.rows; i++) {
      const x = left + (i % t.cols) * cell, y = top + Math.floor(i / t.cols) * cell;
      g.fillStyle(0x1b4a94).fillRect(x + 1, y + 1, cell - 2, cell - 2);
      if (t.blocked.includes(i)) {
        g.fillStyle(0x6f7a86).fillRoundedRect(x + 7, y + 12, cell - 14, cell - 20, 16);
        g.fillStyle(0x97a3b0).fillRoundedRect(x + 13, y + 16, cell - 34, 12, 6);
      } else if (this.cells.has(i)) {
        g.fillStyle(0xd9741c).fillRect(x + 1, y + 1, cell - 2, cell - 2);
        g.fillStyle(0xffb347).fillRect(x + 4, y + 4, cell - 8, cell - 14);
        g.fillStyle(0xffd08a).fillRect(x + 8, y + 8, cell - 16, 6);
      }
    }
    // Outline the shape, so the perimeter can be counted edge by edge.
    g.lineStyle(5, this.playing ? 0xffffff : 0x7dffa5);
    for (const i of this.cells) {
      const cx = i % t.cols, cy = Math.floor(i / t.cols), x = left + cx * cell, y = top + cy * cell;
      if (cx === 0 || !this.cells.has(i - 1)) g.lineBetween(x, y, x, y + cell);
      if (cx === t.cols - 1 || !this.cells.has(i + 1)) g.lineBetween(x + cell, y, x + cell, y + cell);
      if (!this.cells.has(i - t.cols)) g.lineBetween(x, y, x + cell, y);
      if (!this.cells.has(i + t.cols)) g.lineBetween(x, y + cell, x + cell, y + cell);
    }
    if (this.keys && this.playing) {
      g.lineStyle(4, 0x7df3ff).strokeRoundedRect(left + (this.cursor % t.cols) * cell + 5, top + Math.floor(this.cursor / t.cols) * cell + 5, cell - 10, cell - 10, 8);
    }
    this.builder(g, 70, 430);

    this.keep.forEach(o => this.board.bringToTop(o.setVisible(this.playing)));
  }

  /** A small builder in a hard hat, standing by the buttons. */
  private builder(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(0x2a5fa8).fillRoundedRect(x - 17, y - 8, 34, 36, 8);
    g.fillStyle(0xf2c9a0).fillCircle(x, y - 24, 15);
    g.fillStyle(0xffc21a).fillRoundedRect(x - 19, y - 36, 38, 9, 4);
    g.slice(x, y - 31, 15, Math.PI, 0, false).fillPath();
    g.fillStyle(0x2b1d14).fillCircle(x - 5, y - 23, 2).fillCircle(x + 5, y - 23, 2);
    g.lineStyle(2, 0x2b1d14).beginPath().arc(x, y - 19, 5, 0.3, Math.PI - 0.3).strokePath();
  }
}
