import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { addMenuButton, FONT, makeButton } from "../ui/arcadeKit";
import { deal, legal, play, type Card, type State } from "../games/bhabhi/rules";

const SUITS = ["♠", "♥", "♣", "♦"];
const NAMES = ["Asha", "Raj", "Mira", "Kabir", "Tara", "Aman"];
const SEATS = [{ x: 154, y: 179 }, { x: 294, y: 88 }, { x: 478, y: 80 }, { x: 664, y: 88 }, { x: 808, y: 179 }, { x: 792, y: 302 }];
const face = (c: Card) => (c.rank === 14 ? "A" : c.rank === 13 ? "K" : c.rank === 12 ? "Q" : c.rank === 11 ? "J" : String(c.rank)) + SUITS[c.suit];

export class BhabhiScene extends Phaser.Scene {
  private state!: State;
  private layer!: Phaser.GameObjects.Container;
  private effects!: Phaser.GameObjects.Container;
  private humans = 1;
  private hidden = false;
  private offset = 0;
  private busy = false;
  private keys = new Map<string, () => void>();
  private reduced = false;

  constructor() { super("Bhabhi"); }

  preload(): void {
    this.load.image("bhabhi-table", `${import.meta.env.BASE_URL}bhabhi/table.webp`);
    for (let i = 0; i < 6; i++) this.load.image(`bhabhi-player-${i}`, `${import.meta.env.BASE_URL}bhabhi/player${i}.webp`);
  }

  create(): void {
    setTouchChrome("hidden");
    this.data.set("softBackdrop", true);
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.add.image(480, 270, "bhabhi-table").setDisplaySize(960, 540);
    this.layer = this.add.container();
    this.effects = this.add.container().setDepth(45);
    const onKey = (event: KeyboardEvent) => {
      const action = this.keys.get(event.key.toLowerCase());
      if (action && !event.repeat) { event.preventDefault(); gameAudio.unlock(); action(); }
    };
    window.addEventListener("keydown", onKey);
    this.events.once("shutdown", () => window.removeEventListener("keydown", onKey));
    addMenuButton(this, () => this.scene.start("Menu"));
    this.showPicker();
  }

  private text(x: number, y: number, value: string, size: number, color = "#fff5df"): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, { fontFamily: FONT, fontSize: size, color, fontStyle: "800", align: "center", wordWrap: { width: 850 } }).setOrigin(0.5);
    t.setShadow(0, 2, "#102b1c", 3, true, true);
    this.layer.add(t);
    return t;
  }

  private panel(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics();
    g.fillStyle(0x082b22, 0.94).fillRoundedRect(x, y, w, h, 20);
    g.lineStyle(2, 0xb99b62, 0.9).strokeRoundedRect(x, y, w, h, 20);
    this.layer.add(g);
  }

  private button(x: number, y: number, w: number, label: string, action: () => void): void {
    const button = makeButton(this, x, y, w, 58, label, 0x286b56, action, 19);
    this.layer.add(button.container);
  }

  private showPicker(): void {
    this.layer.removeAll(true);
    this.panel(110, 63, 740, 456);
    this.text(480, 115, "Bhabhi Thulla", 43, "#f5d294");
    this.text(480, 175, "Follow suit, or throw a thulla.\nThe highest card of the led suit picks up the pile.", 21);
    this.text(480, 239, "How many people are playing on this device?", 20, "#d9e5cc");
    for (let n = 1; n <= 6; n++) {
      const x = 220 + ((n - 1) % 3) * 260, y = 321 + Math.floor((n - 1) / 3) * 92;
      this.button(x, y, 240, n === 1 ? "1 player · solo" : `${n} players · same iPad`, () => {
        gameAudio.unlock();
        this.humans = n;
        this.state = deal();
        this.hidden = n > 1 && this.state.turn < n;
        this.offset = 0;
        this.dealCards();
      });
    }
  }

  private dealCards(): void {
    this.busy = true;
    this.layer.removeAll(true);
    this.drawSeats();
    this.text(480, 236, "Dealing the cards…", 24, "#ffe3a3");
    if (this.reduced) {
      this.busy = false;
      this.render();
      return;
    }
    for (let i = 0; i < 18; i++) {
      const seat = SEATS[i % 6];
      const card = this.add.rectangle(480, 260, 30, 44, 0x9b342d).setStrokeStyle(2, 0xf4d9a4);
      this.effects.add(card);
      this.tweens.add({ targets: card, x: seat.x, y: seat.y + 20, angle: (i % 6 - 3) * 12, alpha: 0.3, duration: 300, delay: i * 55, ease: "Cubic.out", onComplete: () => card.destroy() });
    }
    this.time.delayedCall(1450, () => { this.busy = false; this.render(); });
  }

  private drawSeats(): void {
    const state = this.state;
    SEATS.forEach((seat, i) => {
      const active = state.turn === i && state.loser === null;
      const g = this.add.graphics();
      g.fillStyle(0x071f19, 0.76).fillRoundedRect(seat.x - 70, seat.y - 45, 140, 105, 17);
      g.lineStyle(active ? 3 : 1, active ? 0xf8cc77 : 0x9d8e61, 0.95).strokeRoundedRect(seat.x - 70, seat.y - 45, 140, 105, 17);
      this.layer.add(g);
      const portrait = this.add.image(seat.x, seat.y - 6, `bhabhi-player-${i}`).setDisplaySize(70, 70);
      this.layer.add(portrait);
      this.text(seat.x, seat.y + 38, `${i < this.humans ? "Player " + (i + 1) : NAMES[i]} · ${state.hands[i].length}`, 15, active ? "#ffde97" : "#e0e9d8");
      if (active && !this.reduced) this.tweens.add({ targets: portrait, scaleX: portrait.scaleX * 1.04, scaleY: portrait.scaleY * 1.04, duration: 800, yoyo: true, repeat: 1 });
    });
  }

  private render(): void {
    this.tweens.killTweensOf(this.layer.list);
    this.layer.removeAll(true);
    this.keys.clear();
    const s = this.state;
    this.drawSeats();

    if (s.loser !== null) {
      this.panel(220, 155, 520, 230);
      this.text(480, 205, `Player ${s.loser + 1} is the Bhabhi!`, 30, "#ffd48b");
      this.text(480, 250, "The other players got rid of their cards.", 20);
      this.button(350, 330, 220, "Play again", () => { this.state = deal(); this.hidden = this.humans > 1 && this.state.turn < this.humans; this.dealCards(); });
      this.button(610, 330, 220, "Board games", () => this.scene.start("Menu"));
      return;
    }

    if (this.hidden) {
      this.panel(235, 165, 490, 195);
      this.text(480, 211, `Player ${s.turn + 1}, pass the iPad`, 27, "#ffda90");
      this.text(480, 254, "Tap Ready when only you can see your cards.", 19);
      const ready = () => { this.hidden = false; this.render(); };
      this.button(480, 316, 200, "Ready", ready);
      this.keys.set("enter", ready);
      return;
    }

    this.text(478, 151, s.message || `${s.turn < this.humans ? "Player " + (s.turn + 1) : NAMES[s.turn]}'s turn`, 18, "#ffe2a9");
    s.pile.forEach((p, i) => {
      const x = 478 + (i - (s.pile.length - 1) / 2) * 66;
      const g = this.add.graphics();
      g.fillStyle(0x091d18, 0.55).fillRoundedRect(x - 28, 188, 58, 82, 7);
      g.fillStyle(0xfff7e5).fillRoundedRect(x - 30, 185, 58, 82, 7);
      this.layer.add(g);
      this.text(x - 1, 219, face(p.card), 25, p.card.suit % 2 ? "#ad3935" : "#223536").setShadow(0, 0, "#ffffff", 0);
      this.text(x, 280, `P${p.player + 1}`, 15);
    });

    if (s.turn >= this.humans) {
      this.text(480, 320, `${NAMES[s.turn]} is choosing a card…`, 20);
      this.busy = true;
      this.time.delayedCall(600, () => {
        if (!this.scene.isActive() || !this.busy) return;
        const options = legal(this.state);
        this.animatePlay(options[0], SEATS[this.state.turn].x, SEATS[this.state.turn].y);
      });
      return;
    }

    const hand = s.hands[s.turn], options = legal(s);
    this.offset = Math.min(this.offset, Math.max(0, hand.length - 8));
    this.text(478, 320, s.opening ? "Play the ace of spades" : s.pile.length ? "Follow the led suit if you can" : "Choose a card to lead", 19, "#ffe4aa");
    hand.slice(this.offset, this.offset + 8).forEach((card, i) => {
      const x = 165 + i * 90, valid = options.includes(card);
      const g = this.add.graphics();
      g.fillStyle(0x081c17, 0.65).fillRoundedRect(x - 34, 368, 72, 98, 8);
      g.fillStyle(valid ? 0xfff8e8 : 0xb4c0b0).fillRoundedRect(x - 36, 363, 72, 98, 8);
      if (valid) g.lineStyle(3, 0xe6c37e).strokeRoundedRect(x - 36, 363, 72, 98, 8);
      this.layer.add(g);
      this.text(x, 403, face(card), 27, card.suit % 2 ? "#ad3935" : "#213434").setShadow(0, 0, "#ffffff", 0);
      const zone = this.add.zone(x, 411, 84, 100).setInteractive();
      this.layer.add(zone);
      const choose = () => { if (!this.busy && valid) this.animatePlay(card, x, 410); };
      zone.on("pointerdown", choose);
      this.keys.set(String(i + 1), choose);
    });
    if (hand.length > 8) {
      const previous = () => { this.offset = Math.max(0, this.offset - 8); this.render(); };
      const next = () => { this.offset = Math.min(hand.length - 8, this.offset + 8); this.render(); };
      this.button(74, 411, 120, "‹ Cards", previous);
      this.button(886, 411, 120, "Cards ›", next);
      this.keys.set("arrowleft", previous);
      this.keys.set("arrowright", next);
    }
    this.text(480, 493, `Cards ${this.offset + 1}–${Math.min(hand.length, this.offset + 8)} of ${hand.length} · tap a gold-outlined card`, 17);
  }

  private animatePlay(card: Card, x: number, y: number): void {
    if (!this.busy) this.busy = true;
    const previous = this.state;
    const next = play(previous, card);
    if (next === previous) { this.busy = false; return; }
    gameAudio.jump();
    const token = this.add.container(x, y);
    const bg = this.add.graphics().fillStyle(0xfff7e5).fillRoundedRect(-30, -42, 60, 84, 8);
    const label = this.add.text(0, 0, face(card), { fontFamily: FONT, fontSize: "25px", fontStyle: "800", color: card.suit % 2 ? "#ad3935" : "#223536" }).setOrigin(0.5);
    token.add([bg, label]);
    this.effects.add(token);
    const after = () => {
      token.destroy();
      const thulla = next.message.startsWith("Thulla!");
      this.state = next;
      this.offset = 0;
      const finish = () => {
        this.busy = false;
        this.hidden = this.humans > 1 && next.turn < this.humans && (next.turn !== previous.turn || previous.turn >= this.humans) && next.loser === null;
        this.render();
      };
      if (thulla) {
        gameAudio.coin();
        if (!this.reduced) {
          const destination = SEATS[next.turn];
          for (let i = 0; i < previous.pile.length + 1; i++) {
            const fly = this.add.rectangle(400 + i * 28, 224, 38, 54, 0xfff6e3).setStrokeStyle(2, 0xd6ba7b);
            this.effects.add(fly);
            this.tweens.add({ targets: fly, x: destination.x, y: destination.y + 12, angle: (i - 2) * 15, scale: 0.35, alpha: 0, delay: 180 + i * 55, duration: 360, ease: "Cubic.in", onComplete: () => fly.destroy() });
          }
        }
        const banner = this.add.text(480, 228, "THULLA!", { fontFamily: FONT, fontSize: "48px", fontStyle: "900", color: "#ffe29a", stroke: "#713d20", strokeThickness: 7 }).setOrigin(0.5);
        this.effects.add(banner);
        this.tweens.add({ targets: banner, scale: 1.12, duration: this.reduced ? 1 : 260, yoyo: true });
        this.time.delayedCall(this.reduced ? 100 : 850, () => { banner.destroy(); finish(); });
      } else finish();
    };
    if (this.reduced) after();
    else this.tweens.add({ targets: token, x: 478 + (previous.pile.length - 2) * 25, y: 224, angle: (previous.pile.length - 2) * 5, duration: 380, ease: "Cubic.out", onComplete: after });
  }
}
