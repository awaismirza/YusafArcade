import Phaser from "phaser";
import { setGradientBackground } from "../ui/background";
import { addChip, Chip } from "../ui/chips";
import { PALETTES } from "../ui/palettes";
import { RoundTile } from "../ui/roundTile";
import { GAME_WIDTH } from "../config";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { addMenuButton, Btn, FONT, makeButton, pollEndTaps, resetTaps, showGameOver, showLevelPicker } from "../ui/arcadeKit";
import { ChoiceBoard } from "../ui/choiceBoard";
import { patternMission } from "../games/rounds/pattern";

const ROUNDS = 15;

export class PatternScene extends Phaser.Scene {
  private tier: 0 | 1 = 0;
  private round = 0;
  private correct = 0;
  private streak = 0;
  private score = 0;
  private dead = false;
  private lockUntil = 0;
  private board: ChoiceBoard | null = null;
  private shown: Phaser.GameObjects.GameObject[] = [];
  private nextBtn: Btn | null = null;
  private title!: Chip;
  private scoreText!: Chip;
  private msg!: Phaser.GameObjects.Text;
  private hideMenu!: () => void;

  constructor() {
    super({ key: "Pattern" });
  }

  init(): void {
    this.tier = 0;
    this.round = 0;
    this.correct = 0;
    this.streak = 0;
    this.score = 0;
    this.dead = false;
    this.lockUntil = 0;
    this.board = null;
    this.shown = [];
    this.nextBtn = null;
    resetTaps();
  }

  create(): void {
    setTouchChrome("hidden");
    setGradientBackground(this, PALETTES.pattern);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      gameAudio.stopMusic();
      setTouchChrome("hidden");
    });

    this.title = addChip(this, GAME_WIDTH / 2, 34, { width: 200 });
    this.scoreText = addChip(this, GAME_WIDTH - 100, 34, { icon: "⭐", width: 150 });
    this.scoreText.setText("Score 0");
    this.msg = this.add.text(GAME_WIDTH / 2, 432, "", { fontFamily: FONT, fontSize: "22px", color: "#fde047", align: "center", wordWrap: { width: 860 } }).setOrigin(0.5);

    this.hideMenu = addMenuButton(this, () => {
      if (!this.dead) this.scene.start("Menu");
    });

    showLevelPicker(this, "Pattern Master 🔍", "Predict the next tile, fill the gap, then repair a broken pattern.\nFive puzzles per chapter.", (tier) => {
      this.tier = tier;
      gameAudio.unlock();
      gameAudio.startMusic();
      this.nextRound();
    });
  }

  private clearRound(): void {
    this.shown.forEach((o) => o.destroy());
    this.shown = [];
    this.board?.clear();
    this.nextBtn?.container.destroy();
    this.nextBtn = null;
    this.msg.setText("");
  }

  private box(x: number, y: number, label: string, size: number, color = 0x312e81): void {
    const r = new RoundTile(this, x, y, 88, 88, color);
    const t = this.add.text(x, y, label, { fontFamily: FONT, fontSize: `${size}px`, color: "#ffffff", fontStyle: "700" }).setOrigin(0.5);
    this.shown.push(r, t);
  }

  private nextRound(): void {
    this.clearRound();
    if (this.round >= ROUNDS) {
      this.finish();
      return;
    }
    this.round += 1;
    const chapter = this.round <= 5 ? "Predict" : this.round <= 10 ? "Fill the gap" : "Repair";
    this.title.setText(`${chapter} · ${this.round}/${ROUNDS}`);
    this.scoreText.setText(`Score ${this.score}`);

    const mission = patternMission(this.tier, this.round, Math.random);
    const { tiles, target, options: opts, answer } = mission;
    const correct = opts.indexOf(answer);
    const cols = mission.symbols ? 4 : 2;
    const w = mission.symbols ? 190 : 300;
    const fontSize = mission.symbols ? 50 : 34;
    const explain = `${mission.rule} The tile is ${answer}.`;
    const startX = GAME_WIDTH / 2 - (tiles.length - 1) * 50;
    tiles.forEach((tile, i) => this.box(startX + i * 100, 170, tile, mission.symbols ? 44 : 34, i === target ? 0x7c3aed : 0x312e81));
    if (mission.kind === "repair") {
      this.shown.push(this.add.text(startX + target * 100, 222, "▲ FIX", {fontFamily: FONT, fontSize: "17px", color: "#fde68a"}).setOrigin(0.5));
    }

    const label = this.add
      .text(GAME_WIDTH / 2, 100, mission.prompt, { fontFamily: FONT, fontSize: "22px", color: "#c7d2fe" })
      .setOrigin(0.5);
    this.shown.push(label);

    this.board = new ChoiceBoard(this, GAME_WIDTH / 2, 274, cols, w, 76);
    this.board.show(
      opts,
      correct,
      (ok) => {
        if (ok) {
          this.correct += 1;
          this.streak += 1;
          this.score += 10 + Math.min(this.streak - 1, 5) * 2;
          gameAudio.coin();
          this.msg.setText(`Correct! ${explain}`);
        } else {
          this.streak = 0;
          gameAudio.hit();
          this.msg.setText(`Not quite. ${explain}`);
        }
        this.scoreText.setText(`Score ${this.score}`);
        this.nextBtn = makeButton(this, GAME_WIDTH / 2, 492, 240, 52, this.round >= ROUNDS ? "Finish ▶" : "Next ▶", 0x16a34a, () => this.nextRound(), 24);
      },
      fontSize
    );
  }

  private finish(): void {
    this.dead = true;
    gameAudio.stopMusic();
    this.lockUntil = this.time.now + 500;
    this.hideMenu();
    showGameOver(this, `${this.correct}/${ROUNDS} correct · Score ${this.score}`, () => this.scene.restart(), () => this.scene.start("Menu"), "Pattern Master!");
  }

  update(time: number): void {
    if (!this.dead || time < this.lockUntil) return;
    const tap = pollEndTaps();
    if (tap === "restart") this.scene.restart();
    else if (tap === "menu") this.scene.start("Menu");
  }
}
