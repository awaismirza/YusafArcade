import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { FONT, getBest, saveBest } from "../ui/arcadeKit";
import { CHAPTERS, applyMove, isEdgeOpen, legalMoves, solve, startGame, type Difficulty, type GameState, type Move } from "../games/babytula/rules";

const CREAM = "#fff3cd";
const GOLD = "#ffdb82";
const letter = (index: number) => String.fromCharCode(65 + index);
type Screen = "welcome" | "chapters" | "board" | "result";

export class BabytulaScene extends Phaser.Scene {
  private screen: Screen = "welcome";
  private page!: Phaser.GameObjects.Container;
  private actions = new Map<string, () => void>();
  private chapterId = 0;
  private difficulty: Difficulty = "easy";
  private shared = false;
  private state!: GameState;
  private moving = false;
  private feedback = "";
  private pawn!: Phaser.GameObjects.Image;
  private companion?: Phaser.GameObjects.Image;
  private hintMove: Move | undefined;
  private reduced = false;

  constructor() { super("Babytula"); }

  preload(): void {
    for (const asset of ["lagoon", "guardian", "stone", "nest", "hatchling", "lantern"]) {
      if (!this.textures.exists("b-" + asset)) this.load.image("b-" + asset, `${import.meta.env.BASE_URL}babytula/${asset}.webp`);
    }
  }

  create(): void {
    setTouchChrome("hidden");
    this.data.set("softBackdrop", true);
    this.cameras.main.setBackgroundColor(0x123d46);
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.add.image(480, 270, "b-lagoon").setDisplaySize(960, 540);
    if (!this.reduced) {
      for (let i = 0; i < 24; i++) {
        const x = (i * 179 + 35) % 960, y = 94 + (i * 37) % 402;
        const mote = this.add.circle(x, y, i % 3 === 0 ? 2.1 : 1.25, 0xffdd82, 0.75);
        this.tweens.add({ targets: mote, x: x + 9, y: y - 18, alpha: 0.12, duration: 1100 + i * 67, delay: i * 90, yoyo: true, repeat: -1, ease: "Sine.inOut" });
      }
    }
    this.page = this.add.container(0, 0);
    const keydown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const action = this.actions.get(event.key.toLowerCase());
      if (action) { event.preventDefault(); gameAudio.unlock(); action(); }
    };
    window.addEventListener("keydown", keydown);
    this.events.once("shutdown", () => {
      window.removeEventListener("keydown", keydown);
      this.actions.clear();
    });
    this.welcome();
  }

  private get chapter() { return CHAPTERS[this.chapterId]; }
  private get recordKey() { return `babytula-${this.difficulty}-${this.shared ? "pair" : "solo"}-${this.chapterId}`; }

  private clear(screen: Screen): void {
    this.screen = screen;
    this.tweens.killTweensOf(this.page.list);
    this.page.removeAll(true);
    this.actions.clear();
    this.companion = undefined;
  }

  private art(): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    this.page.add(g);
    return g;
  }

  private label(x: number, y: number, value: string, size: number, color = CREAM, wrap = 900, display = false): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, { fontFamily: display ? 'Georgia, serif' : FONT, fontSize: size, fontStyle: display ? "bold" : "800", color, wordWrap: { width: wrap }, lineSpacing: 1 });
    t.setResolution(Math.min(window.devicePixelRatio || 1, 2));
    this.page.add(t);
    return t;
  }

  private panel(x: number, y: number, w: number, h: number, alpha = 0.94): void {
    const g = this.art();
    g.fillStyle(0x0e3034, alpha).fillRoundedRect(x, y, w, h, 20);
    g.lineStyle(1.5, 0xc7bb83, 0.65).strokeRoundedRect(x, y, w, h, 20);
  }

  private button(x: number, y: number, w: number, text: string, key: string, action: () => void, primary = false, h = 60): void {
    const g = this.art();
    g.fillStyle(0x071f25, 0.7).fillRoundedRect(x, y + 3, w, h, 13);
    g.fillStyle(primary ? 0xffd889 : 0x204b4c).fillRoundedRect(x, y, w, h, 13);
    g.lineStyle(1.5, primary ? 0xf9eac4 : 0x88ac8f, 0.95).strokeRoundedRect(x, y, w, h, 13);
    this.label(x + w / 2, y + h / 2, text, w < 131 ? 17 : 20, primary ? "#173637" : CREAM, w - 12).setOrigin(0.5);
    const hit = this.add.zone(x + w / 2, y + h / 2, w, Math.max(70, h)).setInteractive({ useHandCursor: true });
    this.page.add(hit);
    hit.on("pointerdown", () => { gameAudio.unlock(); action(); });
    this.actions.set(key, action);
  }

  private sprite(asset: string, x: number, y: number, width: number): Phaser.GameObjects.Image {
    const image = this.add.image(x, y, "b-" + asset).setOrigin(0.5, 1);
    image.setScale(width / image.width);
    this.page.add(image);
    return image;
  }

  private welcome(): void {
    this.clear("welcome");
    this.moving = false;
    this.panel(24, 22, 472, 496, 0.94);
    this.label(53, 46, "Babytula", 66, GOLD, 415, true);
    this.label(56, 132, "The lantern keeper", 30, CREAM, 400, true);
    this.label(56, 185, "Guide lost hatchlings across the lagoon. Bring each one home before the tide runs out.", 22, "#d6e7d5", 390);
    const mode = (difficulty: Difficulty, shared: boolean) => { this.difficulty = difficulty; this.shared = shared; this.chapters(); };
    this.button(54, 288, 410, "Solo · Gentle tide", "1", () => mode("easy", false), true);
    this.button(54, 362, 410, "Solo · Challenge tide", "2", () => mode("challenge", false));
    this.button(54, 436, 410, "2 players (same iPad)", "3", () => mode("easy", true));
    this.art().fillStyle(0x102c35, 0.42).fillEllipse(729, 470, 300, 38);
    const hero = this.sprite("guardian", 727, 465, 320);
    if (!this.reduced) this.tweens.add({targets: hero, y: 461, angle: -1, duration: 1500, yoyo: true, repeat: -1, ease: "Sine.inOut"});
    this.button(810, 20, 127, "‹  Menu", "escape", () => this.scene.start("Menu"));
  }

  private chapters(): void {
    this.clear("chapters");
    this.panel(25, 21, 910, 495);
    this.button(48, 43, 130, "‹  Modes", "escape", () => this.welcome());
    this.label(208, 43, "Choose a crossing", 39, GOLD, 662, true);
    this.label(209, 99, this.shared ? "Two keepers · take one turn each, together." : this.difficulty === "easy" ? "Gentle tide · extra turns to explore." : "Challenge tide · each turn counts.", 20, "#d6e7d5", 652);
    CHAPTERS.forEach((ch, i) => {
      const x = 51 + (i % 3) * 291, y = 169 + Math.floor(i / 3) * 153;
      const key = `babytula-${this.difficulty}-${this.shared ? "pair" : "solo"}-${i}`;
      const g = this.art();
      g.fillStyle(i % 2 ? 0x22514f : 0x265859).fillRoundedRect(x, y, 273, 132, 14);
      g.lineStyle(1.5, 0x9cb89a).strokeRoundedRect(x, y, 273, 132, 14);
      const small = ch.nodes.map(n => ({ x: x + 130 + n.x * 122, y: y + 10 + n.y * 36 }));
      for (const e of ch.edges) g.lineStyle(2, 0x9bb694).lineBetween(small[e.a].x, small[e.a].y, small[e.b].x, small[e.b].y);
      small.forEach((n, idx) => g.fillStyle(idx === ch.home ? 0xffd587 : 0xc4d7ac).fillCircle(n.x, n.y, 3.6));
      this.label(x + 14, y + 14, `Crossing ${i + 1}`, 17, GOLD);
      this.label(x + 14, y + 52, ch.name, 25, CREAM, 248, true);
      this.label(x + 14, y + 96, getBest(key) ? "Rescue complete  ✓" : `${ch.hatchlings.length} ${ch.hatchlings.length === 1 ? "hatchling" : "hatchlings"} to find`, 17, "#dfebd6");
      const enter = () => this.begin(i);
      const hit = this.add.zone(x + 136, y + 66, 273, 132).setInteractive({ useHandCursor: true });
      this.page.add(hit); hit.on("pointerdown", enter); this.actions.set(String(i + 1), enter);
    });
  }

  private begin(index: number): void {
    this.chapterId = index;
    this.state = startGame(this.chapter, this.difficulty);
    this.feedback = this.chapter.intro;
    this.hintMove = undefined;
    this.moving = false;
    this.drawBoard();
  }

  private point(index: number) {
    const {x, y} = this.chapter.nodes[index];
    return { x: 24 + x * 645, y: 132 + y * 310 };
  }

  private drawBoard(): void {
    this.clear("board");
    const ch = this.chapter, s = this.state;
    this.panel(17, 15, 652, 75, 0.91);
    this.label(38, 28, ch.name, 32, CREAM, 360, true);
    this.label(39, 64, `Crossing ${this.chapterId + 1} / ${CHAPTERS.length}`, 15, GOLD);
    const phase = s.turn % 2 ? "High tide" : "Low tide";
    this.label(643, 39, phase, 20, "#cfebda").setOrigin(1, 0);
    this.panel(17, 99, 652, 360, 0.53);
    const g = this.art();
    const moves = legalMoves(ch, s);
    for (const e of ch.edges) {
      const a = this.point(e.a), b = this.point(e.b);
      const open = isEdgeOpen(e, s.turn);
      const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 15);
      for (let i = 1; i < count; i++) {
        const x = a.x + (b.x - a.x) * i / count, y = a.y + (b.y - a.y) * i / count;
        if (open) {
          g.fillStyle(0x183c43, 0.75).fillEllipse(x, y + 2, 12, 7);
          g.fillStyle(e.phase === undefined ? 0xc7c5a2 : 0xffcf84).fillEllipse(x, y, 11, 5);
        } else g.lineStyle(1.6, 0xb3e5e5, 0.7).lineBetween(x - 3, y + 3, x + 3, y - 3);
      }
      if (e.phase !== undefined) {
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        g.fillStyle(0x123a40).fillCircle(x, y, 11);
        this.label(x, y - 1, open ? "◇" : "×", 18, open ? GOLD : "#b5dee0").setOrigin(0.5);
      }
    }
    ch.nodes.forEach((_, i) => {
      const {x, y} = this.point(i);
      const w = i === ch.home ? 105 : 89;
      g.fillStyle(0x062d38, 0.46).fillEllipse(x, y + 13, w + 14, 22);
      g.lineStyle(1.5, 0xb5ede4, 0.5).strokeEllipse(x, y + 10, w + 15, 24);
      if (moves.includes(i)) g.lineStyle(3.5, 0xffdb80).strokeEllipse(x, y + 6, w + 11, 32);
      this.sprite("stone", x, y + 17, w);
      if (i === ch.home) this.sprite("nest", x - 9, y - 4, 42);
      if (ch.hatchlings.includes(i) && s.carrying !== i && !s.rescued.includes(i)) {
        const baby = this.sprite("hatchling", x + 2, y - 5, 43);
        if (!this.reduced) this.tweens.add({targets: baby, angle: -3, y: y - 7, yoyo: true, repeat: -1, duration: 900 + i * 65, ease: "Sine.inOut"});
      }
      if (ch.lanterns.includes(i) && !s.lit.includes(i)) {
        g.fillStyle(0xffdf81, 0.17).fillCircle(x, y - 20, 23);
        this.sprite("lantern", x, y - 3, 35);
      }
      this.label(x, y + 16, i === ch.home ? `Nest · ${letter(i)}` : letter(i), 15, CREAM).setOrigin(0.5, 0).setShadow(0, 1, "#06292d", 3, true, true);
      if (this.hintMove === i) g.lineStyle(3, 0xffdf88).strokeEllipse(x, y, 101, 45);
      const pick = () => this.tryMove(i);
      const hit = this.add.zone(x, y - 2, 79, 72).setInteractive({ useHandCursor: moves.includes(i) });
      this.page.add(hit); hit.on("pointerdown", pick); this.actions.set(letter(i).toLowerCase(), pick);
    });

    const pos = this.point(s.position);
    this.pawn = this.sprite("guardian", pos.x + 4, pos.y - 4, 61);
    if (s.carrying !== null) {
      this.companion = this.sprite("hatchling", pos.x - 24, pos.y, 30);
    }
    this.panel(681, 15, 262, 444);
    this.label(703, 37, "Rescue log", 31, GOLD, 218, true);
    this.label(704, 92, `${s.rescued.length} / ${ch.hatchlings.length} home`, 26);
    this.label(704, 143, `${s.remaining} turns left`, 25, s.remaining <= 3 ? "#ffc08e" : CREAM);
    this.art().lineStyle(1, 0x86a89a, 0.6).lineBetween(704, 192, 919, 192);
    this.label(704, 209, this.shared ? `Player ${s.turn % 2 + 1}’s turn` : "Your next move", 21, GOLD, 220);
    const instruction = this.shared && s.turn > 0 ? "Pass the iPad. " : "";
    this.label(704, 249, instruction + (s.carrying === null ? "Follow the stones to a hatchling. Gold rings mark your next steps." : "One aboard! Follow connected stones back to the nest."), 19, "#e1eddb", 217);
    this.button(701, 380, 104, "Hint  ?", "?", () => this.hint());
    this.button(818, 380, 108, "Wait", " ", () => this.tryMove("wait"), this.hintMove === "wait");
    this.panel(17, 470, 652, 59, 0.94);
    this.label(34, 499, this.feedback, 17, CREAM, 618).setOrigin(0, 0.5);
    this.button(685, 471, 255, "‹  Crossings", "escape", () => { if (!this.moving) this.chapters(); }, false, 55);
  }

  private hint(): void {
    if (this.moving) return;
    const route = solve(this.chapter, this.state);
    this.hintMove = route?.[0];
    this.feedback = this.hintMove === undefined ? "This tide is too short. Choose Crossings to start again." :
      this.hintMove === "wait" ? "Wait one turn to change the tide." : `Step onto ${letter(this.hintMove)}. Its ring is highlighted.`;
    this.drawBoard();
  }

  private tryMove(move: Move): void {
    if (this.moving || this.screen !== "board") return;
    const before = this.state;
    const next = applyMove(this.chapter, before, move);
    if (next === before) {
      this.feedback = "Choose a neighbouring stone with a gold ring, or wait for the tide.";
      this.drawBoard();
      return;
    }
    this.moving = true;
    this.hintMove = undefined;
    const a = this.point(before.position), b = this.point(next.position);
    const delivered = next.rescued.length > before.rescued.length;
    const collected = next.carrying !== null && before.carrying === null;
    this.feedback = delivered ? "Safe in the nest! Bring the next hatchling home." :
      collected ? "A hatchling climbed aboard. Take your passenger to the nest." :
      next.lit.length > before.lit.length ? "The lantern lit up! You gained two extra turns." :
      move === "wait" ? "The tide turned. Look for a newly opened crossing." :
      next.carrying === null ? "Follow connected stones to a hatchling." : "Keep going towards the nest.";
    if (delivered || collected) gameAudio.coin(); else gameAudio.playNote(move === "wait" ? 220 : 330);
    this.pawn.setFlipX(b.x < a.x);
    const ripple = this.art().lineStyle(2, 0xc5f6e9, 0.8).strokeEllipse(0, 0, 41, 12).setPosition(a.x, a.y + 6);
    const duration = this.reduced ? 80 : move === "wait" ? 270 : 440;
    this.tweens.add({targets: ripple, scaleX: 2.4, scaleY: 2.4, alpha: 0, duration});
    this.tweens.addCounter({
      from: 0, to: 1, duration, ease: "Sine.inOut",
      onUpdate: tween => {
        const t = tween.getValue() ?? 0, hop = this.reduced ? 0 : Math.sin(t * Math.PI);
        this.pawn.setPosition(a.x + (b.x - a.x) * t + 4, a.y + (b.y - a.y) * t - 4 - hop * (move === "wait" ? 6 : 24));
        this.pawn.setAngle(hop * (b.x < a.x ? -5 : 5));
        this.companion?.setPosition(this.pawn.x - 29, this.pawn.y - hop * 3);
      },
      onComplete: () => {
        this.state = next; this.moving = false;
        if (next.status !== "playing") this.result();
        else {
          this.drawBoard();
          if (!this.reduced && (collected || delivered || next.lit.length > before.lit.length)) {
            for (let i = 0; i < 10; i++) {
              const angle = Math.PI * 2 * i / 10;
              const spark = this.add.circle(b.x, b.y - 18, i % 2 ? 2.5 : 4, i % 2 ? 0xffdc88 : 0xc3f1bd);
              this.page.add(spark);
              this.tweens.add({targets: spark, x: b.x + Math.cos(angle) * 47, y: b.y - 21 + Math.sin(angle) * 27, alpha: 0, duration: 600, ease: "Quad.out", onComplete: () => spark.destroy()});
            }
          }
        }
      },
    });
  }

  private result(): void {
    this.clear("result");
    const won = this.state.status === "won";
    if (won) saveBest(this.recordKey, Math.max(1, 100 - this.state.turn));
    this.panel(24, 25, 539, 490);
    this.label(55, 59, this.chapter.name, 25, GOLD);
    this.label(54, 104, won ? "Home at last" : "The tide is in", 48, CREAM, 481, true);
    const rescued = this.state.rescued.length;
    this.label(57, 191, won ? `You brought ${rescued === 1 ? "the hatchling" : `all ${rescued} hatchlings`} home in ${this.state.turn} turns.` : `${rescued} of ${this.chapter.hatchlings.length} made it home. Try another route when the tide goes out.`, 24, "#deecd6", 450);
    const more = won && this.chapterId + 1 < CHAPTERS.length;
    this.button(55, 304, 476, more ? "Next crossing  ›" : won ? "Return to crossings" : "Try this crossing again", "enter", () => more ? this.begin(this.chapterId + 1) : won ? this.chapters() : this.begin(this.chapterId), true);
    this.button(55, 382, 228, "Crossings", "c", () => this.chapters());
    this.button(302, 382, 229, "Board games", "escape", () => this.scene.start("Menu"));
    this.sprite("guardian", 749, 450, 307);
    if (won) {
      for (let i = 0; i < rescued; i++) {
        const baby = this.sprite("hatchling", 660 + i * 58, 468 + (i % 2) * 9, 58);
        if (!this.reduced) this.tweens.add({ targets: baby, y: baby.y - 5, angle: -4, duration: 710 + i * 90, yoyo: true, repeat: -1, ease: "Sine.inOut" });
      }
    }
  }
}
