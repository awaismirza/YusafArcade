import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { cratesDone, DIRS, makeCrates, moveKeeper, stepFrom, type CrateLevel, type Dir } from "../games/labs/crates";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#2f3d2c";
const KEYS: Record<string, Dir> = { ArrowUp: "U", ArrowDown: "D", ArrowLeft: "L", ArrowRight: "R", w: "U", s: "D", a: "L", d: "R" };

export class CratesScene extends WorkshopScene {
  private level!: CrateLevel;
  private crates: number[] = [];
  private keeper = 0;
  private facing: Dir = "D";
  private pushes = 0;
  private steps = 0;
  private history: { crates: number[]; keeper: number; pushes: number }[] = [];
  private floor = new Set<number>();

  constructor() {
    super("Crates", "Crate Shift", "Push every crate onto a glowing pad. You can push one crate at a time, and never pull.\nSwipe, tap the arrows, or use the arrow keys. Plan ahead: a crate in a corner is stuck!",
      [0x4d7a63, 0x1f3d33, 0xf3c969], "Warehouse sorted!");
  }

  protected startMission(): void {
    this.level = makeCrates(this.tier, this.round);
    // Floor is everything the keeper could ever walk on, so the outside of the room stays blank.
    this.floor = new Set([this.level.keeper]);
    for (const cell of this.floor) {
      for (const d of Object.keys(DIRS) as Dir[]) {
        const to = stepFrom(this.level, cell, d);
        if (to >= 0 && !this.level.walls[to]) this.floor.add(to);
      }
    }
    this.restart();
    this.feedback.setText("Walk behind a crate and push it onto a pad.");
  }

  private restart(): void {
    this.crates = [...this.level.crates];
    this.keeper = this.level.keeper;
    this.facing = "D";
    this.pushes = 0;
    this.steps = 0;
    this.history = [];
    this.draw();
  }

  protected keyPress(key: string): void {
    const dir = KEYS[key.length === 1 ? key.toLowerCase() : key];
    if (dir) this.move(dir);
    else if (key === "u" || key === "z" || key === "Backspace") this.undo();
    else if (key === "r") this.reset();
  }

  private move(dir: Dir): void {
    if (!this.playing) return;
    this.facing = dir;
    const moved = moveKeeper(this.level, this.crates, this.keeper, dir);
    if (!moved) {
      this.draw();
      const ahead = stepFrom(this.level, this.keeper, dir);
      this.feedback.setText(this.crates.includes(ahead) ? "That crate is blocked. You can only push one crate into an empty space." : "A wall is in the way.");
      return;
    }
    this.history.push({ crates: this.crates, keeper: this.keeper, pushes: this.pushes });
    this.crates = moved.crates;
    this.keeper = moved.keeper;
    this.steps++;
    if (moved.pushed) {
      this.pushes++;
      gameAudio.playNote(this.level.pads[stepFrom(this.level, moved.keeper, dir)] ? 587 : 294);
    }
    this.draw();
    const { best, pads, walls } = this.level;
    if (cratesDone(this.level, this.crates)) {
      gameAudio.coin();
      this.finishMission(this.pushes <= best ? `Perfect! Solved in ${this.pushes} pushes, the fewest possible.` : `Solved in ${this.pushes} pushes. The fewest possible is ${best}.`);
      this.draw();
      return;
    }
    const blocked = (cell: number): boolean => cell < 0 || walls[cell];
    const cornered = this.crates.some(c => !pads[c]
      && (blocked(stepFrom(this.level, c, "U")) || blocked(stepFrom(this.level, c, "D")))
      && (blocked(stepFrom(this.level, c, "L")) || blocked(stepFrom(this.level, c, "R"))));
    const home = this.crates.filter(c => pads[c]).length;
    if (cornered) this.feedback.setText("A crate is stuck in a corner. Press Undo to take the push back.");
    else if (moved.pushed) this.feedback.setText(`${home} of ${this.crates.length} crates are on pads.`);
  }

  private undo(): void {
    const last = this.playing && this.history.pop();
    if (!last) return;
    ({ crates: this.crates, keeper: this.keeper, pushes: this.pushes } = last);
    this.steps--;
    this.feedback.setText("Took back one step.");
    this.draw();
  }

  private reset(): void {
    if (!this.playing) return;
    this.restart();
    this.feedback.setText("Back to the start.");
  }

  private button(x: number, y: number, w: number, h: number, text: string, color: number, onTap: () => void, size = 20): void {
    const g = this.art();
    g.fillStyle(0x000000, 0.2).fillRoundedRect(x - w / 2, y - h / 2 + 4, w, h, 14);
    g.fillStyle(color).fillRoundedRect(x - w / 2, y - h / 2, w, h, 14);
    if (text) this.label(x, y, text, size);
    const zone = this.add.zone(x, y, w + 4, h + 4).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", onTap);
    this.board.add(zone);
  }

  private draw(): void {
    this.board.removeAll(true);
    const { w, h, walls, pads, best } = this.level;
    const g = this.art();
    g.fillStyle(0x000000, 0.22).fillRoundedRect(33, 98, 249, 346, 24);
    g.fillStyle(0xf3eedc).fillRoundedRect(33, 92, 249, 346, 24);
    this.label(157, 121, "How to play", 25, INK);
    this.label(157, 196, "Push each crate onto a\nred pad. You can push\nonly one crate, and\nyou cannot pull.", 18, INK);
    g.fillStyle(0x4d7a63).fillRoundedRect(49, 250, 217, 80, 14);
    this.label(157, 268, `Pushes  ${this.pushes}`, 21);
    this.label(157, 293, `Fewest possible  ${best}`, 17, "#ffe3a6");
    this.label(157, 315, `Steps walked  ${this.steps}`, 15, "#dcebdc");
    this.button(100, 388, 104, 48, "Undo", 0x6c5fb5, () => this.undo());
    this.button(214, 388, 104, 48, "Reset", 0x9a5a7a, () => this.reset());

    const size = Math.min(58, Math.floor(368 / h), Math.floor(468 / w));
    const left = 537 - (w * size) / 2, top = 272 - (h * size) / 2;
    const cx = (i: number): number => left + ((i % w) + 0.5) * size, cy = (i: number): number => top + (Math.floor(i / w) + 0.5) * size;
    const u = size / 50;
    // Only walls that touch the room are drawn, so the outside stays clean.
    const nearFloor = (i: number): boolean => [...this.floor].some(f => Math.abs((f % w) - (i % w)) <= 1 && Math.abs(Math.floor(f / w) - Math.floor(i / w)) <= 1);
    walls.forEach((wall, i) => {
      const x = cx(i), y = cy(i), r = size / 2;
      if (this.floor.has(i)) {
        g.fillStyle(0xeadfc6).fillRect(x - r, y - r, size, size);
        g.fillStyle(0xf4ecd9).fillRoundedRect(x - r + 2, y - r + 2, size - 4, size - 4, 7);
        if (pads[i]) {
          g.fillStyle(0xf28b7d, 0.35).fillCircle(x, y, 17 * u);
          g.fillStyle(0xe2604f).fillCircle(x, y, 9 * u);
        }
      } else if (wall && nearFloor(i)) {
        g.fillStyle(0x24463a).fillRoundedRect(x - r, y - r + 3, size, size, 9);
        g.fillStyle(0x5d8f76).fillRoundedRect(x - r, y - r, size, size - 4, 9);
        g.fillStyle(0x74a88d).fillRoundedRect(x - r + 5, y - r + 4, size - 10, 7 * u, 3);
      }
    });
    this.crates.forEach(c => {
      const x = cx(c), y = cy(c), r = 20 * u, home = pads[c];
      g.fillStyle(0x000000, 0.22).fillRoundedRect(x - r, y - r + 4, r * 2, r * 2, 8);
      g.fillStyle(home ? 0x3f9a63 : 0xa86a32).fillRoundedRect(x - r, y - r, r * 2, r * 2, 8);
      g.fillStyle(home ? 0x8fdca6 : 0xe5b06a).fillRoundedRect(x - r + 4 * u, y - r + 4 * u, r * 2 - 8 * u, r * 2 - 8 * u, 5);
      g.lineStyle(4 * u, home ? 0x3f9a63 : 0xa86a32);
      if (home) g.beginPath().moveTo(x - 9 * u, y).lineTo(x - 2 * u, y + 7 * u).lineTo(x + 10 * u, y - 8 * u).strokePath();
      else g.lineBetween(x - 11 * u, y - 11 * u, x + 11 * u, y + 11 * u).lineBetween(x - 11 * u, y + 11 * u, x + 11 * u, y - 11 * u);
    });
    {
      const x = cx(this.keeper), y = cy(this.keeper);
      const [dx, dy] = DIRS[this.facing];
      g.fillStyle(0x000000, 0.2).fillEllipse(x, y + 17 * u, 30 * u, 9 * u);
      g.fillStyle(0x3b74c4).fillCircle(x, y, 18 * u);
      g.fillStyle(0x6fa5ea).fillCircle(x - 4 * u, y - 5 * u, 11 * u);
      g.fillStyle(0xffffff).fillCircle(x - 6 * u + dx * 6 * u, y - 2 * u + dy * 6 * u, 5 * u).fillCircle(x + 6 * u + dx * 6 * u, y - 2 * u + dy * 6 * u, 5 * u);
      g.fillStyle(0x1b2a44).fillCircle(x - 6 * u + dx * 8 * u, y - 2 * u + dy * 8 * u, 2.4 * u).fillCircle(x + 6 * u + dx * 8 * u, y - 2 * u + dy * 8 * u, 2.4 * u);
    }
    // Swipe anywhere on the room, or tap a square to step toward it.
    const zone = this.add.zone(537, 272, w * size, h * size).setInteractive();
    zone.on("pointerdown", (down: Phaser.Input.Pointer) => {
      const sx = down.x, sy = down.y;
      this.input.once("pointerup", (up: Phaser.Input.Pointer) => {
        let dx = up.x - sx, dy = up.y - sy;
        if (Math.hypot(dx, dy) < 24) {
          dx = Math.floor((up.x - left) / size) - (this.keeper % w);
          dy = Math.floor((up.y - top) / size) - Math.floor(this.keeper / w);
        }
        if (dx || dy) this.move(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U");
      });
    });
    this.board.add(zone);

    // D-pad.
    const px = 866, py = 286, pitch = 58;
    g.fillStyle(0x000000, 0.18).fillCircle(px, py + 4, 96);
    g.fillStyle(0x2b5244).fillCircle(px, py, 96);
    (Object.keys(DIRS) as Dir[]).forEach(d => {
      const [dx, dy] = DIRS[d];
      const x = px + dx * pitch, y = py + dy * pitch;
      this.button(x, y, 54, 54, "", 0xf3c969, () => this.move(d));
      const a = this.art();
      a.fillStyle(0x3a2f12).fillTriangle(x - dx * 9 - dy * 12, y - dy * 9 - dx * 12, x - dx * 9 + dy * 12, y - dy * 9 + dx * 12, x + dx * 13, y + dy * 13);
    });
    this.label(866, 408, "Move", 17, "#dcebdc");
    if (this.playing) this.label(537, 474, "Keys:  arrows or WASD move  ·  U undo  ·  R reset", 15, "#dcebdc");
  }
}
