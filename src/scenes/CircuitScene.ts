import { WorkshopScene } from "../games/workshop/WorkshopScene";
import { makeGarden, neighbour, PORTS, poweredTiles, rotateTile, type Garden } from "../games/workshop/rules";

export class CircuitScene extends WorkshopScene {
  private garden!: Garden;
  private cursor = 0;
  private usingKeys = false;

  constructor() {
    super("Circuit", "Circuit Garden", "Turn the wire tiles to carry power from the sun cell to every flower lamp.\nEach cable has a wire out and a wire back. Forks let several lamps bloom.",
      [0x194c48, 0x112e35, 0xf8c875], "The garden glows!");
  }

  protected startMission(): void {
    this.garden = makeGarden(this.tier, this.round, Math.random);
    this.cursor = this.garden.tiles.findIndex((mask, i) => mask && this.canTurn(i));
    this.usingKeys = false;
    this.drawGarden();
    this.feedback.setText("Tap a wire to turn it clockwise. Follow the glowing path.");
  }

  private canTurn(index: number): boolean {
    return !!this.garden.tiles[index] && index !== this.garden.source && !this.garden.lamps.includes(index);
  }

  protected keyPress(key: string): void {
    const direction = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(key);
    this.usingKeys = true;
    if (direction >= 0) {
      const next = neighbour(this.cursor, direction, this.garden.cols, this.garden.rows);
      if (next >= 0) this.cursor = next;
      this.drawGarden();
    } else if (key === " " || key === "Enter") {
      this.turn(this.cursor);
    }
  }

  private turn(index: number): void {
    if (!this.playing || !this.canTurn(index)) return;
    this.garden.tiles[index] = rotateTile(this.garden.tiles[index]);
    const count = this.drawGarden();
    const total = this.garden.lamps.length;
    if (count === total) {
      this.finishMission(total === 1 ? "It bloomed! The wire joins the sun cell to the lamp." : `All ${total} lamps bloom! The forks share the sun cell's power.`);
    } else {
      this.feedback.setText(count ? `${count} of ${total} lamps lit. Follow a fork toward the next flower.` : "Match the wire ends on neighbouring tiles to carry the light.");
    }
  }

  private drawGarden(): number {
    this.board.removeAll(true);
    const { cols, rows, tiles, source, lamps } = this.garden;
    const powered = poweredTiles(this.garden);
    const lit = lamps.filter(i => powered.has(i)).length;
    const g = this.art();
    g.fillStyle(0xdce8c9).fillRoundedRect(33, 92, 249, 346, 24);
    g.fillStyle(0xc4d5ac).fillRoundedRect(47, 106, 221, 49, 12);
    this.label(157, 131, "Garden guide", 27, "#273f35");
    this.label(157, 194, "Start at the sun cell.\nTurn wires until their\nends meet.", 20, "#273f35");
    this.label(157, 283, "Lit wires turn gold.\nLamps bloom when\npower reaches them.", 19, "#273f35");
    g.fillStyle(0x466848).fillRoundedRect(55, 358, 205, 55, 13);
    this.label(157, 385, `${lit} / ${lamps.length} lamps lit`, 24);
    const size = Math.min(106, Math.floor(355 / rows), Math.floor(567 / cols));
    const left = 617 - (cols * size) / 2, top = 271 - (rows * size) / 2;
    g.fillStyle(0x0d2428).fillRoundedRect(left - 12, top - 9, cols * size + 24, rows * size + 23, 21);
    g.fillStyle(0x8fa287).fillRoundedRect(left - 8, top - 8, cols * size + 16, rows * size + 16, 16);
    tiles.forEach((mask, i) => {
      const x = left + ((i % cols) + 0.5) * size, y = top + (Math.floor(i / cols) + 0.5) * size;
      const r = size / 2;
      const live = powered.has(i), movable = this.canTurn(i);
      const pathColor = live ? 0xffdc7c : 0xabc6b8;
      g.fillStyle(mask ? 0x31514a : 0x627c5c).fillRoundedRect(x - r + 2, y - r + 2, size - 4, size - 4, 9);
      if (!mask) {
        g.fillStyle(0x88a378).fillEllipse(x - 5, y + 1, 17, 8).fillEllipse(x + 5, y - 5, 8, 15);
      }
      PORTS.forEach((port, d) => {
        if (!(mask & port)) return;
        const endX = x + [0, r, 0, -r][d], endY = y + [-r, 0, r, 0][d];
        g.lineStyle(14, 0x213b3c).lineBetween(x, y, endX, endY);
        g.lineStyle(8, pathColor).lineBetween(x, y, endX, endY);
      });
      if (i === source) {
        g.fillStyle(0x25443e).fillCircle(x, y, 26);
        for (let ray = 0; ray < 8; ray++) {
          const angle = ray * Math.PI / 4;
          g.lineStyle(3, 0xffd575).lineBetween(x + Math.cos(angle) * 16, y + Math.sin(angle) * 16, x + Math.cos(angle) * 22, y + Math.sin(angle) * 22);
        }
        g.fillStyle(0xffd575).fillCircle(x, y, 12);
      } else if (lamps.includes(i)) {
        g.fillStyle(0x28473f).fillCircle(x, y, 26);
        for (let petal = 0; petal < 5; petal++) {
          const angle = petal * Math.PI * 2 / 5 - Math.PI / 2;
          g.fillStyle(live ? 0xffafbb : 0xa7b5aa).fillCircle(x + Math.cos(angle) * 12, y + Math.sin(angle) * 12, live ? 10 : 8);
        }
        g.fillStyle(live ? 0xffdf6c : 0x66776e).fillCircle(x, y, 9);
      } else if (movable) {
        g.fillStyle(pathColor).fillCircle(x, y, 6);
        const hit = this.add.zone(x, y, size, size).setInteractive({ useHandCursor: true });
        hit.on("pointerdown", () => {
          this.usingKeys = false;
          this.cursor = i;
          this.turn(i);
        });
        this.board.add(hit);
      }
      if (this.usingKeys && this.cursor === i) g.lineStyle(3, 0xfff6db).strokeRoundedRect(x - r + 5, y - r + 5, size - 10, size - 10, 8);
    });
    this.label(616, 473, "Keyboard   ·   Arrow keys to move   ·   Space to turn", 16);
    return lit;
  }
}
