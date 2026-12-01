import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { makeChain, tryLink, type ChainMission, type Organism } from "../games/labs/foodChain";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#1d3b2a";
const LEAF = 0x5dbb63;
const CREAM = 0xfdf8e4;

export class FoodChainScene extends WorkshopScene {
  private mission!: ChainMission;
  private built = 0;
  private asking = false;
  private wrongPick = -1;

  constructor() {
    super("FoodChain", "Food Chain Builder", "Tap the living things in order, from the producer to the top predator.\nChallenge hides animals from other habitats among the cards.",
      [0x2f7d4f, 0x143524, 0xf6c453], "Ecologist!");
  }

  protected startMission(): void {
    this.mission = makeChain(this.tier, this.round, Math.random);
    this.built = 0;
    this.asking = false;
    this.wrongPick = -1;
    this.draw();
    this.feedback.setText(`Who starts the chain? Tap a card, or press its number.${this.tier ? " Some cards do not belong here." : ""}`);
  }

  protected keyPress(key: string): void {
    if (!/^[1-8]$/.test(key)) return;
    const index = Number(key) - 1;
    if (this.asking) this.answer(index);
    else if (index < this.mission.cards.length) this.tap(this.mission.cards[index]);
  }

  private tap(card: Organism): void {
    const { chain, quiz } = this.mission;
    if (!this.playing || this.asking || chain.indexOf(card) >= 0 && chain.indexOf(card) < this.built) return;
    const result = tryLink(this.mission, this.built, card);
    if (!result.ok) {
      gameAudio.playNote(150);
      this.feedback.setText(result.msg);
      return;
    }
    gameAudio.playNote(392 + this.built * 60);
    this.built++;
    if (this.built < chain.length) {
      this.draw();
      this.feedback.setText(`${result.msg} What eats ${card.plural}?`);
    } else if (quiz) {
      this.asking = true;
      this.draw();
      this.feedback.setText("Chain complete! Now think like an ecologist. Tap an answer, or press 1, 2 or 3.");
    } else {
      gameAudio.coin();
      this.draw();
      this.finishMission(`Chain complete! Energy flows from ${chain[0].plural} all the way up to ${chain[chain.length - 1].plural}.`);
    }
  }

  private answer(index: number): void {
    const quiz = this.mission.quiz;
    if (!this.playing || !quiz || index >= quiz.options.length) return;
    if (index !== quiz.correct) {
      gameAudio.playNote(150);
      this.wrongPick = index;
      this.draw();
      this.feedback.setText("Not quite. Follow the arrows: who loses food, and who is no longer eaten?");
      return;
    }
    gameAudio.coin();
    this.wrongPick = -1;
    this.draw(true);
    this.finishMission(`Correct! ${quiz.why}`);
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", onTap);
    this.board.add(hit);
  }

  private draw(solved = false): void {
    this.board.removeAll(true);
    const g = this.art();
    const { chain, cards, habitat, emoji, quiz } = this.mission;
    const n = chain.length;

    // Habitat banner with a little sun and hills.
    g.fillStyle(CREAM).fillRoundedRect(40, 84, 880, 50, 16);
    g.fillStyle(0xf6c453).fillCircle(78, 109, 14);
    this.ladybird(g, 884, 109);
    this.label(480, 109, `${emoji}  ${habitat} food chain  ·  the arrow means "is eaten by"`, 21, INK);

    if (this.asking && quiz) {
      this.label(480, 166, chain.map(o => `${o.emoji} ${o.name}`).join("  →  "), n > 4 ? 17 : 20).setWordWrapWidth(900);
      g.fillStyle(CREAM).fillRoundedRect(40, 196, 880, 62, 16);
      this.label(480, 227, quiz.question, 21, INK).setWordWrapWidth(850);
      quiz.options.forEach((option, i) => {
        const y = 296 + i * 68;
        const fill = solved && i === quiz.correct ? 0x8fe3a2 : i === this.wrongPick ? 0xf2b8a8 : 0xffffff;
        g.fillStyle(0x0d2417, 0.45).fillRoundedRect(100, y - 26, 760, 60, 14);
        g.fillStyle(fill).fillRoundedRect(100, y - 30, 760, 60, 14);
        g.fillStyle(0x2f7d4f).fillCircle(136, y, 19);
        this.label(136, y, String(i + 1), 20);
        this.label(500, y, option, 21, INK);
        this.zone(480, y, 760, 66, () => this.answer(i));
      });
      return;
    }

    // Chain slots, producer on the left.
    const pitch = n > 4 ? 176 : 200;
    chain.forEach((link, i) => {
      const x = 480 + (i - (n - 1) / 2) * pitch;
      const filled = i < this.built;
      g.fillStyle(filled ? CREAM : 0x1b4a31).fillRoundedRect(x - 62, 150, 124, 112, 16);
      g.lineStyle(4, i === this.built ? 0xf6c453 : filled ? LEAF : 0x4d8a66).strokeRoundedRect(x - 62, 150, 124, 112, 16);
      if (filled) {
        this.label(x, 192, link.emoji, 44);
        this.label(x, 240, link.name, 16, INK).setWordWrapWidth(118).setLineSpacing(-4);
      } else {
        this.label(x, 198, "?", 40, i === this.built ? "#f6c453" : "#7fb394");
        if (i === 0 || i === n - 1) this.label(x, 242, i ? "top predator" : "producer", 15, "#d7f0dd");
      }
      if (i < n - 1) {
        const ax = x + pitch / 2;
        g.fillStyle(i < this.built - 1 ? 0xf6c453 : 0x4d8a66).fillRect(ax - 20, 203, 26, 7).fillTriangle(ax + 4, 194, ax + 4, 219, ax + 22, 206);
      }
    });

    // Organism cards.
    const m = cards.length;
    cards.forEach((card, i) => {
      const x = 480 + (i - (m - 1) / 2) * 114;
      const used = chain.indexOf(card) >= 0 && chain.indexOf(card) < this.built;
      if (used) {
        g.lineStyle(3, 0x4d8a66).strokeRoundedRect(x - 52, 296, 104, 150, 14);
        return;
      }
      g.fillStyle(0x0d2417, 0.45).fillRoundedRect(x - 52, 302, 104, 150, 14);
      g.fillStyle(0xffffff).fillRoundedRect(x - 52, 296, 104, 150, 14);
      g.fillStyle(LEAF).fillRoundedRect(x - 52, 296, 104, 12, { tl: 14, tr: 14, bl: 0, br: 0 });
      this.label(x, 350, card.emoji, 48);
      this.label(x, 412, card.name, 16, INK).setWordWrapWidth(100).setLineSpacing(-4);
      this.label(x - 38, 322, String(i + 1), 15, "#5b7a66");
      this.zone(x, 372, 112, 156, () => this.tap(card));
    });
  }

  /** A ladybird that sits at the corner of the card table. */
  private ladybird(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(0x1d1d1d).fillCircle(x + 11, y, 6);
    g.fillStyle(0xd83a3a).fillEllipse(x, y, 22, 17);
    g.lineStyle(2, 0x1d1d1d).lineBetween(x - 10, y, x + 8, y);
    g.fillStyle(0x1d1d1d).fillCircle(x - 3, y - 4, 2).fillCircle(x - 3, y + 4, 2).fillCircle(x + 4, y - 4, 2);
  }
}
