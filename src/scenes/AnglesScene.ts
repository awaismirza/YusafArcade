import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { hits, makeAngle, offBy, type AngleTask } from "../games/labs/angles";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const CX = 262, CY = 277, R = 158;
const rad = Phaser.Math.DegToRad;
/** Angles turn anticlockwise from the fixed ray, like a protractor; the screen's y axis points down. */
const tip = (deg: number, r: number): [number, number] => [CX + r * Math.cos(rad(deg)), CY - r * Math.sin(rad(deg))];

export class AnglesScene extends WorkshopScene {
  private task!: AngleTask;
  private angle = 20;
  private lastShot: number | null = null;
  private aim!: Phaser.GameObjects.Graphics;
  private readout!: Phaser.GameObjects.Text;
  private controls: Phaser.GameObjects.Container[] = [];

  constructor() {
    super("Angles", "Angle Archer", "Turn the arrow to make the angle, then fire.\nThere are no numbers on the dial: judge the turn by eye.",
      [0x55357f, 0x1d1436, 0xff9f43], "Sharpshooter!");
  }

  protected startMission(): void {
    const t = this.task = makeAngle(this.tier, this.round, Math.random);
    this.angle = 20;
    this.lastShot = null;
    const g = this.art();
    g.fillStyle(0x130d26, 0.75).fillRoundedRect(28, 84, 904, 386, 26);
    g.fillStyle(0x2b1f4d).fillCircle(CX, CY, R + 22);
    g.fillStyle(0x3a2b66).fillCircle(CX, CY, R);
    g.lineStyle(3, 0x8d7cc4, 0.8).strokeCircle(CX, CY, R);
    if (t.guide) {
      g.lineStyle(3, 0xcfc4f5, 0.55);
      for (let a = t.guide; a < 360; a += t.guide) g.lineBetween(...tip(a, R - 14), ...tip(a, R + 8));
    }
    g.lineStyle(7, 0xf4efff).lineBetween(CX, CY, CX + R + 12, CY);
    this.label(CX + R - 26, CY + 20, "start", 15, "#d9d0f5");

    g.fillStyle(0xfff4dc).fillRoundedRect(478, 96, 440, 150, 20);
    this.label(698, 158, t.prompt, t.prompt.length > 30 ? 21 : 29, "#2b1f4d").setWordWrapWidth(410);
    this.label(698, 226, `Hit within ${t.tolerance}° either way`, 16, "#7a5a2b");
    this.aim = this.art();
    this.readout = this.label(CX, CY, "", 24, "#ffe9a8").setVisible(false);

    const dial = this.add.zone(CX, CY, 2 * R + 60, 2 * R + 60).setInteractive({ useHandCursor: true });
    const drag = (p: Phaser.Input.Pointer): void => {
      const dx = p.worldX - CX, dy = CY - p.worldY;
      if (!p.isDown || Math.hypot(dx, dy) < 24) return;
      this.turnTo(Math.round(Phaser.Math.RadToDeg(Math.atan2(dy, dx))));
    };
    dial.on("pointerdown", drag).on("pointermove", drag);
    this.board.add(dial);
    this.controls = [-10, -1, 1, 10].map((d, i) =>
      makeButton(this, 545 + i * 102, 300, 94, 60, `${d > 0 ? "+" : "−"}${Math.abs(d)}°`, 0x6c56b8, () => this.turnTo(this.angle + d), 23).container);
    this.controls.push(makeButton(this, 698, 392, 400, 68, "Fire!", 0xd9432f, () => this.fire(), 30).container);
    this.board.add(this.controls);
    this.redraw();
    this.feedback.setText("Drag the arrow or nudge it with the buttons, then Fire.  Keys: arrows and Enter.");
  }

  protected keyPress(key: string): void {
    const turn: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: 10, ArrowDown: -10 };
    if (turn[key]) this.turnTo(this.angle + turn[key]);
    else if (key === "Enter" || key === " ") this.fire();
  }

  private turnTo(angle: number): void {
    if (!this.playing) return;
    gameAudio.unlock();
    this.angle = ((angle % 360) + 360) % 360;
    this.redraw();
  }

  private fire(): void {
    if (!this.playing) return;
    const t = this.task, off = offBy(this.angle, t);
    gameAudio.shoot();
    if (hits(this.angle, t)) {
      gameAudio.coin();
      this.finishMission(`Bullseye${off ? ` (only ${Math.abs(off)}° out)` : ", spot on"}! ${t.why}`);
    } else {
      this.lastShot = this.angle;
      this.feedback.setText(`Missed! You made ${this.angle}°, which is ${Math.abs(off)}° too ${off > 0 ? "wide. Close the angle a little" : "narrow. Open the angle wider"} and fire again.`);
    }
    this.redraw();
  }

  private redraw(): void {
    const g = this.aim.clear(), a = this.angle, solved = !this.playing;
    if (a > 0) {
      g.fillStyle(0xff9f43, 0.3).slice(CX, CY, 78, 0, -rad(a), true).fillPath();
      g.lineStyle(4, 0xffc27a).beginPath().arc(CX, CY, 78, 0, -rad(a), true).strokePath();
    }
    if (this.lastShot !== null && !solved) {
      // A faint mark where the last arrow went, to adjust from.
      g.lineStyle(3, 0xff7b7b, 0.7).lineBetween(...tip(this.lastShot, R - 26), ...tip(this.lastShot, R + 6));
    }
    if (solved) {
      const [bx, by] = tip(this.task.target, R);
      g.fillStyle(0xffffff).fillCircle(bx, by, 22);
      g.fillStyle(0xd9432f).fillCircle(bx, by, 16);
      g.fillStyle(0xffffff).fillCircle(bx, by, 10);
      g.fillStyle(0xd9432f).fillCircle(bx, by, 5);
    }
    // The arrow.
    const [ex, ey] = tip(a, R - 6), [hx, hy] = tip(a, R - 34);
    const [lx, ly] = [hx + 13 * Math.sin(rad(a)), hy + 13 * Math.cos(rad(a))], [rx, ry] = [hx - 13 * Math.sin(rad(a)), hy - 13 * Math.cos(rad(a))];
    g.lineStyle(7, 0xffb347).lineBetween(CX, CY, hx, hy);
    g.fillStyle(0xffe08a).fillTriangle(ex, ey, lx, ly, rx, ry);
    // The bow, held at the centre and turning with the arrow.
    const bow = Array.from({ length: 13 }, (_, k) => new Phaser.Math.Vector2(...tip(a - 60 + k * 10, 40)));
    g.lineStyle(6, 0x9c6b3a).strokePoints(bow);
    g.lineStyle(2, 0xf4efff).lineBetween(bow[0].x, bow[0].y, CX, CY).lineBetween(bow[12].x, bow[12].y, CX, CY);
    g.fillStyle(0xf4efff).fillCircle(CX, CY, 7);
    if (solved) {
      this.controls.forEach(c => c.setVisible(false));
      const [tx, ty] = tip(a / 2, 112);
      this.readout.setText(`${a}°`).setPosition(tx, ty).setVisible(true);
    }
  }
}
