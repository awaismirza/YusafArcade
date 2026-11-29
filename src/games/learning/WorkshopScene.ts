import Phaser from "phaser";
import { gameAudio } from "../../audio/sfx";
import { setTouchChrome } from "../../input/touchChrome";
import { addMenuButton, FONT, makeButton, resetTaps } from "../../ui/arcadeKit";
import { setGradientBackground } from "../../ui/background";
import type { Tier } from "./workshopRounds";

type Workshop = {
  title: string; intro: string; easy: string; challenge: string; complete: string;
  rounds: number; top: number; bottom: number; accent: number;
};

/** Keeps the three workshops' touch and keyboard flows identical around their different play boards. */
export abstract class WorkshopScene extends Phaser.Scene {
  protected tier: Tier = 0;
  protected round = 0;
  protected solved = false;
  protected message = "";
  protected sheet!: Phaser.GameObjects.Container;
  private phase: "picker" | "play" | "end" = "picker";
  private actions = new Map<string, () => void>();

  constructor(key: string, protected workshop: Workshop) {
    super({ key });
  }

  protected abstract startDeck(): void;
  protected abstract startRound(): void;
  protected abstract drawBoard(): void;
  protected abstract drawBackdrop(): void;

  create(): void {
    setTouchChrome("hidden");
    resetTaps();
    this.phase = "picker";
    const w = this.workshop;
    setGradientBackground(this, { top: w.top, bottom: w.bottom, accent: w.accent, ink: 0xffffff });
    this.drawBackdrop();
    addMenuButton(this, () => this.scene.start("Menu"));
    const onKey = (event: KeyboardEvent): void => {
      const action = this.actions.get(event.key.toLowerCase());
      if (event.repeat || !action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    this.events.once("shutdown", () => {
      window.removeEventListener("keydown", onKey);
      this.actions.clear();
      setTouchChrome("hidden");
    });
    this.render();
  }

  protected render(): void {
    this.sheet?.destroy();
    this.sheet = this.add.container(0, 0);
    this.actions.clear();
    this.actions.set("escape", () => this.scene.start("Menu"));
    const w = this.workshop;
    if (this.phase === "picker" || this.phase === "end") {
      this.panel(112, 92, 736, 375, 0xfff6df, 32);
      this.label(480, 165, this.phase === "picker" ? w.title : w.complete, 48, "#263b3a");
      if (this.phase === "picker") {
        this.label(480, 241, w.intro, 25, "#384d49", 645);
        this.button(318, 359, 295, 97, "Easy  ·  1\n" + w.easy, w.accent, () => this.begin(0), "1", 23);
        this.button(642, 359, 295, 97, "Challenge  ·  2\n" + w.challenge, 0x65448a, () => this.begin(1), "2", 23);
      } else {
        this.label(480, 244, `${this.tier === 0 ? "Easy" : "Challenge"} complete  ·  ${w.rounds} of ${w.rounds} solved`, 27, "#384d49");
        this.button(322, 354, 268, 83, "Play again  ↵", w.accent, () => this.begin(this.tier), "enter");
        this.button(638, 354, 268, 83, "Pick level  ·  L", 0x65448a, () => { this.phase = "picker"; this.render(); }, "l");
      }
      return;
    }

    this.label(480, 41, w.title, 32);
    this.label(842, 41, `${this.tier === 0 ? "Easy" : "Challenge"}  ·  ${this.round + 1}/${w.rounds}`, 21);
    this.drawBoard();
    if (this.solved) {
      this.button(805, 478, 230, 70, this.round + 1 === w.rounds ? "Finish  ↵" : "Next  ↵", w.accent, () => this.advance(), "enter");
    }
    this.label(349, 478, this.message, 23, "#fff7dc", 615);
  }

  protected label(x: number, y: number, value: string, size: number, color = "#ffffff", wrap = 900): Phaser.GameObjects.Text {
    const label = this.add.text(x, y, value, {
      fontFamily: FONT, fontSize: size, fontStyle: "800", color, align: "center", wordWrap: { width: wrap },
    }).setOrigin(0.5).setResolution(Math.min(2, window.devicePixelRatio || 1));
    this.sheet.add(label);
    return label;
  }

  protected art(): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    this.sheet.add(g);
    return g;
  }

  protected panel(x: number, y: number, width: number, height: number, color: number, radius = 16): void {
    this.art().fillStyle(color).fillRoundedRect(x, y, width, height, radius);
  }

  protected button(x: number, y: number, w: number, h: number, text: string, tint: number, fn: () => void, key: string, size = 24): void {
    const button = makeButton(this, x, y, w, h, text, tint, fn, size);
    this.sheet.add(button.container);
    this.actions.set(key, fn);
  }

  protected target(x: number, y: number, w: number, h: number, key: string, fn: () => void): void {
    const zone = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", fn);
    this.sheet.add(zone);
    this.actions.set(key, fn);
  }

  protected complete(message: string): void {
    this.solved = true;
    this.message = message;
    gameAudio.coin();
    this.render();
  }

  private begin(tier: Tier): void {
    gameAudio.unlock();
    this.tier = tier;
    this.round = 0;
    this.phase = "play";
    this.startDeck();
    this.openRound();
  }

  private advance(): void {
    this.round++;
    if (this.round < this.workshop.rounds) this.openRound();
    else { this.phase = "end"; this.render(); }
  }

  private openRound(): void {
    this.solved = false;
    this.message = "";
    this.startRound();
    this.render();
  }
}
