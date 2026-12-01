import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { CLASSES, fits, joinTiles, makeMission, strike, type Mission } from "../games/labs/grammar";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#2b1a12";
const EMBER = 0xff8a3c;
const IRON = 0x4a4f5c;
const PAPER = 0xfff3df;

export class GrammarScene extends WorkshopScene {
  private mission!: Mission;
  /** Hammer: tiles picked. Forge: tiles already used. */
  private marked = new Set<number>();
  /** Forge: the tiles placed so far, in order. */
  private built: string[] = [];
  private cursor = 0;
  private misses = 0;

  constructor() {
    super("Grammar", "Sentence Forge", "Hammer the nouns, verbs and adjectives, then forge mixed-up words into a sentence.\nChallenge adds adverbs, pronouns, prepositions, conjunctions and punctuation.",
      [0x7a2f1d, 0x24130f, EMBER], "Master wordsmith!");
  }

  protected startMission(): void {
    this.mission = makeMission(this.tier, this.round, Math.random);
    this.marked = new Set();
    this.built = [];
    this.cursor = 0;
    this.misses = 0;
    this.draw();
    this.feedback.setText(this.mission.kind === "hammer"
      ? "Tap words to heat them, then press Strike. Keys: arrows, Space, Enter."
      : "Tap the tiles in the order that makes a sentence. Keys: arrows and Space.");
  }

  private get tiles(): string[] {
    return this.mission.kind === "hammer" ? this.mission.words.map(w => w.text) : this.mission.tiles;
  }

  protected keyPress(key: string): void {
    const count = this.tiles.length;
    if (key === "ArrowLeft" || key === "ArrowRight") {
      this.cursor = (this.cursor + (key === "ArrowLeft" ? count - 1 : 1)) % count;
      this.draw();
    } else if (/^\d$/.test(key)) {
      const index = (Number(key) + 9) % 10;
      if (index < count) this.tap(index);
    } else if (key === " ") this.tap(this.cursor);
    else if (key === "Enter") {
      if (this.mission.kind === "hammer") this.hammer();
      else this.tap(this.cursor);
    }
  }

  private tap(index: number): void {
    if (!this.playing) return;
    this.cursor = index;
    const mission = this.mission;
    if (mission.kind === "hammer") {
      if (!this.marked.delete(index)) this.marked.add(index);
      gameAudio.playNote(this.marked.has(index) ? 440 : 330);
      this.draw();
      return;
    }
    if (this.marked.has(index)) return;
    const tile = mission.tiles[index];
    if (!fits(mission, this.built.length, tile)) {
      this.misses++;
      gameAudio.playNote(150);
      this.draw();
      const hint = this.misses >= 2 ? " The glowing tile comes next." : "";
      this.feedback.setText(this.built.length
        ? `"${tile}" does not fit after "${joinTiles(this.built)}". Read it aloud: what makes sense next?${hint}`
        : `"${tile}" cannot start it. A sentence begins with a capital letter.${hint}`);
      return;
    }
    this.marked.add(index);
    this.built.push(tile);
    this.misses = 0;
    gameAudio.playNote(392 + this.built.length * 30);
    if (this.built.length < mission.answer.length) {
      this.draw();
      this.feedback.setText("Good. Keep forging: what comes next?");
      return;
    }
    gameAudio.coin();
    this.draw(true);
    const comma = mission.answer.includes(",") ? " The comma shows where the first part ends." : "";
    this.finishMission(`Forged! A capital letter starts it and a full stop ends it.${comma}`);
  }

  private hammer(): void {
    if (!this.playing || this.mission.kind !== "hammer") return;
    const result = strike(this.mission, this.marked);
    if (!result.ok) {
      gameAudio.playNote(150);
      this.feedback.setText(result.msg);
      return;
    }
    gameAudio.coin();
    this.draw(true);
    this.finishMission(result.msg);
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", onTap);
    this.board.add(hit);
  }

  private draw(done = false): void {
    this.board.removeAll(true);
    const g = this.art();
    const mission = this.mission;
    const hammering = mission.kind === "hammer";

    // Order plate.
    g.fillStyle(PAPER).fillRoundedRect(40, 84, 880, 62, 16);
    g.lineStyle(4, EMBER).strokeRoundedRect(40, 84, 880, 62, 16);
    if (hammering) {
      const { name, job } = CLASSES[mission.cls];
      this.label(480, 103, `Hammer every ${name.toUpperCase()}`, 24, INK);
      this.label(480, 130, `${name[0].toUpperCase()}${name.slice(1)}: ${job}.`, 16, "#7a3a1a");
    } else {
      this.label(480, 115, "Forge the sentence: tap the tiles in the right order", 24, INK);
    }

    // Forge only: the bar on the anvil shows the sentence so far.
    let top = 214;
    if (!hammering) {
      g.fillStyle(0x140b08, 0.6).fillRoundedRect(60, 160, 840, 60, 14);
      g.lineStyle(3, done ? 0x8fe3a2 : EMBER).strokeRoundedRect(60, 160, 840, 60, 14);
      const text = joinTiles(this.built);
      this.label(480, 190, text || "…", text.length > 52 ? 20 : 25, done ? "#b9f5c6" : "#ffe2c2");
      top = 250;
    }

    // Lay the tiles out in centred rows.
    const tiles = this.tiles;
    const widths = tiles.map(t => Math.max(66, t.length * 15 + 34));
    const rows: number[][] = [[]];
    let used = 0;
    widths.forEach((w, i) => {
      if (used + w > 850 && rows[rows.length - 1].length) { rows.push([]); used = 0; }
      rows[rows.length - 1].push(i);
      used += w + 12;
    });
    const next = !hammering && this.misses >= 2 ? mission.answer[this.built.length] : undefined;
    rows.forEach((row, r) => {
      let x = 480 - (row.reduce((s, i) => s + widths[i] + 12, -12)) / 2;
      const y = top + r * 78 + 31;
      for (const i of row) {
        const w = widths[i], cx = x + w / 2;
        x += w + 12;
        const hot = this.marked.has(i);
        if (!hammering && hot) {
          g.lineStyle(3, 0x6b4a3a).strokeRoundedRect(cx - w / 2, y - 31, w, 62, 12);
          continue;
        }
        const fill = hammering && hot ? (done ? 0x8fe3a2 : EMBER) : tiles[i] === next ? 0xffd166 : PAPER;
        g.fillStyle(0x140b08, 0.55).fillRoundedRect(cx - w / 2, y - 26, w, 62, 12);
        g.fillStyle(fill).fillRoundedRect(cx - w / 2, y - 31, w, 62, 12);
        if (i === this.cursor && !done) g.lineStyle(4, 0xffffff).strokeRoundedRect(cx - w / 2 - 3, y - 34, w + 6, 68, 14);
        this.label(cx, y, tiles[i], 25, INK);
        this.zone(cx, y, w + 10, 72, () => this.tap(i));
      }
    });

    this.anvil(g, 118, 440, done);
    if (hammering) {
      g.fillStyle(0x4d1508).fillRoundedRect(370, 414, 220, 62, 16);
      g.fillStyle(done ? 0x2f9e6b : 0xd9480f).fillRoundedRect(370, 408, 220, 62, 16);
      this.label(480, 439, done ? "Struck!" : "Strike!", 27);
      this.zone(480, 440, 232, 72, () => this.hammer());
    }
  }

  /** The anvil in the corner; sparks fly when a mission is done. */
  private anvil(g: Phaser.GameObjects.Graphics, x: number, y: number, sparks: boolean): void {
    g.fillStyle(IRON).fillRoundedRect(x - 46, y - 18, 92, 20, 5).fillTriangle(x - 46, y - 18, x - 74, y - 12, x - 46, y - 4);
    g.fillRect(x - 16, y, 32, 14).fillRoundedRect(x - 36, y + 12, 72, 12, 4);
    g.fillStyle(0x777d8c).fillRect(x - 42, y - 18, 84, 4);
    if (!sparks) return;
    g.fillStyle(0xffd166);
    for (const [dx, dy, r] of [[-30, -40, 4], [-8, -54, 5], [18, -44, 4], [36, -30, 3], [2, -34, 3]]) g.fillCircle(x + dx, y + dy, r);
  }
}
