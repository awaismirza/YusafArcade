import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { HOLE, makeFrost, ROCK, slide, SNOW, type Frost, type FrostState } from "../games/labs/frost";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const INK = "#1d3b5c";

export class FrostScene extends WorkshopScene {
  private puzzle!: Frost;
  private state: FrostState = { pos: 0, hasKey: false };
  private history: FrostState[] = [];
  private sliding = false;
  private penguin!: Phaser.GameObjects.Container;
  private cell = 54;
  private left = 0;
  private top = 0;

  constructor() {
    super("Frost", "Frost Glide", "The ice is slippery! The penguin slides until a rock or wall stops it.\nPlan your slides to reach the fish.",
      [0x58b4e6, 0x1f5c9c, 0xffffff], "Fish for dinner!");
  }

  protected startMission(): void {
    this.puzzle = makeFrost(this.tier, this.round, Math.random);
    this.restart();
    this.feedback.setText("Swipe, or tap beside the penguin, to slide that way.");
  }

  private restart(): void {
    this.state = { pos: this.puzzle.start, hasKey: false };
    this.history = [];
    this.sliding = false;
    this.draw();
  }

  protected keyPress(key: string): void {
    const dir = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(key);
    if (dir >= 0) this.go(dir);
    else if (key === "u" || key === "U" || key === "Backspace") this.undo();
    else if (key === "r" || key === "R") this.reset();
  }

  private undo(): void {
    const back = this.history.pop();
    if (!back || this.sliding || !this.playing) return;
    this.state = back;
    this.draw();
    this.feedback.setText("Went back one slide.");
  }

  private reset(): void {
    if (this.sliding || !this.playing) return;
    this.restart();
    this.feedback.setText("Back at the start. Think where each slide will stop.");
  }

  private centre(cell: number): [number, number] {
    return [this.left + (cell % this.puzzle.cols + 0.5) * this.cell, this.top + (Math.floor(cell / this.puzzle.cols) + 0.5) * this.cell];
  }

  private go(dir: number): void {
    if (this.sliding || !this.playing) return;
    const result = slide(this.puzzle, this.state, dir);
    if (!result.moved) {
      this.feedback.setText("Something is in the way on that side. Try another direction.");
      return;
    }
    this.sliding = true;
    gameAudio.playNote(420);
    const [x, y] = this.centre(result.pos);
    this.tweens.add({
      targets: this.penguin, x, y, duration: 70 + result.moved * 55, ease: "Sine.easeOut",
      onComplete: () => {
        if (result.fell) {
          gameAudio.hit();
          this.tweens.add({ targets: this.penguin, scale: 0, angle: 200, duration: 320, onComplete: () => {
            this.restart();
            this.feedback.setText("Splash! The penguin fell in a hole. Back to the start.");
          } });
          return;
        }
        this.history.push(this.state);
        const gotKey = result.hasKey && !this.state.hasKey;
        this.state = { pos: result.pos, hasKey: result.hasKey };
        this.sliding = false;
        this.draw();
        const slides = this.history.length, best = this.puzzle.best;
        if (result.won) {
          gameAudio.coin();
          this.finishMission(slides === best ? `Fish caught in ${slides} slides. That is the best possible!` : `Fish caught in ${slides} slides. The best is ${best}.`);
        } else if (gotKey) {
          gameAudio.coin();
          this.feedback.setText("Key collected! The ice block around the fish has melted.");
        } else {
          this.feedback.setText(slides > best + 3 ? "Stuck? Undo a slide or tap Reset and plan from the fish backwards." : "Which rock or wall will stop the next slide?");
        }
      },
    });
  }

  private draw(): void {
    this.board.removeAll(true);
    const { cols, rows, cells, exit, key, best } = this.puzzle;
    const locked = key >= 0 && !this.state.hasKey;
    const g = this.art();
    g.fillStyle(0x0d2a4a, 0.3).fillRoundedRect(31, 98, 236, 346, 24);
    g.fillStyle(0xf1f9ff).fillRoundedRect(27, 92, 236, 346, 24);
    g.fillStyle(0xcfe8fa).fillRoundedRect(41, 106, 208, 48, 14);
    this.label(145, 130, "How to play", 25, INK);
    const tips = ["Swipe or tap a side\nto slide. You only stop\nat a rock or a wall."];
    if (cells.includes(HOLE)) tips.push("Dark holes: fall in and\nyou start again.");
    if (cells.includes(SNOW)) tips.push("Soft snow stops you.");
    if (key >= 0) tips.push("Get the key to melt\nthe fish's ice block.");
    this.label(145, 164, tips.join("\n"), tips.length > 2 ? 16 : 18, INK).setOrigin(0.5, 0).setLineSpacing(2);
    g.fillStyle(0x2f7fc4).fillRoundedRect(41, 322, 208, 44, 14);
    this.label(145, 344, `Slides ${this.history.length}   ·   Best ${best}`, 19);
    this.board.add(makeButton(this, 90, 402, 100, 52, "Undo", 0x4a8fd0, () => this.undo(), 20).container);
    this.board.add(makeButton(this, 200, 402, 100, 52, "Reset", 0x5a6fb5, () => this.reset(), 20).container);

    const s = this.cell = Math.min(Math.floor(366 / rows), Math.floor(600 / cols));
    const w = cols * s, h = rows * s;
    this.left = 610 - w / 2;
    this.top = 266 - h / 2;
    g.fillStyle(0x0d2a4a, 0.35).fillRoundedRect(this.left - 12, this.top - 6, w + 24, h + 24, 22);
    g.fillStyle(0x2b6fae).fillRoundedRect(this.left - 12, this.top - 12, w + 24, h + 24, 22);
    cells.forEach((kind, i) => {
      const [x, y] = this.centre(i);
      g.fillStyle((i % cols + Math.floor(i / cols)) % 2 ? 0xe4f4ff : 0xf3faff).fillRoundedRect(x - s / 2 + 1.5, y - s / 2 + 1.5, s - 3, s - 3, 8);
      g.lineStyle(2, 0xffffff, 0.8).lineBetween(x - s * 0.28, y - s * 0.22, x - s * 0.08, y - s * 0.34);
      if (kind === ROCK) {
        g.fillStyle(0x3d5673, 0.35).fillEllipse(x, y + s * 0.3, s * 0.78, s * 0.22);
        g.fillStyle(0x6f86a3).fillRoundedRect(x - s * 0.38, y - s * 0.36, s * 0.76, s * 0.7, s * 0.26);
        g.fillStyle(0x93a8c2).fillRoundedRect(x - s * 0.28, y - s * 0.3, s * 0.4, s * 0.26, s * 0.12);
        g.fillStyle(0xffffff, 0.9).fillEllipse(x + s * 0.02, y - s * 0.34, s * 0.5, s * 0.14);
      } else if (kind === HOLE) {
        g.fillStyle(0x8fc4e8).fillEllipse(x, y, s * 0.8, s * 0.66);
        g.fillStyle(0x12365e).fillEllipse(x, y + s * 0.03, s * 0.66, s * 0.52);
        g.fillStyle(0x1f5c9c).fillEllipse(x + s * 0.06, y + s * 0.1, s * 0.34, s * 0.2);
      } else if (kind === SNOW) {
        g.fillStyle(0xb9d6ec).fillRoundedRect(x - s * 0.42, y - s * 0.3, s * 0.84, s * 0.68, s * 0.24);
        g.fillStyle(0xffffff).fillCircle(x - s * 0.18, y - s * 0.04, s * 0.2).fillCircle(x + s * 0.14, y - s * 0.08, s * 0.24).fillCircle(x + s * 0.04, y + s * 0.14, s * 0.2).fillCircle(x - s * 0.22, y + s * 0.14, s * 0.15);
      }
    });
    if (key >= 0 && !this.state.hasKey) {
      const [x, y] = this.centre(key);
      g.fillStyle(0xf2b01e).fillCircle(x - s * 0.14, y, s * 0.17).fillRect(x - s * 0.02, y - s * 0.045, s * 0.36, s * 0.09)
        .fillRect(x + s * 0.2, y, s * 0.07, s * 0.14).fillRect(x + s * 0.3, y, s * 0.06, s * 0.11);
      g.fillStyle(0xf3faff).fillCircle(x - s * 0.14, y, s * 0.07);
    }
    const [fx, fy] = this.centre(exit);
    g.fillStyle(0x58b4e6, 0.5).fillCircle(fx, fy, s * 0.42);
    g.fillStyle(0xff8a3c).fillEllipse(fx - s * 0.05, fy, s * 0.46, s * 0.28).fillTriangle(fx + s * 0.12, fy, fx + s * 0.32, fy - s * 0.16, fx + s * 0.32, fy + s * 0.16);
    g.fillStyle(0xffffff).fillCircle(fx - s * 0.16, fy - s * 0.04, s * 0.05);
    g.fillStyle(0x1d3b5c).fillCircle(fx - s * 0.16, fy - s * 0.04, s * 0.025);
    if (locked) {
      g.fillStyle(0xbfe6ff, 0.78).fillRoundedRect(fx - s * 0.44, fy - s * 0.44, s * 0.88, s * 0.88, 9);
      g.lineStyle(3, 0xffffff).strokeRoundedRect(fx - s * 0.44, fy - s * 0.44, s * 0.88, s * 0.88, 9);
      g.lineStyle(3, 0xffffff, 0.9).lineBetween(fx - s * 0.3, fy + s * 0.1, fx - s * 0.05, fy - s * 0.3);
    }

    const [px, py] = this.centre(this.state.pos);
    const body = this.add.graphics();
    body.fillStyle(0x0d2a4a, 0.25).fillEllipse(0, s * 0.34, s * 0.6, s * 0.16);
    body.fillStyle(0xff9a3c).fillEllipse(-s * 0.14, s * 0.33, s * 0.22, s * 0.1).fillEllipse(s * 0.14, s * 0.33, s * 0.22, s * 0.1);
    body.fillStyle(0x22304a).fillEllipse(0, 0, s * 0.62, s * 0.74);
    body.fillStyle(0xffffff).fillEllipse(0, s * 0.07, s * 0.42, s * 0.52);
    body.fillStyle(0x22304a).fillCircle(-s * 0.1, -s * 0.14, s * 0.045).fillCircle(s * 0.1, -s * 0.14, s * 0.045);
    body.fillStyle(0xff9a3c).fillTriangle(-s * 0.07, -s * 0.07, s * 0.07, -s * 0.07, 0, s * 0.04);
    this.penguin = this.add.container(px, py, [body]);
    this.board.add(this.penguin);

    const zone = this.add.zone(610, 266, w + 60, h + 40).setInteractive();
    const act = (p: Phaser.Input.Pointer): void => {
      const dx = p.x - p.downX, dy = p.y - p.downY;
      // A swipe uses its own direction; a tap slides toward the side of the penguin that was tapped.
      const [tx, ty] = Math.hypot(dx, dy) > 22 ? [dx, dy] : [p.worldX - this.penguin.x, p.worldY - this.penguin.y];
      if (Math.max(Math.abs(tx), Math.abs(ty)) < s * 0.5) return;
      this.go(Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? 1 : 3) : (ty > 0 ? 2 : 0));
    };
    let armed = false;
    zone.on("pointerdown", () => { armed = true; });
    zone.on("pointerup", (p: Phaser.Input.Pointer) => { if (armed) act(p); armed = false; });
    zone.on("pointerout", (p: Phaser.Input.Pointer) => { if (armed && p.isDown) act(p); armed = false; });
    this.board.add(zone);
    this.label(610, 476, "Keyboard   ·   Arrow keys slide   ·   U undo   ·   R reset", 15);
  }
}
