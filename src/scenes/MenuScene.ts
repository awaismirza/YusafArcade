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
  ["Math Rocket", "Reach the Moon in 15 launches", 0x2563eb, "Math"],
  ["Word Wizard", "Spelling, word families & context", 0xea580c, "Words"],
  ["Brain Quiz", "Read field logs & test ideas", 0x059669, "Quiz"],
  ["Clock Reader", "Read clocks & plan journeys", 0x0369a1, "Clock"],
  ["World Explorer", "Flag stamps & atlas routes", 0x1d4ed8, "World"],
  ["Fraction Pizza", "Compare, slice & share pizzas", 0xb91c1c, "Fractions"],
  ["Missing Sign", "Find the missing operation", 0x7e22ce, "Operator"],
  ["Shape Detective", "Shapes, measures & clues", 0x0f766e, "Shapes"],
  ["Solar Explorer", "Planet tours & survey missions", 0x1e3a8a, "Solar"],
  ["Sound Orchard", "Grow words from sound chunks", 0x36804b, "SoundOrchard"],
  ["Story Loom", "Weave a story into order", 0x7650a1, "StoryLoom"],
  ["Market Maths", "Pay for goods & count change", 0x945724, "MarketMaths"],
  ["Balance Bureau", "Weigh objects & solve for mass", 0x147781, "Balance"],
  ["Melody Trail", "Read notes & play a phrase", 0x935173, "Melody"],
  ["Circuit Garden", "Turn paths to light the garden", 0x386b39, "Circuit"],
  ["Number Line Leap", "Fractions, decimals & negatives", 0x1f6f8b, "NumberLine"],
  ["Area Architect", "Build shapes by area & perimeter", 0x8a5a2b, "Area"],
  ["Angle Archer", "Estimate and aim exact angles", 0x9d3c54, "Angles"],
  ["Mirror Mosaic", "Reflect patterns across a line", 0x5b4ba8, "Symmetry"],
  ["Graph Garden", "Plant seeds at coordinates", 0x2f7d4f, "Coords"],
  ["Place Value Vault", "Crack codes with digit dials", 0x3d5a80, "PlaceValue"],
  ["Food Chain Builder", "Link who eats whom", 0x58772a, "FoodChain"],
  ["Sentence Forge", "Nouns, verbs & word order", 0xa2542d, "Grammar"],
  ["Potion Ratios", "Scale a recipe drop by drop", 0x7b3f98, "Ratio"],
  ["Chance Spinner", "Build bags with exact odds", 0xa1672a, "Chance"],
];

const PUZZLES: Entry[] = [
  ["Pattern Master", "Predict, fill gaps and repair patterns", 0x7c3aed, "Pattern"],
  ["Odd One Out", "15 cases · find the hidden rule", 0xbe185d, "Odd"],
  ["Memory Lights", "Classic chains · 12 signal missions", 0x4338ca, "Simon"],
  ["Slide Puzzle", "Six destination maps per size", 0xb45309, "Slide"],
  ["Mini Sudoku", "4×4 and 6×6 campaigns · cell clues", 0x1e40af, "Sudoku"],
  ["Code the Robot", "18 routes · collect beacons in order", 0x0d9488, "Robot"],
  ["Lantern Flip", "One tap flips five lanterns", 0xa16207, "Lanterns"],
  ["Island Bridges", "Join islands with exact bridges", 0x0e7490, "Bridges"],
  ["Picture Cross", "Number clues hide a picture", 0x6d28d9, "Nonogram"],
  ["Crate Shift", "Push every crate onto a pad", 0x92400e, "Crates"],
  ["Crown Garden", "One crown per row, column, colour", 0xa21caf, "Crowns"],
  ["Greater Grid", "Latin squares with < and > clues", 0x1d4ed8, "Futoshiki"],
  ["Colour Trails", "Link pairs · fill every square", 0xbe123c, "Trails"],
  ["Frost Glide", "Slide on ice to the exit", 0x0369a1, "Frost"],
  ["Water Jugs", "Pour to measure exact litres", 0x0f766e, "Jugs"],
  ["Code Vault", "Deduce the secret code", 0x4338ca, "CodeVault"],
];

const BOARD: Entry[] = [
  ["Checkers", "Jump to capture · crown a king", 0x15803d, "Checkers"],
  ["Chess", "3D board · checkmate the king", 0xb45309, "Chess"],
  ["Ludo", "Roll the dice · race tokens home", 0xb91c1c, "Ludo"],
  ["Snakes & Ladders", "Climb ladders · dodge snakes", 0x0f766e, "Snakes"],
  ["Bhabhi Thulla", "Follow suit · avoid the thulla", 0x20665d, "Bhabhi"],
  ["Babytula", "Guide the hatchlings home", 0x20665d, "Babytula"],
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
  ["Marble Summit", "Tilt the world · roll to the peak", 0x8b5a2b, "Marble"],
  ["Span Works", "Build bridges that hold the load", 0x33658a, "Span"],
  ["Orbit Slingshot", "Bend your path with gravity", 0x3b2f7a, "Orbit"],
  ["Swing Circuit", "Rope, swing and release", 0x1f7a5c, "Swing"],
  ["Gizmo Lab", "Build a chain reaction machine", 0x9a4a2f, "Gizmo"],
  ["Aurora Breach", "FPS campaign · seal the rift cores", 0x0284c7, "Breach"],
];

const TABS: { name: string; note: string; games: Entry[] }[] = [
  { name: "🎮 Arcade", note: "", games: ARCADE },
  { name: "🧠 Learn", note: "Learning games for ages 7–10 · pick Easy or Challenge", games: LEARN },
  { name: "🧩 Puzzles", note: "Brain puzzles for ages 7–10 · pick Easy or Challenge", games: PUZZLES },
  { name: "🎲 Board Games", note: "Classic boards and rescue adventures · solo or shared play", games: BOARD },
  { name: "🏆 3D Arena", note: "Flight, racing, puzzles and local multiplayer", games: ARENA },
];

const COVERS = ["covers/arcade", "covers/learn", "covers/puzzles", "covers/board", "arena/covers"];
const launchParams = new URLSearchParams(window.location.search);
const linkedGame = launchParams.get("play")?.toLowerCase();
let initialGame = TABS.flatMap(tab => tab.games).find(([, , , key]) => key.toLowerCase() === linkedGame)?.[3];
const initialTab = initialGame ? TABS.findIndex(tab => tab.games.some(entry => entry[3] === initialGame))
  : ["arcade", "learn", "puzzles", "board", "arena"].indexOf(launchParams.get("tab") ?? "");
// Tabs with more than nine games are split into pages of nine.
const PAGE_NAMES: Record<number, string[]> = { 1: ["Core games", "Learning labs", "Skill studios"], 2: ["Classics", "Logic vault"], 4: ["Arena classics", "Physics labs"] };
const pageOf = TABS.map(tab => Math.max(0, Math.floor(tab.games.findIndex(entry => entry[3] === initialGame) / 9)));
let lastTab = Math.max(0, initialTab);

export class MenuScene extends Phaser.Scene {
  private content: Phaser.GameObjects.GameObject[] = [];
  private hint!: Phaser.GameObjects.Text;
  private tabs: { g: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text; x: number }[] = [];

  constructor() {
    super({ key: "Menu" });
  }

  preload(): void {
    COVERS.forEach((path, tab) => {
      const name = tab === 4 ? "arena-covers" : path;
      if (!this.textures.exists(name)) this.load.spritesheet(name, `${import.meta.env.BASE_URL}${path}.webp`, { frameWidth: 584, frameHeight: 196 });
    });
    if (!this.textures.exists("arcade-logo")) this.load.image("arcade-logo", `${import.meta.env.BASE_URL}brand/arcade-touch.png`);
  }

  create(): void {
    setTouchChrome("hidden");
    this.cameras.main.setBackgroundColor(0x2b2266);
    addSoftBackdrop(this);
    this.content = [];
    this.tabs = [];

    if (this.textures.exists("arcade-logo")) this.add.image(318, 45, "arcade-logo").setDisplaySize(56, 56);
    this.add
      .text(GAME_WIDTH / 2 + 25, 46, "Yusaf Arcade", { fontFamily: FONT, fontSize: "46px", color: "#ffffff", fontStyle: "800" })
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
    this.hint = this.add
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
    const names = PAGE_NAMES[tab];
    const page = names ? pageOf[tab] : 0;
    this.hint.setVisible(!names);
    if (names) {
      names.forEach((name, p) => {
        const w = names.length === 3 ? 250 : 270;
        const x = GAME_WIDTH / 2 + (p - (names.length - 1) / 2) * (w + 20);
        const g = this.add.graphics();
        drawPill(g, x, 502, w, 50, page === p ? 0x6d45a7 : 0x46386d);
        const label = this.add.text(x, 502, name, { fontFamily: FONT, fontSize: "21px", fontStyle: "800", color: "#fff" }).setOrigin(0.5);
        const hit = this.add.rectangle(x, 502, w, 70, 0, 0.001).setInteractive({ useHandCursor: true });
        hit.on("pointerdown", () => { pageOf[tab] = p; this.show(tab); });
        this.content.push(g, label, hit);
      });
    } else if (note) {
      this.content.push(this.add.text(GAME_WIDTH / 2, 150, note, { fontFamily: FONT, fontSize: "16px", color: "#cfc6f5", fontStyle: "600" }).setOrigin(0.5));
    }
    const visible = names ? games.slice(page * 9, page * 9 + 9) : games;
    const atlas = games === ARENA ? "arena-covers" : COVERS[tab];
    const frames = this.textures.exists(atlas) ? this.textures.get(atlas).frameTotal - 1 : 0;
    visible.forEach(([title, sub, color, key], i) => {
      const rowStart = Math.floor(i / 3) * 3;
      const inRow = Math.min(3, visible.length - rowStart);
      const x = GAME_WIDTH / 2 + ((i % 3) - (inRow - 1) / 2) * 310;
      const y = names ? 198 + Math.floor(i / 3) * 106 : 214 + Math.floor(i / 3) * 112;
      const frame = games === BOARD && key === "Bhabhi" ? 5 : i + page * 9 - (games === BOARD && key === "Babytula" ? 1 : 0);
      // A game whose cover is not on the sheet yet gets a plain colour card.
      if (frame < frames) this.makeCoverCard(x, y, atlas, frame, title, sub, key);
      else this.makePlayButton(x, y, title, sub, color, () => this.scene.start(key));
    });
  }

  private makeCoverCard(x: number, y: number, atlas: string, frame: number, title: string, subtitle: string, key: string): void {
    const cover = this.add.image(0, 0, atlas, frame).setDisplaySize(292, 98);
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
