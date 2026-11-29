import Phaser from "phaser";
import { gameAudio } from "../../audio/sfx";
import { setTouchChrome } from "../../input/touchChrome";
import { addMenuButton, FONT, makeButton, pollEndTaps, resetTaps, showGameOver, showLevelPicker } from "../../ui/arcadeKit";
import { setGradientBackground } from "../../ui/background";
import { MISSIONS, type Tier } from "./rules";

export abstract class WorkshopScene extends Phaser.Scene {
  protected tier: Tier = 0;
  protected round = 0;
  protected board!: Phaser.GameObjects.Container;
  protected playing = false;
  protected feedback!: Phaser.GameObjects.Text;
  private next?: Phaser.GameObjects.Container;
  private ended = false;
  private counter!: Phaser.GameObjects.Text;
  private hideMenu!: () => void;

  constructor(
    key: string,
    private readonly title: string,
    private readonly subtitle: string,
    private readonly colors: [number, number, number],
    private readonly ending: string,
  ) { super(key); }

  create(): void {
    this.round = 0;
    this.playing = false;
    this.ended = false;
    this.next = undefined;
    resetTaps();
    setTouchChrome("hidden");
    gameAudio.stopMusic();
    const [top, bottom, accent] = this.colors;
    setGradientBackground(this, { top, bottom, ink: 0xffffff, accent });
    this.board = this.add.container(0, 0);
    this.hideMenu = addMenuButton(this, () => this.scene.start("Menu"));
    this.add.text(480, 39, this.title, { fontFamily: FONT, fontSize: "33px", fontStyle: "800", color: "#ffffff" }).setOrigin(0.5);
    this.counter = this.add.text(932, 40, "", { fontFamily: FONT, fontSize: "21px", fontStyle: "800", color: "#ffffff" }).setOrigin(1, 0.5);
    this.feedback = this.add.text(480, 505, "", { fontFamily: FONT, fontSize: "21px", fontStyle: "800", color: "#ffffff", align: "center", wordWrap: { width: 908 } }).setOrigin(0.5);
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key === "Escape") this.scene.start("Menu");
      else if (this.ended && event.key === "Enter") this.scene.restart();
      else if (this.next && event.key === "Enter") this.advance();
      else if (this.playing) this.keyPress(event.key);
    };
    window.addEventListener("keydown", onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", onKey);
      setTouchChrome("hidden");
    });
    showLevelPicker(this, this.title, this.subtitle, tier => {
      gameAudio.unlock();
      this.tier = tier;
      this.startRound();
    });
  }

  protected abstract startMission(): void;
  protected abstract keyPress(key: string): void;

  protected label(x: number, y: number, value: string, size: number, color = "#ffffff"): Phaser.GameObjects.Text {
    const text = this.add.text(x, y, value, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "800", align: "center", color }).setOrigin(0.5);
    this.board.add(text);
    return text;
  }

  protected art(): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    this.board.add(g);
    return g;
  }

  protected finishMission(message: string): void {
    this.playing = false;
    this.feedback.setText(message).setPosition(365, 504).setWordWrapWidth(670);
    this.next = makeButton(this, 840, 496, 180, 58, this.round === MISSIONS - 1 ? "Finish  ›" : "Next  ›", 0x086348, () => this.advance(), 24).container;
  }

  private startRound(): void {
    this.board.removeAll(true);
    this.feedback.setPosition(480, 505).setWordWrapWidth(908).setText("");
    this.counter.setText(`Mission ${this.round + 1} / ${MISSIONS}`);
    this.playing = true;
    this.startMission();
  }

  private advance(): void {
    if (!this.next) return;
    this.next.destroy();
    this.next = undefined;
    this.round++;
    if (this.round < MISSIONS) {
      this.startRound();
      return;
    }
    this.ended = true;
    this.hideMenu();
    this.board.removeAll(true);
    this.feedback.setText("");
    this.counter.setText("");
    showGameOver(this, `You finished all ${MISSIONS} ${this.tier ? "challenge" : "easy"} missions!`, () => this.scene.restart(), () => this.scene.start("Menu"), this.ending);
  }

  update(): void {
    if (!this.ended) return;
    const action = pollEndTaps();
    if (action === "restart") this.scene.restart();
    if (action === "menu") this.scene.start("Menu");
  }
}
