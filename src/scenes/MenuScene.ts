import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { deviceUsesTouch } from "../input/touchPad";
import { setTouchChrome } from "../input/touchChrome";
import { addSoftBackdrop, drawGlass, drawPill } from "../ui/glass";
import { ACCENT, FONT } from "../ui/theme";

type Entry = [string, string, number, string];

const ARCADE: Entry[] = [
  ["Batman Shooting", "Runner · shoot · jump", 0x1d4ed8, "Game"],
  ["Flappy Bird", "Tap through the pipes", 0x15803d, "Flappy"],
  ["Space Dodger", "Shoot rocks · power-ups", 0x7c3aed, "Dodger"],
  ["Brick Breaker", "Bounce · clear bricks", 0xdc2626, "Breaker"],
  ["Stack Tower", "Tap to drop · build high", 0xd97706, "Stack"],
  ["Snake", "Eat · grow · don't crash", 0x0f766e, "Snake"],
  ["Whack-a-Mole", "30 seconds · avoid bombs", 0x92400e, "Whack"],
  ["Memory Match", "Find all the pairs", 0x4f46e5, "Memory"],
  ["Fruit Catch", "Catch fruit · dodge bombs", 0x0284c7, "Catch"],
];

const LEARN: Entry[] = [
  ["Math Rocket 🚀", "Maths that levels up", 0x2563eb, "Math"],
  ["Word Wizard 🔤", "Unscramble & spell", 0xea580c, "Words"],
  ["Brain Quiz 🧠", "Science, space & world", 0x059669, "Quiz"],
  ["Clock Reader ⏰", "Learn to tell the time", 0x0369a1, "Clock"],
  ["World Explorer 🌍", "Flags & capital cities", 0x1d4ed8, "World"],
  ["Fraction Pizza 🍕", "Slices & fractions", 0xb91c1c, "Fractions"],
  ["Missing Sign ➕", "+ − × ÷ equations", 0x7e22ce, "Operator"],
  ["Shape Detective 🔷", "Name shapes · count sides", 0x0f766e, "Shapes"],
  ["Solar Explorer 🪐", "3D tour of the planets", 0x1e3a8a, "Solar"],
];

const PUZZLES: Entry[] = [
  ["Pattern Master 🔍", "Predict, fill gaps and repair patterns", 0x7c3aed, "Pattern"],
  ["Odd One Out 🧐", "15 cases · find the hidden rule", 0xbe185d, "Odd"],
  ["Memory Lights 💡", "Classic chains · 12 signal missions", 0x4338ca, "Simon"],
  ["Slide Puzzle 🧩", "Six destination maps per size", 0xb45309, "Slide"],
  ["Mini Sudoku 🔢", "4×4 and 6×6 campaigns · cell clues", 0x1e40af, "Sudoku"],
  ["Code the Robot 🤖", "18 routes · collect beacons in order", 0x0d9488, "Robot"],
];

const BOARD: Entry[] = [
  ["Checkers ⚫", "Jump to capture · crown a king", 0x15803d, "Checkers"],
  ["Chess ♟️", "3D board · checkmate the king", 0xb45309, "Chess"],
  ["Ludo 🎲", "Roll the dice · race tokens home", 0xb91c1c, "Ludo"],
  ["Snakes & Ladders 🐍", "Climb ladders · dodge snakes", 0x0f766e, "Snakes"],
];

const ARENA: Entry[] = [
  ["Turbo Karts", "Grand prix · solo time trials", 0xdc2626, "Karts"],
  ["Bomb Blast", "Battle arena · crystal rush", 0xea580c, "Bombs"],
  ["Air Hockey 3D", "Classic matches · bank shots", 0x0891b2, "Hockey"],
  ["Tank Commander", "Campaign · mission medals", 0x4d7c0f, "Tanks"],
  ["Mini Golf World", "Classic nine · coastal links", 0x16a34a, "Golf"],
  ["Sky Relay", "Fly the ridge · chain the gates", 0x147598, "Relay"],
  ["Tidal Drift", "Pilot a rescue tug · brave the tide", 0x09675e, "Tide"],
  ["Prism Foundry", "Turn mirrors · route the light", 0x7548ac, "Prism"],
  ["Moonbound Express", "Deliver cargo · land on the Moon", 0x495c9c, "Moon"],
];

const TABS: { name: string; note: string; games: Entry[] }[] = [
  { name: "🎮 Arcade", note: "", games: ARCADE },
  { name: "🧠 Learn", note: "Learning games for ages 7–10 · pick Easy or Challenge", games: LEARN },
  { name: "🧩 Puzzles", note: "Brain puzzles for ages 7–10 · pick Easy or Challenge", games: PUZZLES },
  { name: "🎲 Board Games", note: "Classic board games · vs the computer or 2 players on one iPad", games: BOARD },
  { name: "🏆 3D Arena", note: "Flight, racing, puzzles and local multiplayer", games: ARENA },
];

const launchParams = new URLSearchParams(window.location.search);
const linkedGame = launchParams.get("play")?.toLowerCase();
let initialGame = [...ARENA, ...PUZZLES].find(([, , , key]) => key.toLowerCase() === linkedGame)?.[3];
const initialTab = initialGame ? TABS.findIndex(tab => tab.games.some(entry => entry[3] === initialGame))
  : ["arcade", "learn", "puzzles", "board", "arena"].indexOf(launchParams.get("tab") ?? "");
let lastTab = Math.max(0, initialTab);

export class MenuScene extends Phaser.Scene {
  private content: Phaser.GameObjects.GameObject[] = [];
  private tabs: { g: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text; x: number }[] = [];

  constructor() {
    super({ key: "Menu" });
  }

  preload(): void {
    if (!this.textures.exists("arena-covers")) {
      this.load.spritesheet("arena-covers", `${import.meta.env.BASE_URL}arena/covers.webp`, { frameWidth: 584, frameHeight: 196 });
    }
  }

  create(): void {
    setTouchChrome("hidden");
    this.cameras.main.setBackgroundColor(0x2b2266);
    addSoftBackdrop(this);
    this.content = [];
    this.tabs = [];

    this.add
      .text(GAME_WIDTH / 2, 46, "Yusaf Arcade", { fontFamily: FONT, fontSize: "46px", color: "#ffffff", fontStyle: "800" })
      .setOrigin(0.5)
      .setShadow(0, 3, "rgba(20,10,60,0.45)", 6, false, true);

    TABS.forEach(({ name }, i) => {
      // Spread the tabs evenly around the centre, so five tabs still fit the 960px width.
      const x = GAME_WIDTH / 2 + (i - (TABS.length - 1) / 2) * 184;
      const g = this.add.graphics();
      const label = this.add.text(x, 104, name, { fontFamily: FONT, fontSize: "18px", color: "#e4defc", fontStyle: "800" }).setOrigin(0.5);
      const zone = this.add.rectangle(x, 104, 176, 70, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => this.show(i));
      this.tabs.push({ g, label, x });
    });

    const hint = deviceUsesTouch() ? "Tap a game to start" : "Click a game to start";
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 26, hint, { fontFamily: FONT, fontSize: "16px", color: "#b9b0e6", fontStyle: "600" })
      .setOrigin(0.5);

    this.show(lastTab);
    if (initialGame) {
      const key = initialGame;
      initialGame = undefined;
      this.scene.start(key);
    }
  }

  private show(tab: number): void {
    lastTab = tab;
    this.content.forEach((o) => o.destroy());
    this.content = [];
    this.tabs.forEach((t, i) => {
      t.g.clear();
      if (i === tab) drawPill(t.g, t.x, 104, 172, 48, ACCENT.purple, { radius: 22 });
      else drawGlass(t.g, t.x, 104, 172, 48, { tint: 0xffffff, alpha: 0.12, radius: 22 });
      t.label.setColor(i === tab ? "#ffffff" : "#d6cef7");
    });

    const { note, games } = TABS[tab];
    if (note) {
      this.content.push(this.add.text(GAME_WIDTH / 2, 150, note, { fontFamily: FONT, fontSize: "16px", color: "#cfc6f5", fontStyle: "600" }).setOrigin(0.5));
    }
    games.forEach(([title, sub, color, key], i) => {
      const rowStart = Math.floor(i / 3) * 3;
      const inRow = Math.min(3, games.length - rowStart);
      const x = GAME_WIDTH / 2 + ((i % 3) - (inRow - 1) / 2) * 310;
      const y = 214 + Math.floor(i / 3) * 112;
      if (games === ARENA && this.textures.exists("arena-covers")) {
        this.makeArenaCard(x, y, i, title, sub, key);
      } else {
        this.makePlayButton(x, y, title, sub, color, () => this.scene.start(key));
      }
    });
  }

  private makeArenaCard(x: number, y: number, frame: number, title: string, subtitle: string, key: string): void {
    const cover = this.add.image(0, 0, "arena-covers", frame).setDisplaySize(292, 98);
    const name = this.add.text(-131, 0, title, { fontFamily: FONT, fontSize: "22px", fontStyle: "800", color: "#fff" });
    const detail = this.add.text(-130, 27, subtitle, { fontFamily: FONT, fontSize: "14px", fontStyle: "600", color: "#e8f0f8" });
    const hit = this.add.rectangle(0, 0, 292, 98, 0, 0.001).setInteractive({ useHandCursor: true });
    const card = this.add.container(x, y, [cover, name, detail, hit]);
    hit.on("pointerdown", () => this.scene.start(key));
    this.content.push(card);
  }

  private makePlayButton(x: number, y: number, title: string, subtitle: string, color: number, onPick: () => void, w = 292, h = 98): void {
    const g = this.add.graphics();
    const paint = (pressed: boolean): void => {
      g.clear();
      drawPill(g, 0, 0, w, h, color, { pressed, radius: 26 });
    };
    paint(false);
    const titleText = this.add
      .text(0, -13, title, { fontFamily: FONT, fontSize: w > 300 ? "26px" : "23px", color: "#ffffff", fontStyle: "800" })
      .setOrigin(0.5)
      .setShadow(0, 2, "rgba(0,0,0,0.3)", 0, false, true);
    const subText = this.add.text(0, 20, subtitle, { fontFamily: FONT, fontSize: "14px", color: "#ffffff", fontStyle: "600" }).setOrigin(0.5).setAlpha(0.92);
    const zone = this.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    const card = this.add.container(x, y, [g, titleText, subText, zone]);
    zone.on("pointerdown", () => {
      paint(true);
      onPick();
    });
    this.content.push(card);
  }
}
