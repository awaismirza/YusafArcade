import Phaser from "phaser";
import { FONT } from "../ui/arcadeKit";
import { shapeRound, SHAPES, type ShapeRound } from "../games/rounds/shapes";
import { ChoiceGameScene, GameCfg, Round, pick } from "./ChoiceGameScene";

const COLORS = [0xf97316, 0x22c55e, 0x3b82f6, 0xec4899, 0xeab308, 0xa855f7, 0x14b8a6];

export class ShapesScene extends ChoiceGameScene {
  protected readonly cfg: GameCfg = {
    title: "Shape Detective 🔷",
    subtitle: "Identify shapes, inspect their features, then measure tiled gardens.",
    bg: 0x134e4a,
    palette: "shapes",
    end: "Shape Expert!",
    best: "shapes",
    rounds: 15,
  };

  constructor() {
    super("Shapes");
  }

  private drawShape({ kind, name, grid }: ShapeRound["drawing"], large: boolean): Phaser.GameObjects.GameObject[] {
    if (grid) {
      const { columns, rows, side, missingSide } = grid;
      const cell = Math.min(34, 115 / rows);
      const left = 480 - (columns * cell) / 2;
      const top = 218 - (rows * cell) / 2;
      const g = this.add.graphics();
      g.fillStyle(0x38bda9).fillRect(left, top, columns * cell, rows * cell);
      g.lineStyle(2, 0xcffff4);
      for (let i = 0; i <= columns; i++) g.lineBetween(left + i * cell, top, left + i * cell, top + rows * cell);
      for (let i = 0; i <= rows; i++) g.lineBetween(left, top + i * cell, left + columns * cell, top + i * cell);
      const style = { fontFamily: FONT, fontSize: "21px", fontStyle: "800", color: "#ffffff" };
      return [g, this.add.text(480, top - 15, `${columns * side} cm`, style).setOrigin(0.5),
        this.add.text(left - 12, 218, missingSide ? "? cm" : `${rows * side} cm`, style).setOrigin(1, 0.5)];
    }
    const g = this.add.graphics().setPosition(480, large ? 215 : 176).setScale(large ? 1.05 : 0.68);
    const color = pick(COLORS);
    const cx = 0;
    const cy = 0;
    if (kind === "solid") {
      this.drawSolid(g, name, color, cx, cy);
      return [g];
    }
    const def = SHAPES[name];
    g.fillStyle(color, 1);
    g.lineStyle(4, 0xffffff, 0.9);
    if (def.round === "circle") {
      g.fillCircle(cx, cy, 58);
      g.strokeCircle(cx, cy, 58);
    } else if (def.round === "oval") {
      g.fillEllipse(cx, cy, 150, 92);
      g.strokeEllipse(cx, cy, 150, 92);
    } else if (def.round === "semicircle") {
      g.beginPath();
      g.arc(cx, cy + 30, 70, Math.PI, 0, false);
      g.closePath();
      g.fillPath();
      g.strokePath();
    } else if (def.pts) {
      const pts = def.pts.map((p) => ({ x: p.x + cx, y: p.y + cy }));
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
    }
    return [g];
  }

  /** 3D solids drawn with three shades of the colour so they look solid. */
  private drawSolid(g: Phaser.GameObjects.Graphics, name: string, color: number, cx: number, cy: number): void {
    const base = Phaser.Display.Color.IntegerToColor(color);
    const light = base.clone().lighten(22).color;
    const dark = base.clone().darken(22).color;
    const poly = (fill: number, pts: [number, number][]): void => {
      const p = pts.map(([x, y]) => ({ x: cx + x, y: cy + y }));
      g.fillStyle(fill, 1);
      g.fillPoints(p, true);
      g.lineStyle(3, 0xffffff, 0.85);
      g.strokePoints(p, true);
    };
    const box = (w: number, h: number, d: number): void => {
      const x0 = -w / 2 - d / 4;
      const y0 = -h / 2 + d / 4;
      poly(color, [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]);
      poly(light, [[x0, y0], [x0 + d / 2, y0 - d / 2], [x0 + w + d / 2, y0 - d / 2], [x0 + w, y0]]);
      poly(dark, [[x0 + w, y0], [x0 + w + d / 2, y0 - d / 2], [x0 + w + d / 2, y0 + h - d / 2], [x0 + w, y0 + h]]);
    };
    g.lineStyle(3, 0xffffff, 0.85);
    switch (name) {
      case "Cube":
        box(92, 92, 64);
        break;
      case "Cuboid":
        box(150, 74, 56);
        break;
      case "Pyramid":
        poly(dark, [[-70, 50], [20, 70], [0, -70]]);
        poly(color, [[20, 70], [80, 36], [0, -70]]);
        break;
      case "Triangular prism":
        poly(light, [[-76, 48], [-42, -40], [58, -62], [24, 26]]);
        poly(dark, [[-42, -40], [-8, 48], [92, 26], [58, -62]]);
        poly(color, [[-76, 48], [-8, 48], [-42, -40]]);
        break;
      case "Cylinder":
        g.fillStyle(color, 1);
        g.fillRect(cx - 55, cy - 50, 110, 100);
        g.fillEllipse(cx, cy + 50, 110, 34);
        g.lineStyle(3, 0xffffff, 0.85);
        g.lineBetween(cx - 55, cy - 50, cx - 55, cy + 50);
        g.lineBetween(cx + 55, cy - 50, cx + 55, cy + 50);

        g.fillStyle(light, 1);
        g.fillEllipse(cx, cy - 50, 110, 34);
        g.strokeEllipse(cx, cy - 50, 110, 34);
        break;
      case "Cone":
        g.fillStyle(color, 1);
        g.fillEllipse(cx, cy + 48, 120, 36);
        poly(color, [[-60, 48], [60, 48], [0, -72]]);
        g.fillStyle(light, 1);
        g.fillEllipse(cx, cy + 48, 120, 36);
        g.strokeEllipse(cx, cy + 48, 120, 36);
        break;
      default: {
        // Sphere: a ball with a soft highlight.
        g.fillStyle(dark, 1);
        g.fillCircle(cx, cy, 66);
        g.fillStyle(color, 1);
        g.fillCircle(cx - 8, cy - 8, 56);
        g.fillStyle(light, 1);
        g.fillCircle(cx - 22, cy - 24, 22);
        g.fillStyle(0xffffff, 0.7);
        g.fillCircle(cx - 28, cy - 30, 8);
      }
    }
  }

  protected makeRound(tier: 0 | 1, round: number): Round {
    const r = shapeRound(tier, Math.random, round);
    return { ...r, boardY: r.cols === 4 ? 350 : 272, visual: () => this.drawShape(r.drawing, r.cols === 4) };
  }
}
