import { gameAudio } from "../audio/sfx";
import { WorkshopScene } from "../games/learning/WorkshopScene";
import { soundAnchor, soundChoices, wordDeck, type OrchardWord } from "../games/learning/workshopRounds";

export class SoundOrchardScene extends WorkshopScene {
  private words: OrchardWord[] = [];
  private slot = 0;
  private fruit: string[] = [];

  constructor() {
    super("SoundOrchard", {
      title: "Sound Orchard", intro: "Name the picture. Pick sound chunks from the tree to grow its word.",
      easy: "Short words", challenge: "Tricky blends", complete: "Harvest complete!",
      rounds: 5, top: 0x41705b, bottom: 0x143d39, accent: 0x337353,
    });
  }

  protected drawBackdrop(): void {
    const g = this.add.graphics().setDepth(-100);
    for (const [x, y, r] of [[0, 145, 126], [98, 93, 77], [947, 142, 143], [853, 78, 78]]) {
      g.fillStyle(0x315a40).fillCircle(x, y, r);
      g.fillStyle(0x86a564, 0.48).fillEllipse(x + 18, y + 35, 33, 12);
      g.fillStyle(0xeaa477, 0.8).fillCircle(x + 26, y + 5, 9);
    }
    g.fillStyle(0x254f3f).fillEllipse(105, 530, 720, 240);
    g.fillStyle(0x1a4239).fillEllipse(784, 525, 880, 215);
    this.events.once("shutdown", () => window.speechSynthesis?.cancel());
  }

  protected startDeck(): void { this.words = wordDeck(this.tier); }

  protected startRound(): void {
    this.slot = 0;
    this.fruit = soundChoices(this.words[this.round], this.slot);
    this.message = "Pick the first chunk. Tap an apple or use keys 1–3.";
  }

  protected drawBoard(): void {
    const w = this.words[this.round];
    this.panel(146, 84, 668, 116, 0xfff3d3, 26);
    this.label(219, 140, w.picture, 63);
    this.label(520, 141, w.clue, 29, "#293f37", 530);
    const gap = 105;
    const g = this.art();
    w.chunks.forEach((chunk, i) => {
      const x = 480 + (i - (w.chunks.length - 1) / 2) * gap;
      g.fillStyle(i < this.slot ? 0xe2efbc : 0x244e42).fillRoundedRect(x - 47, 220, 94, 64, 12);
      g.lineStyle(i === this.slot ? 4 : 2, i === this.slot ? 0xffcc7a : 0x99ae79).strokeRoundedRect(x - 47, 220, 94, 64, 12);
      this.label(x, 251, i < this.slot ? chunk : "·", 33, i < this.slot ? "#22482f" : "#a3bd96");
    });
    if (this.solved) {
      this.label(480, 358, w.chunks.join(""), 54, "#ffedb3");
      return;
    }
    g.lineStyle(9, 0x916c47).lineBetween(165, 315, 795, 305);
    this.fruit.forEach((chunk, i) => {
      const x = 270 + 210 * i;
      g.lineStyle(6, 0x654c36).lineBetween(x + 6, 310, x, 344);
      g.fillStyle(0xabc978).fillEllipse(x + 14, 326, 27, 12);
      g.fillStyle(0x933a36).fillEllipse(x, 378, 114, 85);
      g.fillStyle(0xce5e47).fillEllipse(x - 5, 371, 107, 77);
      g.fillStyle(0xf3a479).fillEllipse(x - 35, 351, 14, 7);
      this.label(x, 369, chunk, 36);
      this.label(x, 401, String(i + 1), 15, "#fff4d9");
      this.target(x, 374, 132, 96, String(i + 1), () => this.pick(i));
    });
    this.button(805, 478, 230, 70, "Name it  ·  N", 0x30645b, () => this.nameWord(), "n");
  }

  private pick(i: number): void {
    const w = this.words[this.round];
    const target = w.chunks[this.slot];
    if (this.fruit[i] !== target) {
      this.message = `Try “${target}” as in “${soundAnchor(target)}”. Say it, then pick its apple.`;
    } else {
      this.slot++;
      if (this.slot === w.chunks.length) {
        this.complete(`Blend it together!  ${w.chunks.join("  +  ")}  =  ${w.chunks.join("")}.`);
        return;
      }
      gameAudio.jump();
      this.fruit = soundChoices(w, this.slot);
      this.message = this.slot + 1 === w.chunks.length ? "Which chunk finishes the word?" : "Which sound chunk comes next?";
    }
    this.render();
  }

  private nameWord(): void {
    const name = this.words[this.round].chunks.join("");
    this.message = `It’s “${name}”. Say it slowly and find the next chunk.`;
    this.render();
    if (typeof SpeechSynthesisUtterance === "undefined" || !window.speechSynthesis) return;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(v => v.localService && v.lang === "en-AU") ?? voices.find(v => v.localService && v.lang.startsWith("en"));
    if (!voice) return;
    const saying = new SpeechSynthesisUtterance(name);
    saying.voice = voice;
    saying.rate = 0.8;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(saying);
  }
}
