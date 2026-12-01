import type Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { allJoined, bridgeCount, bridgesSolved, crossBlocked, makeBridges, type Bridges } from "../games/labs/bridges";
import { WorkshopScene } from "../games/workshop/WorkshopScene";

const INK = "#1d4257";
const ARROWS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];

export class BridgesScene extends WorkshopScene {
  private puzzle!: Bridges;
  private built: number[] = [];
  private cursor = 0;
  private usingKeys = false;
  private armed = false;
  private hint = -1;

  constructor() {
    super("Bridges", "Island Bridges", "Each island shows how many bridges touch it. Tap the water between two islands\nto build 1 bridge, 2 bridges, or none. Bridges cannot cross, and all islands must join up.",
      [0x2386a8, 0x0f4763, 0xffe9a8], "Every island is joined!");
  }

  protected startMission(): void {
    this.puzzle = makeBridges(this.tier, this.round, Math.random);
    this.built = this.puzzle.edges.map(() => 0);
    this.cursor = 0;
    this.usingKeys = false;
    this.armed = false;
    this.hint = -1;
    this.feedback.setText("Tap the water between two islands to build a bridge.");
    this.draw();
  }

  /** The edge leaving `island` in a direction (0 right, 1 down, 2 left, 3 up), or -1. */
  private edgeFrom(island: number, direction: number): number {
    return this.puzzle.edges.findIndex(e => e.horizontal === (direction % 2 === 0) && (direction < 2 ? e.a : e.b) === island);
  }

  protected keyPress(key: string): void {
    const direction = ARROWS.indexOf(key);
    this.usingKeys = true;
    if (direction >= 0 && this.armed) {
      this.armed = false;
      const edge = this.edgeFrom(this.cursor, direction);
      if (edge >= 0) this.cycle(edge);
      else {
        this.feedback.setText("There is no island straight that way.");
        this.draw();
      }
    } else if (direction >= 0) {
      const here = this.puzzle.islands[this.cursor];
      const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][direction];
      let best = -1, bestScore = Infinity;
      this.puzzle.islands.forEach((island, i) => {
        const along = (island.x - here.x) * dx + (island.y - here.y) * dy;
        const across = Math.abs((island.x - here.x) * dy) + Math.abs((island.y - here.y) * dx);
        if (along > 0 && along + across * 2.5 < bestScore) { best = i; bestScore = along + across * 2.5; }
      });
      if (best >= 0) this.cursor = best;
      this.draw();
    } else if (key === " " || key === "Enter") {
      this.armed = !this.armed;
      this.feedback.setText(this.armed ? "Now press an arrow to build a bridge that way." : "Arrows move between islands.");
      this.draw();
    } else if (key === "r") this.reset();
    else if (key === "h") this.showHint();
  }

  private cycle(edge: number): void {
    if (!this.playing) return;
    const { edges, islands } = this.puzzle;
    if (!this.built[edge] && crossBlocked(edges, this.built, edge)) {
      gameAudio.hit();
      this.feedback.setText("Bridges cannot cross. Take the other bridge away first.");
      this.draw();
      return;
    }
    this.built[edge] = (this.built[edge] + 1) % 3;
    this.hint = -1;
    gameAudio.playNote([330, 440, 523][this.built[edge]]);
    this.draw();
    if (bridgesSolved(this.puzzle, this.built)) {
      gameAudio.coin();
      this.finishMission(`All ${islands.length} islands have the right bridges and are joined into one group.`);
      this.draw();
      return;
    }
    const done = islands.filter((island, i) => bridgeCount(edges, this.built, i) === island.need).length;
    const over = islands.some((island, i) => bridgeCount(edges, this.built, i) > island.need);
    if (over) this.feedback.setText("A red island has too many bridges.");
    else if (done === islands.length) this.feedback.setText("Every number is right, but the islands are in separate groups. Join them all.");
    else this.feedback.setText(`${done} of ${islands.length} islands have the right number of bridges.`);
  }

  private reset(): void {
    if (!this.playing) return;
    this.built.fill(0);
    this.hint = -1;
    this.feedback.setText("All bridges cleared.");
    this.draw();
  }

  private showHint(): void {
    if (!this.playing) return;
    const edge = this.built.findIndex((v, k) => v !== this.puzzle.solution[k]);
    if (edge < 0) return;
    // Clear anything in the way so the hinted bridge never crosses another.
    this.puzzle.edges.forEach((_, k) => { if (this.built[k] && this.puzzle.solution[k] === 0) this.built[k] = 0; });
    this.built[edge] = this.puzzle.solution[edge];
    this.hint = edge;
    this.draw();
    if (bridgesSolved(this.puzzle, this.built)) {
      this.finishMission("Solved with a little help. Every island is joined.");
      this.draw();
    }
    else this.feedback.setText("The glowing stretch of water is now right. Wrong bridges were cleared.");
  }

  private button(x: number, y: number, w: number, text: string, color: number, onTap: () => void): void {
    const g = this.art();
    g.fillStyle(0x000000, 0.2).fillRoundedRect(x - w / 2, y - 20, w, 48, 14);
    g.fillStyle(color).fillRoundedRect(x - w / 2, y - 24, w, 48, 14);
    this.label(x, y, text, 20);
    const zone = this.add.zone(x, y, w, 52).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", onTap);
    this.board.add(zone);
  }

  private draw(): void {
    this.board.removeAll(true);
    const { w, h, islands, edges } = this.puzzle;
    const g = this.art();
    g.fillStyle(0x000000, 0.22).fillRoundedRect(33, 98, 249, 346, 24);
    g.fillStyle(0xf4f1e4).fillRoundedRect(33, 92, 249, 346, 24);
    this.label(157, 121, "How to play", 25, INK);
    this.label(157, 204, "The number is how many\nbridges touch the island.\nTap the water between\ntwo islands: 1, 2, none.\nNo crossing. Join all!", 17, INK);
    const counts = islands.map((_, i) => bridgeCount(edges, this.built, i));
    const done = islands.filter((island, i) => counts[i] === island.need).length;
    g.fillStyle(0x1f6f8b).fillRoundedRect(49, 272, 217, 58, 14);
    this.label(157, 290, `Islands right  ${done} / ${islands.length}`, 19);
    this.label(157, 314, allJoined(islands.length, edges, this.built) ? "All joined up" : "Not all joined yet", 16, "#ffe9a8");
    this.button(100, 388, 104, "Reset", 0x9a5a7a, () => this.reset());
    this.button(214, 388, 104, "Hint", 0x2f7f72, () => this.showHint());

    const size = Math.min(70, Math.floor(364 / h), Math.floor(610 / w));
    const left = 617 - (w * size) / 2, top = 272 - (h * size) / 2;
    const cx = (x: number): number => left + (x + 0.5) * size, cy = (y: number): number => top + (y + 0.5) * size;
    g.fillStyle(0x000000, 0.25).fillRoundedRect(left - 10, top - 4, w * size + 20, h * size + 20, 24);
    g.fillStyle(0x7fd0e3).fillRoundedRect(left - 10, top - 10, w * size + 20, h * size + 20, 24);
    g.fillStyle(0xffffff, 0.12);
    for (let i = 0; i < w * h; i += 3) g.fillEllipse(cx(i % w) - 6, cy(Math.floor(i / w)) + 9, size * 0.4, 4);
    edges.forEach((e, k) => {
      const a = islands[e.a], b = islands[e.b];
      if (this.hint === k) g.lineStyle(size * 0.5, 0xfff3a8, 0.55).lineBetween(cx(a.x), cy(a.y), cx(b.x), cy(b.y));
      if (!this.built[k]) {
        g.lineStyle(3, 0x1d4257, 0.13).lineBetween(cx(a.x), cy(a.y), cx(b.x), cy(b.y));
        return;
      }
      const gap = this.built[k] === 2 ? size * 0.11 : 0;
      for (const side of this.built[k] === 2 ? [-1, 1] : [0]) {
        const ox = e.horizontal ? 0 : side * gap, oy = e.horizontal ? side * gap : 0;
        g.lineStyle(size * 0.15, 0x6b4426).lineBetween(cx(a.x) + ox, cy(a.y) + oy, cx(b.x) + ox, cy(b.y) + oy);
        g.lineStyle(size * 0.08, 0xc98f54).lineBetween(cx(a.x) + ox, cy(a.y) + oy, cx(b.x) + ox, cy(b.y) + oy);
      }
    });
    const r = size * 0.39;
    islands.forEach((island, i) => {
      const x = cx(island.x), y = cy(island.y);
      const state = counts[i] === island.need ? 1 : counts[i] > island.need ? 2 : 0;
      g.fillStyle(0x0f4763, 0.3).fillCircle(x, y + 3, r + 2);
      g.fillStyle([0xfbe7b2, 0xa5e3a1, 0xff9f8e][state]).fillCircle(x, y, r);
      g.lineStyle(3, [0xd2a85e, 0x3f9a58, 0xc24a3a][state]).strokeCircle(x, y, r - 1.5);
      this.label(x, y, String(island.need), Math.round(size * 0.44), state === 2 ? "#7a1e14" : state ? "#17502a" : INK);
      if (this.usingKeys && this.cursor === i) g.lineStyle(4, this.armed ? 0xfff07a : 0xffffff).strokeCircle(x, y, r + 6);
    });
    const zone = this.add.zone(617, 272, w * size, h * size).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      const fx = (pointer.x - left) / size, fy = (pointer.y - top) / size;
      const cell = Math.floor(fy) * w + Math.floor(fx);
      this.usingKeys = false;
      this.armed = false;
      const island = islands.findIndex(s => s.y * w + s.x === cell);
      if (island >= 0) {
        this.cursor = island;
        if (this.playing) this.feedback.setText("Tap the water between two islands, not the island itself.");
        return;
      }
      const hits = edges.map((e, k) => (e.cells.includes(cell) ? k : -1)).filter(k => k >= 0);
      // Where a row and a column of water meet, the tap goes to the line it is nearer to.
      const nearRow = Math.abs(fy - Math.floor(fy) - 0.5) < Math.abs(fx - Math.floor(fx) - 0.5);
      const pick = hits.length > 1 ? hits.find(k => edges[k].horizontal === nearRow)! : hits[0];
      if (pick !== undefined) this.cycle(pick);
      else if (this.playing) this.feedback.setText("No two islands line up across that water.");
    });
    this.board.add(zone);
    if (this.playing) this.label(617, 474, "Keys:  arrows move  ·  Space then an arrow builds  ·  R reset  ·  H hint", 15, "#d6eef5");
  }
}
