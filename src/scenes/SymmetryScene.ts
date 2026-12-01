import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { judge, makeMirror, side, type MirrorTask } from "../games/labs/symmetry";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const TILES = [0, 0x2fbfae, 0xf5b83d], SHINE = [0, 0x8ef0e2, 0xffe29a], NAMES = ["", "teal", "gold"];
const MX = 480, MY = 277;
const MIRRORS = { v: "an upright mirror", h: "a flat mirror", d: "a diagonal mirror", a: "a diagonal mirror" };

export class SymmetryScene extends WorkshopScene {
  private task!: MirrorTask;
  private grid: number[] = [];
  private marks = new Set<number>();
  private cursor = 0;
  private keys = false;
  /** Tap zone and buttons live for the whole mission, so quick taps are never dropped by a redraw. */
  private keep: (Phaser.GameObjects.Zone | Phaser.GameObjects.Container)[] = [];

  constructor() {
    super("Symmetry", "Mirror Mosaic", "Half of the mosaic is laid. Paint its reflection on the other side of the mirror.\nEach tile sits exactly as far from the mirror as its twin.",
      [0x93404f, 0x351630, 0x5fd3c4], "Mosaic master!");
  }

  protected startMission(): void {
    this.task = makeMirror(this.tier, this.round, Math.random);
    this.grid = [...this.task.given];
    this.marks = new Set();
    this.cursor = this.grid.findIndex((_, i) => side(i, this.task) === 1);
    const n = this.task.n, { cell, left, top } = this.layout();
    const zone = this.add.zone(MX, MY, n * cell, n * cell).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const cx = Phaser.Math.Clamp(Math.floor((p.worldX - left) / cell), 0, n - 1), cy = Phaser.Math.Clamp(Math.floor((p.worldY - top) / cell), 0, n - 1);
      this.paint(cy * n + cx);
    });
    this.keep = [
      zone,
      makeButton(this, 822, 240, 170, 64, "Check", 0x1f8a4c, () => this.check(), 26).container,
      makeButton(this, 822, 322, 170, 56, "Clear", 0x6b4a5c, () => this.clear(), 22).container,
    ];
    this.board.add(this.keep);
    this.draw();
    this.feedback.setText(this.task.colours === 2 ? "Tap a square: teal, then gold, then empty. Press Check when the reflection is done." : "Tap squares to lay tiles. Press Check when the reflection is done.");
  }

  protected keyPress(key: string): void {
    const n = this.task.n, x = this.cursor % n, y = Math.floor(this.cursor / n);
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    this.keys = true;
    if (step[key]) {
      this.cursor = Phaser.Math.Clamp(y + step[key][1], 0, n - 1) * n + Phaser.Math.Clamp(x + step[key][0], 0, n - 1);
      this.draw();
    } else if (key === " ") this.paint(this.cursor);
    else if (/^[0-2]$/.test(key) && Number(key) <= this.task.colours) this.paint(this.cursor, Number(key));
    else if (key === "Enter") this.check();
    else if (key === "Backspace") this.clear();
  }

  private paint(i: number, colour?: number): void {
    if (!this.playing) return;
    this.cursor = i;
    const where = side(i, this.task);
    if (where === 0) this.feedback.setText("That square is on the mirror line itself: it stays empty.");
    else if (where < 0) this.feedback.setText("That side is already laid. Paint the empty side of the mirror.");
    else {
      this.grid[i] = colour ?? (this.grid[i] + 1) % (this.task.colours + 1);
      this.marks.clear();
      gameAudio.playNote([294, 392, 494][this.grid[i]]);
    }
    this.draw();
  }

  private clear(): void {
    if (!this.playing) return;
    this.grid = [...this.task.given];
    this.marks.clear();
    this.feedback.setText("Cleared your side. Start again.");
    this.draw();
  }

  private check(): void {
    if (!this.playing) return;
    const t = this.task, { wrong, missing } = judge(this.grid, t);
    this.marks = new Set(wrong);
    if (!wrong.length && !missing) {
      gameAudio.coin();
      this.finishMission(`A perfect reflection in ${MIRRORS[t.axis]}! ${t.axis === "v" || t.axis === "h"
        ? "Every tile is the same number of squares from the mirror as its twin."
        : "Across a diagonal mirror, a tile's row and column swap places."}`);
    } else {
      const parts = [wrong.length ? `${wrong.length} tile${wrong.length > 1 ? "s are" : " is"} wrong (crossed)` : "", missing ? `${missing} still to lay` : ""].filter(Boolean);
      this.feedback.setText(`${parts.join(" and ")}. ${t.axis === "v" ? "Count squares from the mirror: 1 away on the left means 1 away on the right."
        : t.axis === "h" ? "Count squares from the mirror: 2 above means 2 below, in the same column."
          : "Draw a straight path from the tile to the mirror, then go the same distance beyond it."}`);
    }
    this.draw();
  }

  private layout(): { cell: number; left: number; top: number } {
    const n = this.task.n, cell = Math.min(84, Math.floor(360 / n));
    return { cell, left: MX - n * cell / 2, top: MY - n * cell / 2 };
  }

  private draw(): void {
    this.board.each((o: Phaser.GameObjects.GameObject) => { if (!(this.keep as Phaser.GameObjects.GameObject[]).includes(o)) o.destroy(); });
    const t = this.task, n = t.n, g = this.art();
    const { cell, left, top } = this.layout(), size = n * cell;
    g.fillStyle(0x2a1226, 0.8).fillRoundedRect(28, 84, 904, 386, 26);
    g.fillStyle(0x5b2c3f).fillRoundedRect(left - 14, top - 14, size + 28, size + 28, 14);
    this.grid.forEach((v, i) => {
      const x = left + (i % n) * cell, y = top + Math.floor(i / n) * cell, where = side(i, t);
      g.fillStyle(where === 0 ? 0x86707a : where < 0 ? 0xcdb89d : 0xf6ead6).fillRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
      if (v) {
        g.fillStyle(TILES[v]).fillRoundedRect(x + 4, y + 4, cell - 8, cell - 8, 7);
        g.fillStyle(SHINE[v]).fillTriangle(x + 8, y + 8, x + cell * 0.55, y + 8, x + 8, y + cell * 0.55);
      }
      if (this.marks.has(i)) {
        g.lineStyle(5, 0x8f1d1d).lineBetween(x + 12, y + 12, x + cell - 12, y + cell - 12).lineBetween(x + cell - 12, y + 12, x + 12, y + cell - 12);
      }
    });
    // The mirror: a soft glow under a bright line.
    const ends: Record<string, number[]> = {
      v: [MX, top - 20, MX, top + size + 20], h: [left - 20, MY, left + size + 20, MY],
      d: [left - 12, top - 12, left + size + 12, top + size + 12], a: [left + size + 12, top - 12, left - 12, top + size + 12],
    };
    const [x1, y1, x2, y2] = ends[t.axis];
    g.lineStyle(12, 0x9ff5ff, 0.3).lineBetween(x1, y1, x2, y2);
    g.lineStyle(4, 0xe8fdff).lineBetween(x1, y1, x2, y2);
    if (this.keys && this.playing) {
      g.lineStyle(4, 0xff5fa2).strokeRoundedRect(left + (this.cursor % n) * cell + 4, top + Math.floor(this.cursor / n) * cell + 4, cell - 8, cell - 8, 7);
    }

    this.handMirror(g, 138, 170);
    this.label(138, 268, "MIRROR", 16, "#9ff5ff");
    this.label(138, 298, { v: "upright", h: "flat", d: "diagonal", a: "diagonal" }[t.axis], 23);
    this.label(138, 352, "TILES", 16, "#9ff5ff");
    for (let c = 1; c <= t.colours; c++) {
      const x = 138 + (c - (t.colours + 1) / 2) * 76;
      g.fillStyle(TILES[c]).fillRoundedRect(x - 20, 372, 40, 40, 7);
      g.fillStyle(SHINE[c]).fillTriangle(x - 16, 376, x + 2, 376, x - 16, 394);
      this.label(x, 428, NAMES[c], 16);
    }

    this.keep.forEach(o => this.board.bringToTop(o.setVisible(this.playing)));
  }

  private handMirror(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(0xc98b3a).fillRoundedRect(x - 8, y + 34, 16, 46, 7);
    g.fillStyle(0xe2a84f).fillEllipse(x, y, 84, 96);
    g.fillStyle(0xbdefff).fillEllipse(x, y, 66, 78);
    g.fillStyle(0xffffff, 0.75).fillEllipse(x - 12, y - 16, 16, 28);
  }
}
