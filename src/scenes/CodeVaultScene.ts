import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { makeVault, score, type Vault } from "../games/labs/codevault";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeButton } from "../ui/arcadeKit";

const GEMS = [0xff6b7a, 0x4fb3ff, 0xffd23f, 0x52d68a, 0xc58cff, 0xff9f43];
const LETTERS = "RBYGPO";
const INK = "#3a2350";

interface Row { guess: number[]; mark: [number, number]; clue: boolean }

export class CodeVaultScene extends WorkshopScene {
  private vault!: Vault;
  private rows: Row[] = [];
  private current: number[] = [];
  private slot = 0;
  private lost = false;

  constructor() {
    super("CodeVault", "Code Vault", "Crack the secret code of gems. After each guess the vault tells you\nhow many gems are right, and how many are in the wrong place.",
      [0x7a4b94, 0x2c1a40, 0xffd23f], "Master code-breaker!");
  }

  protected startMission(): void {
    this.vault = makeVault(this.tier, this.round, Math.random);
    this.rows = this.vault.clues.map(guess => ({ guess, mark: score(this.vault.secret, guess), clue: true }));
    this.current = Array<number>(this.vault.slots).fill(-1);
    this.slot = 0;
    this.lost = false;
    this.draw();
    this.feedback.setText(this.rows.length
      ? "Only one code fits every clue. Work it out before you guess!"
      : "Tap gems to build a guess, then tap Check.");
  }

  private used(): number { return this.rows.filter(row => !row.clue).length; }

  protected keyPress(key: string): void {
    const { slots, colours } = this.vault;
    if (this.lost) {
      if (key === "Enter" || key === " ") this.retry();
      return;
    }
    const gem = this.current[this.slot];
    if (key === "ArrowLeft") this.slot = (this.slot + slots - 1) % slots;
    else if (key === "ArrowRight") this.slot = (this.slot + 1) % slots;
    else if (key === "ArrowUp") return this.place((gem + 1) % colours, false);
    else if (key === "ArrowDown") return this.place(gem < 0 ? colours - 1 : (gem + colours - 1) % colours, false);
    else if (key === "Backspace" || key === "Delete") return this.erase();
    else if (key === "Enter" || key === " ") return this.check();
    else if (Number(key) >= 1 && Number(key) <= colours) return this.place(Number(key) - 1, true);
    this.draw();
  }

  private retry(): void {
    this.startMission();
  }

  private place(gem: number, advance: boolean): void {
    if (!this.playing || this.lost) return;
    const twin = this.current.indexOf(gem);
    if (!this.vault.repeats && twin >= 0 && twin !== this.slot) {
      this.current[twin] = -1;
      this.feedback.setText("Each gem is used only once in this code, so it moved.");
    }
    this.current[this.slot] = gem;
    gameAudio.playNote(300 + gem * 45);
    if (advance && this.slot < this.vault.slots - 1) this.slot++;
    this.draw();
  }

  private erase(): void {
    if (!this.playing || this.lost) return;
    if (this.current[this.slot] < 0 && this.slot > 0) this.slot--;
    this.current[this.slot] = -1;
    this.draw();
  }

  private check(): void {
    if (!this.playing || this.lost) return;
    const { secret, slots, guesses } = this.vault;
    if (this.current.includes(-1)) {
      this.feedback.setText("Fill every slot before you check.");
      return;
    }
    const mark = score(secret, this.current);
    this.rows.push({ guess: [...this.current], mark, clue: false });
    this.current = Array<number>(slots).fill(-1);
    this.slot = 0;
    const left = guesses - this.used();
    if (mark[0] === slots) {
      gameAudio.coin();
      this.draw();
      this.finishMission(`Click! The vault opened on guess ${this.used()}.`);
      return;
    }
    if (left <= 0) {
      this.lost = true;
      gameAudio.hit();
      this.feedback.setText("Out of guesses. The code is shown. Try this mission again with a new code.");
    } else {
      this.feedback.setText(`${mark[0]} in the right place, ${mark[1]} right gem but wrong place. ${left} ${left === 1 ? "guess" : "guesses"} left.`);
    }
    this.draw();
  }

  /** Each colour has its own shape, so the gems can be told apart without colour. */
  private gem(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, gem: number, letter = false): void {
    const shape = (dy: number): void => {
      if (gem === 0) return void g.fillCircle(x, y + dy, r * 0.92);
      if (gem === 1) return void g.fillRoundedRect(x - r * 0.82, y - r * 0.82 + dy, r * 1.64, r * 1.64, r * 0.3);
      // Triangle, diamond, star, hexagon: [points, first angle, radius of every other point].
      const [n, turn, inner] = [[3, -Math.PI / 2, 1], [4, -Math.PI / 2, 1], [10, -Math.PI / 2, 0.52], [6, 0, 1]][gem - 2];
      const cy = y + dy + (gem === 2 ? r * 0.18 : 0);
      g.fillPoints(Array.from({ length: n }, (_, i) => {
        const a = turn + i * Math.PI * 2 / n, k = i % 2 ? inner : 1;
        return new Phaser.Math.Vector2(x + Math.cos(a) * r * k, cy + Math.sin(a) * r * k);
      }), true);
    };
    g.fillStyle(0x160c22, 0.35);
    shape(r * 0.12);
    g.fillStyle(GEMS[gem]);
    shape(0);
    g.fillStyle(0xffffff, 0.45).fillCircle(x - r * 0.28, y - r * 0.3, r * 0.16);
    if (letter) this.label(x, y + (gem === 2 ? r * 0.22 : 0), LETTERS[gem], Math.max(15, r * 0.6), "#2a1838");
  }

  private draw(): void {
    this.board.removeAll(true);
    const { slots, colours, repeats, guesses, secret } = this.vault;
    const g = this.art();
    // Rules card.
    g.fillStyle(0x160c22, 0.3).fillRoundedRect(31, 98, 236, 346, 24);
    g.fillStyle(0xf8f1ff).fillRoundedRect(27, 92, 236, 346, 24);
    g.fillStyle(0xe4d3f7).fillRoundedRect(41, 106, 208, 48, 14);
    this.label(145, 130, "How to read clues", 22, INK);
    g.fillStyle(0x3a2350).fillCircle(62, 190, 11);
    this.label(160, 190, "right gem in the\nright place", 17, INK);
    g.lineStyle(4, 0x3a2350).strokeCircle(62, 244, 9);
    this.label(160, 244, "right gem, but in\nthe wrong place", 17, INK);
    this.label(145, 304, repeats ? `${colours} gems. A gem can\nappear more than once!` : `${colours} gems. Each is used\nat most once.`, 17, INK);
    const left = guesses - this.used();
    g.fillStyle(left <= 1 ? 0xc0392b : 0x7a4b94).fillRoundedRect(41, 362, 208, 56, 14);
    this.label(145, 390, left === 1 ? "Last guess!" : `${left} guesses left`, 22);

    // Guess history.
    const total = this.vault.clues.length + guesses, pitch = Math.min(46, 368 / total), r = Math.min(15, pitch * 0.36);
    g.fillStyle(0x160c22, 0.3).fillRoundedRect(284, 92, 314, 380, 22);
    g.fillStyle(0x3d2757).fillRoundedRect(280, 86, 314, 380, 22);
    for (let i = 0; i < total; i++) {
      const y = 92 + pitch * (i + 0.5), row = this.rows[i];
      const live = i === this.rows.length && !this.lost && this.playing;
      g.fillStyle(row?.clue ? 0x6b4a8c : 0x4f3470).fillRoundedRect(290, y - pitch / 2 + 3, 294, pitch - 6, 10);
      if (live) g.lineStyle(3, 0xffd23f).strokeRoundedRect(290, y - pitch / 2 + 3, 294, pitch - 6, 10);
      this.label(312, y, row?.clue ? "clue" : String(i + 1 - this.vault.clues.length), 15, "#e9dcf7");
      for (let s = 0; s < slots; s++) {
        const x = 356 + s * 38, gem = row ? row.guess[s] : live ? this.current[s] : -1;
        if (gem >= 0) this.gem(g, x, y, r, gem);
        else g.fillStyle(0x2c1a40).fillCircle(x, y, r * 0.7);
      }
      if (row) {
        g.fillStyle(0xffffff).fillCircle(516, y, 8);
        this.label(534, y, String(row.mark[0]), 18);
        g.lineStyle(3, 0xffffff).strokeCircle(556, y, 7);
        this.label(574, y, String(row.mark[1]), 18);
      }
    }

    // Build area.
    g.fillStyle(0x160c22, 0.3).fillRoundedRect(614, 92, 330, 380, 22);
    g.fillStyle(0xf8f1ff).fillRoundedRect(610, 86, 330, 380, 22);
    const slotX = (s: number): number => 775 + (s - (slots - 1) / 2) * 78;
    this.label(775, 106, this.lost ? "The secret code was" : "Your guess", 19, INK);
    for (let s = 0; s < slots; s++) {
      const x = slotX(s), gem = this.lost ? secret[s] : this.current[s];
      g.fillStyle(0xe4d3f7).fillRoundedRect(x - 35, 120, 70, 70, 16);
      if (!this.lost && s === this.slot) g.lineStyle(4, 0xff9f43).strokeRoundedRect(x - 35, 120, 70, 70, 16);
      if (gem >= 0) this.gem(g, x, 155, 26, gem, true);
      if (this.lost) continue;
      const hit = this.add.zone(x, 155, 78, 76).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => {
        if (this.slot === s && this.current[s] >= 0) this.current[s] = -1;
        this.slot = s;
        this.draw();
      });
      this.board.add(hit);
    }
    if (this.lost) {
      this.label(775, 262, "So close! Every clue you\ncollected was true.\nA new code is waiting.", 19, INK);
      this.board.add(makeButton(this, 775, 372, 250, 64, "Try a new code", 0x7a4b94, () => this.retry(), 22).container);
      return;
    }
    this.label(775, 208, "Tap a gem to place it", 16, INK);
    const perRow = colours <= 4 ? 4 : 3, rowsOfGems = Math.ceil(colours / perRow);
    for (let c = 0; c < colours; c++) {
      const inRow = Math.min(perRow, colours - Math.floor(c / perRow) * perRow);
      const x = 775 + (c % perRow - (inRow - 1) / 2) * (perRow === 4 ? 78 : 92);
      const y = (rowsOfGems === 1 ? 296 : 258) + Math.floor(c / perRow) * 76;
      g.fillStyle(0x160c22, 0.22).fillCircle(x, y + 4, 34);
      g.fillStyle(0xffffff).fillCircle(x, y, 34);
      this.gem(g, x, y, 23, c, true);
      const hit = this.add.zone(x, y, 76, 74).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => this.place(c, true));
      this.board.add(hit);
    }
    this.board.add(makeButton(this, 684, 424, 124, 54, "Erase", 0x9a86ad, () => this.erase(), 20).container);
    this.board.add(makeButton(this, 850, 424, 164, 54, "Check", 0x1f9d6b, () => this.check(), 23).container);
    this.label(437, 480, `Keyboard   ·   Arrows   ·   1 to ${colours} gems   ·   Enter checks`, 15);
  }
}
