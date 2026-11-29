import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { FREQUENCIES, makeMelody, NOTES, STAFF_POSITIONS } from "../games/workshop/rules";

const KEY_TINTS = [0xe8a89f, 0xf5bd83, 0xf2d789, 0xb6d593, 0x96d0cb, 0xafc7e7, 0xc9b6db];
const INK = "#242b46";

export class MelodyScene extends WorkshopScene {
  private phrase: number[] = [];
  private current = 0;
  private last = -1;
  private missed = false;

  constructor() {
    super("Melody", "Melody Trail", "Read the notes from left to right and play the matching letter keys.\nEach key shows its place on the treble staff. You can play with the sound off.",
      [0x454267, 0x252b46, 0xe9b967], "Trail musician!");
  }

  protected startMission(): void {
    this.phrase = makeMelody(this.tier, this.round, Math.random);
    this.current = 0;
    this.last = -1;
    this.missed = false;
    this.drawSong();
    this.feedback.setText("Tap a key or press its letter. Count lines from the bottom.");
  }

  protected keyPress(key: string): void {
    const index = NOTES.findIndex(note => note === key.toUpperCase());
    if (index >= 0) this.play(index);
  }

  private play(index: number): void {
    if (!this.playing) return;
    gameAudio.playNote(FREQUENCIES[index]);
    this.last = index;
    const expected = this.phrase[this.current];
    this.missed = index !== expected;
    if (this.missed) {
      this.feedback.setText(`You played ${NOTES[index]}. Look for ${STAFF_POSITIONS[expected]} and try again.`);
    } else {
      this.current++;
      this.feedback.setText(`${NOTES[index]}! Follow the gold marker to the next note.`);
    }
    this.drawSong();
    if (this.current === this.phrase.length) {
      this.finishMission(`You played  ${this.phrase.map(n => NOTES[n]).join(" · ")}`);
    }
  }

  private drawSong(): void {
    this.board.removeAll(true);
    const g = this.art();
    g.fillStyle(0xf8f0dc).fillRoundedRect(30, 82, 900, 254, 24);
    g.fillStyle(0xe9ddc4).fillRect(54, 94, 6, 228);
    this.label(480, 115, this.current === this.phrase.length ? "Phrase complete!" : `Play note ${this.current + 1} of ${this.phrase.length}`, 23, INK);
    const xs = this.phrase.map((_, i) => 205 + i * (640 / (this.phrase.length - 1)));
    if (this.current < xs.length) {
      const x = xs[this.current];
      g.fillStyle(0xf1cb83).fillRoundedRect(x - 30, 149, 60, 170, 15);
      g.fillStyle(0x9e5a20).fillTriangle(x - 7, 151, x + 7, 151, x, 161);
    }
    for (let i = 0; i < 5; i++) {
      g.lineStyle(2, 0x64677b).lineBetween(77, 269 - i * 24, 890, 269 - i * 24);
    }
    g.lineStyle(3, 0x363a50).lineBetween(885, 173, 885, 269);
    g.lineStyle(5, 0x363a50).lineBetween(892, 173, 892, 269);
    // The G clef spirals around the second line, which marks G4.
    const clef = [[123, 254], [114, 248], [117, 237], [129, 234], [139, 241], [139, 254],
      [129, 265], [114, 266], [103, 255], [104, 240], [117, 221], [130, 201], [132, 181],
      [128, 165], [123, 171], [119, 190], [119, 211], [124, 237], [130, 271], [131, 283],
      [125, 290], [115, 290], [111, 284]];
    const points = new Phaser.Curves.Spline(clef.map(([x, y]) => new Phaser.Math.Vector2(x, y))).getPoints(92);
    g.lineStyle(4, 0x343849).strokePoints(points, false);
    g.fillStyle(0x343849).fillCircle(111, 283, 4);
    this.phrase.forEach((pitch, i) => {
      const x = xs[i], y = 293 - pitch * 12;
      const color = i < this.current ? 0x217263 : i === this.current ? 0x873919 : 0x343849;
      if (pitch === 0) g.lineStyle(2, color).lineBetween(x - 24, y, x + 24, y);
      g.fillStyle(color).fillEllipse(x, y, 28, 19);
      if (pitch >= 6) g.lineStyle(3, color).lineBetween(x - 12, y, x - 12, y + 48);
      else g.lineStyle(3, color).lineBetween(x + 12, y, x + 12, y - 48);
      if (this.tier === 0 && (this.round < 2 || i < this.current)) this.label(x, 315, NOTES[pitch], 16, INK);
    });
    this.label(480, 357, "Treble staff   ·   C through B", 19);
    NOTES.forEach((note, i) => {
      const x = 46 + i * 126, y = 380;
      const active = this.last === i;
      const width = 112;
      g.fillStyle(0x151b30).fillRoundedRect(x, y + 5, width, 85, 12);
      g.fillStyle(KEY_TINTS[i]).fillRoundedRect(x, y, width, 84, 12);
      g.fillStyle(0xffffff, 0.25).fillRoundedRect(x + 5, y + 4, width - 10, 10, 4);
      if (active) g.lineStyle(4, this.missed ? 0x813d33 : 0x215d4a).strokeRoundedRect(x + 3, y + 3, width - 6, 78, 9);
      this.label(x + width / 2, y + 32, note, 30, INK);
      this.label(x + width / 2, y + 63, STAFF_POSITIONS[i], 16, INK);
      const hit = this.add.zone(x + width / 2, y + 42, width, 84).setInteractive({ useHandCursor: true });
      hit.on("pointerdown", () => this.play(i));
      this.board.add(hit);
    });
  }
}
