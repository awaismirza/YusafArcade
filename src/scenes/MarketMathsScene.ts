import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { WorkshopScene } from "../games/learning/WorkshopScene";
import { AU_COINS, changeDue, marketOrder, money, type MarketOrder } from "../games/learning/workshopRounds";

const RADII = [31, 35, 40, 44, 38, 33];
const coinLabel = (value: number): string => value >= 100 ? `$${value / 100}` : `${value}c`;

export class MarketMathsScene extends WorkshopScene {
  private order!: MarketOrder;
  private coins: number[] = [];

  constructor() {
    super("MarketMaths", {
      title: "Market Maths", intro: "Work the fruit stall. Count Australian coins to pay a bill or give change.",
      easy: "Pay & give change", challenge: "Bigger baskets", complete: "Market day complete!",
      rounds: 5, top: 0x4e6264, bottom: 0x283e47, accent: 0x32675f,
    });
  }

  protected drawBackdrop(): void {
    const g = this.add.graphics().setDepth(-100);
    for (let i = 0; i < 16; i++) {
      g.fillStyle(i % 2 ? 0xffdeb5 : 0xd98064).fillRoundedRect(i * 60, -26, 60, 46, 10);
    }
    g.fillStyle(0x805846).fillRect(0, 307, 960, 122);
    for (let y = 316; y < 429; y += 24) {
      g.lineStyle(2, 0xc49674, 0.42).lineBetween(0, y, 960, y - 3);
    }
  }

  protected startDeck(): void { /* Orders are freshly priced at the start of each round. */ }

  protected startRound(): void {
    this.order = marketOrder(this.tier, this.round);
    this.coins = [];
    this.message = this.order.paid === null ? "Tap coins to pay the exact price. Keys 1–6 also add coins." : "Find the change. Tap coins or use keys 1–6.";
  }

  protected drawBoard(): void {
    const { items, paid } = this.order;
    const total = this.coins.reduce((a, b) => a + b, 0);
    this.panel(41, 82, 407, 207, 0xfff1d3, 16);
    this.label(244, 110, paid === null ? "Shopping list" : "Customer’s basket", 26, "#473b31");
    items.forEach((item, i) => {
      this.label(92, 162 + i * 46, item.picture, 35);
      this.label(207, 162 + i * 46, item.name, 25, "#4a3e33");
      this.label(369, 162 + i * 46, money(item.cents), 25, "#4a3e33");
    });
    this.art().lineStyle(2, 0xd4b999).lineBetween(63, 238, 426, 238);
    this.label(245, 263, paid === null ? "Pay with your coins" : `Customer pays ${money(paid)}`, 23, "#614e39");

    this.panel(464, 82, 454, 207, 0x1f4244, 16);
    this.label(690, 110, paid === null ? "Your payment" : "Change tray", 24, "#f7e4b9");
    this.label(645, 164, money(total), 49);
    if (!this.solved && this.coins.length > 0) {
      this.button(832, 167, 142, 63, "Undo  ⌫", 0x516465, () => {
        this.coins.pop(); this.message = "Last coin removed."; this.render();
      }, "backspace", 21);
    }
    const used = AU_COINS.filter(c => this.coins.includes(c));
    if (!used.length) this.label(690, 239, "Your coins go here", 22, "#c3d2bd");
    used.forEach((value, i) => {
      const x = 690 + (i - (used.length - 1) / 2) * 70;
      const count = this.coins.filter(c => c === value).length;
      this.drawCoin(x, 226, 21, value, 16);
      this.label(x, 267, `×${count}`, 17, "#fbe9c7");
    });

    AU_COINS.forEach((value, i) => {
      const x = 107 + i * 149;
      this.drawCoin(x, 363, RADII[i], value, 28);
      this.label(x, 413, String(i + 1), 18, "#fff2d2");
      if (!this.solved) this.target(x, 366, 118, 112, String(i + 1), () => {
        this.coins.push(value);
        this.message = `${coinLabel(value)} added. Count your tray, then check it.`;
        gameAudio.jump();
        this.render();
      });
    });
    if (!this.solved) this.button(805, 478, 230, 70, paid === null ? "Pay  ↵" : "Give change  ↵", 0x337565, () => this.check(total), "enter");
  }

  private drawCoin(x: number, y: number, r: number, value: number, size: number): void {
    const gold = value >= 100;
    const g = this.art();
    g.fillStyle(0x342f2c, 0.58).fillEllipse(x + 2, y + 4, 2 * r, 2 * r);
    g.fillStyle(gold ? 0xf5c86f : 0xd8e2df);
    g.lineStyle(3, gold ? 0xb48443 : 0x899b9b);
    if (value === 50) {
      const points = Array.from({ length: 12 }, (_, i) => {
        const angle = (i + 0.5) * Math.PI / 6;
        return new Phaser.Math.Vector2(x + r * Math.cos(angle), y + r * Math.sin(angle));
      });
      g.fillPoints(points, true).strokePoints(points, true);
    } else g.fillCircle(x, y, r).strokeCircle(x, y, r);
    g.lineStyle(1.5, gold ? 0xcda752 : 0xa3b3b1).strokeCircle(x, y, r - 6);
    this.label(x, y, coinLabel(value), size, gold ? "#664923" : "#344b4b");
  }

  private check(total: number): void {
    const due = changeDue(this.order);
    const price = this.order.items.reduce((n, item) => n + item.cents, 0);
    if (total === due) {
      const paid = this.order.paid;
      this.complete(paid === null ? `Your coins add up to ${money(price)}. The bill is paid!` :
        `${money(price)} for the fruit + ${money(total)} change = ${money(paid)} paid.`);
      return;
    }
    const gap = Math.abs(due - total);
    this.message = total < due ? `Your tray needs ${money(gap)} more. Which coins can you add?` :
      `Your tray is ${money(gap)} over. Undo coins to bring the total down.`;
    this.render();
  }
}
