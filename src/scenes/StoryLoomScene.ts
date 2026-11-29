import { gameAudio } from "../audio/sfx";
import { WorkshopScene } from "../games/learning/WorkshopScene";
import { firstMisplaced, shuffleStory, storyDeck, type LoomStory } from "../games/learning/workshopRounds";

const DYES = [0xbb7056, 0x337f7b, 0x9d6c95, 0x527ab0];

export class StoryLoomScene extends WorkshopScene {
  private stories: LoomStory[] = [];
  private order: number[] = [];
  private selected: number | null = null;
  private clueSlot = -1;
  private colours: number[] = [];

  constructor() {
    super("StoryLoom", {
      title: "Story Loom", intro: "Read across the loom. Tap two story cards to swap their places.",
      easy: "Three events", challenge: "Four events", complete: "Stories woven!",
      rounds: 4, top: 0x5d4e70, bottom: 0x352d47, accent: 0x317572,
    });
  }

  protected drawBackdrop(): void {
    const g = this.add.graphics().setDepth(-100);
    g.lineStyle(1, 0xf4d7ae, 0.09);
    for (let x = 0; x < 960; x += 12) g.lineBetween(x, 0, x, 540);
    for (let y = 0; y < 540; y += 13) g.lineBetween(0, y, 960, y);
    g.fillStyle(0xbd9471).fillRoundedRect(14, 183, 932, 18, 8).fillRoundedRect(14, 395, 932, 18, 8);
    for (let x = 43; x < 938; x += 18) {
      g.lineStyle(2, 0xf1d5ab, 0.62).lineBetween(x, 181, x, 415);
    }
  }

  protected startDeck(): void { this.stories = storyDeck(this.tier); }

  protected startRound(): void {
    const story = this.stories[this.round];
    this.order = shuffleStory(story, this.round);
    this.selected = null;
    this.clueSlot = -1;
    this.colours = [...DYES.slice(this.round), ...DYES.slice(0, this.round)];
    this.message = `Tap two cards to swap them, or use keys 1–${this.order.length}.`;
  }

  protected drawBoard(): void {
    const story = this.stories[this.round];
    this.label(480, 106, story.title, 37, "#fff0d6");
    const n = this.order.length;
    const spacing = Math.min(267, 890 / n);
    const width = spacing - 14;
    this.order.forEach((beat, i) => {
      const x = 480 + (i - (n - 1) / 2) * spacing;
      const selected = this.selected === i;
      const g = this.art();
      const y = selected ? 178 : 188;
      g.fillStyle(0x32283e).fillRoundedRect(x - width / 2 + 3, y + 7, width, 211, 13);
      g.fillStyle(selected ? 0xffe6a4 : 0xfff3db).fillRoundedRect(x - width / 2, y, width, 211, 13);
      if (selected || this.clueSlot === i) {
        g.lineStyle(5, selected ? 0xffc456 : 0xe89c78).strokeRoundedRect(x - width / 2, y, width, 211, 13);
      }
      const color = this.colours[beat];
      g.fillStyle(color).fillRoundedRect(x - width / 2 + 7, y + 8, width - 14, 29, 7);
      for (let stitch = x - width / 2 + 20; stitch < x + width / 2 - 18; stitch += 14) {
        g.lineStyle(2, 0xffffff, 0.65).lineBetween(stitch, y + 29, stitch + 6, y + 17);
      }
      this.label(x, 154, i === 0 ? "1  ·  Start" : i === n - 1 ? `${n}  ·  End` : String(i + 1), 21, "#fff0d6");
      this.label(x, y + 117, story.beats[beat], n === 4 ? 24 : 27, "#342d42", width - 21);
      if (!this.solved) this.target(x, y + 106, width, 211, String(i + 1), () => this.select(i));
    });
    if (!this.solved) this.button(805, 478, 230, 70, "Check order  ↵", 0x357975, () => this.check(), "enter");
  }

  private select(i: number): void {
    this.clueSlot = -1;
    if (this.selected === null) {
      this.selected = i;
      this.message = `Card ${i + 1} is lifted. Choose its swap partner.`;
    } else {
      const first = this.selected;
      [this.order[first], this.order[i]] = [this.order[i], this.order[first]];
      this.selected = null;
      this.message = "Read from start to end. Does each event lead to the next?";
      if (first !== i) gameAudio.jump();
    }
    this.render();
  }

  private check(): void {
    this.selected = null;
    this.clueSlot = firstMisplaced(this.order);
    if (this.clueSlot < 0) {
      this.complete("Your story is in order. Read it from start to end!");
      return;
    }
    const story = this.stories[this.round];
    this.message = `Card ${this.clueSlot + 1}: ${story.hints[this.clueSlot]}`;
    this.render();
  }
}
