// Draws launcher cover art for games that have none, as 584x196 PNG frames in the output folder.
// usage: node scripts/make-covers.cjs <outDir>   then scripts/merge-covers.py <outDir> adds them to the sheets in public/.
const { chromium } = require("playwright");
const path = require("path");

// sheet, frame, [bg top-left, bg bottom-right, glow], pattern, big emoji, accents [emoji, x, y, size, rotate]
const COVERS = [
  ["learn", 15, ["#14532d", "#0b3b5a", "#7dd3fc"], "line", "🐸", [["🪷", 330, 120, 46, -10], ["➖", 470, 20, 40, 0], ["➕", 560, 120, 38, 0], ["💧", 300, 30, 30, 0]]],
  ["learn", 16, ["#7c2d12", "#431407", "#fdba74"], "grid", "🏗️", [["📐", 330, 110, 56, -12], ["🧱", 560, 120, 46, 8], ["📏", 470, 22, 46, 20]]],
  ["learn", 17, ["#7f1d1d", "#1e1b4b", "#fca5a5"], "rings", "🏹", [["🎯", 470, 100, 104, 0], ["⭐", 340, 28, 36, 0], ["📐", 560, 24, 40, 0]]],
  ["learn", 18, ["#4c1d95", "#1e3a8a", "#c4b5fd"], "hex", "🦋", [["🪞", 330, 100, 70, -8], ["✨", 560, 30, 36, 0], ["🦋", 560, 120, 52, 0], ["✨", 300, 25, 30, 0]]],
  ["learn", 19, ["#14532d", "#064e3b", "#86efac"], "grid", "🌱", [["📈", 330, 108, 56, 0], ["🌻", 560, 110, 62, 8], ["🌷", 470, 20, 44, -10]]],
  ["learn", 20, ["#1e3a5f", "#0f172a", "#93c5fd"], "dots", "🔐", [["🔢", 330, 100, 56, -8], ["7", 470, 20, 44, 0], ["3", 560, 120, 44, 0], ["💎", 300, 28, 36, 0]]],
  ["learn", 21, ["#365314", "#14532d", "#bef264"], "leaves", "🦊", [["🐇", 330, 110, 56, 0], ["🌿", 470, 20, 48, 0], ["🐛", 560, 124, 40, 0], ["🦅", 560, 18, 40, 0]]],
  ["learn", 22, ["#7c2d12", "#292524", "#fdba74"], "sparks", "🔨", [["📝", 330, 104, 60, -8], ["✨", 470, 20, 40, 0], ["🔥", 560, 112, 56, 0], ["📖", 300, 24, 36, 0]]],
  ["learn", 23, ["#581c87", "#1e1b4b", "#e879f9"], "bubbles", "🧪", [["⚗️", 330, 100, 64, -10], ["🫧", 470, 20, 44, 0], ["✨", 560, 118, 38, 0], ["🧴", 560, 18, 40, 6]]],
  ["learn", 24, ["#9a3412", "#701a75", "#fde047"], "rings", "🎡", [["🎲", 330, 106, 54, -12], ["🎟️", 560, 120, 44, 12], ["⭐", 470, 22, 40, 0]]],

  ["puzzles", 6, ["#78350f", "#1c1917", "#fde68a"], "bokeh", "🏮", [["🏮", 330, 100, 56, 0], ["🏮", 560, 120, 56, 0], ["🏮", 470, 18, 46, 0], ["✨", 300, 26, 28, 0]]],
  ["puzzles", 7, ["#075985", "#0c4a6e", "#7dd3fc"], "waves", "🏝️", [["🌉", 330, 110, 60, 0], ["🏝️", 560, 110, 50, 0], ["⛵", 470, 20, 44, 0]]],
  ["puzzles", 8, ["#312e81", "#1e1b4b", "#a5b4fc"], "pixels", "🖼️", [["🔢", 330, 106, 50, 0], ["🐱", 560, 112, 56, 0], ["⬛", 470, 20, 38, 0]]],
  ["puzzles", 9, ["#78350f", "#431407", "#fbbf24"], "planks", "📦", [["📦", 330, 112, 54, 0], ["🟨", 560, 126, 40, 0], ["🧑‍🔧", 560, 18, 46, 0]]],
  ["puzzles", 10, ["#86198f", "#3b0764", "#f0abfc"], "hex", "👑", [["🌷", 330, 108, 56, 0], ["🌹", 560, 112, 56, 0], ["👑", 470, 20, 44, 10]]],
  ["puzzles", 11, ["#1e3a8a", "#172554", "#93c5fd"], "grid", "🔢", [["<", 330, 106, 54, 0], [">", 470, 18, 44, 0], ["<", 560, 120, 44, 0]]],
  ["puzzles", 12, ["#9f1239", "#4c0519", "#fda4af"], "stripes", "🌈", [["🔴", 330, 112, 42, 0], ["🔵", 560, 120, 42, 0], ["🟢", 470, 20, 42, 0], ["🟡", 300, 28, 30, 0]]],
  ["puzzles", 13, ["#0c4a6e", "#082f49", "#bae6fd"], "snow", "🧊", [["⛸️", 330, 108, 60, 0], ["❄️", 470, 20, 44, 0], ["⛄", 560, 112, 56, 0], ["❄️", 300, 26, 30, 0]]],
  ["puzzles", 14, ["#115e59", "#042f2e", "#5eead4"], "bubbles", "🫙", [["💧", 330, 104, 56, 0], ["🧴", 560, 112, 52, 0], ["💦", 470, 20, 44, 0]]],
  ["puzzles", 15, ["#312e81", "#0f172a", "#a5b4fc"], "dots", "🗝️", [["🔒", 330, 108, 56, -8], ["🕵️", 560, 112, 54, 0], ["❓", 470, 18, 44, 0], ["💎", 300, 26, 30, 0]]],

  ["board", 5, ["#064e3b", "#052e16", "#34d399"], "cards", "🃏", [["♠️", 330, 108, 54, -10], ["♥️", 470, 22, 46, 10], ["♦️", 560, 118, 50, 0], ["♣️", 300, 24, 30, 0]]],

  ["arena", 9, ["#44403c", "#1c1917", "#fdba74"], "peaks", "🏔️", [["🔮", 330, 112, 54, 0], ["⛰️", 560, 120, 50, 0], ["☁️", 470, 18, 44, 0]]],
  ["arena", 10, ["#0c4a6e", "#1e293b", "#7dd3fc"], "waves", "🌉", [["🚚", 330, 112, 52, 0], ["🚛", 560, 120, 44, 0], ["🏗️", 470, 18, 44, 0]]],
  ["arena", 11, ["#1e1b4b", "#020617", "#a78bfa"], "stars", "🪐", [["🚀", 330, 100, 56, 30], ["🌑", 560, 120, 44, 0], ["☄️", 470, 18, 44, 0], ["✨", 300, 24, 28, 0]]],
  ["arena", 12, ["#14532d", "#052e16", "#86efac"], "leaves", "🧗", [["🪢", 330, 100, 56, 0], ["🌴", 560, 110, 62, 0], ["🍃", 470, 18, 44, 0]]],
  ["arena", 13, ["#7c2d12", "#1c1917", "#fdba74"], "gears", "⚙️", [["🔧", 330, 108, 54, -20], ["🎳", 560, 122, 44, 0], ["💡", 470, 18, 46, 0], ["⚙️", 300, 26, 34, 0]]],
  // Aurora Breach — FPS campaign · neon station / Pulse Blaster
  ["arena", 14, ["#0369a1", "#020617", "#22d3ee"], "stars", "🔫", [["⚡", 330, 100, 56, -8], ["👾", 560, 120, 50, 0], ["🌌", 470, 18, 44, 0], ["💥", 300, 24, 30, 0]]],
];

const PATTERNS = {
  grid: "linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px) 0 0/28px 28px, linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px) 0 0/28px 28px",
  dots: "radial-gradient(rgba(255,255,255,.14) 2px, transparent 3px) 0 0/22px 22px",
  stars: "radial-gradient(rgba(255,255,255,.9) 1px, transparent 1.5px) 0 0/47px 41px, radial-gradient(rgba(255,255,255,.6) 1px, transparent 1.5px) 13px 19px/71px 63px",
  waves: "repeating-radial-gradient(circle at 50% 160%, rgba(255,255,255,.10) 0 6px, transparent 6px 20px)",
  stripes: "repeating-linear-gradient(115deg, rgba(255,255,255,.08) 0 18px, transparent 18px 44px)",
  hex: "radial-gradient(circle at 50% 50%, transparent 14px, rgba(255,255,255,.08) 15px 17px, transparent 18px) 0 0/36px 31px",
  rings: "repeating-radial-gradient(circle at 78% 55%, rgba(255,255,255,.09) 0 10px, transparent 10px 28px)",
  bubbles: "radial-gradient(circle, rgba(255,255,255,.18) 0 5px, transparent 6px) 0 0/53px 47px, radial-gradient(circle, rgba(255,255,255,.12) 0 9px, transparent 10px) 20px 22px/91px 77px",
  sparks: "radial-gradient(rgba(253,224,71,.5) 1px, transparent 2px) 0 0/37px 33px",
  leaves: "radial-gradient(ellipse 14px 7px at 50% 50%, rgba(255,255,255,.10) 0 100%, transparent 100%) 0 0/46px 38px",
  bokeh: "radial-gradient(circle, rgba(253,230,138,.22) 0 12px, transparent 13px) 0 0/83px 61px, radial-gradient(circle, rgba(253,230,138,.12) 0 20px, transparent 21px) 31px 27px/131px 97px",
  pixels: "conic-gradient(rgba(255,255,255,.10) 25%, transparent 0 50%, rgba(255,255,255,.10) 0 75%, transparent 0) 0 0/28px 28px",
  planks: "repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0 2px, transparent 2px 28px), repeating-linear-gradient(90deg, rgba(255,255,255,.05) 0 1px, transparent 1px 90px)",
  snow: "radial-gradient(rgba(255,255,255,.8) 2px, transparent 3px) 0 0/41px 37px, radial-gradient(rgba(255,255,255,.5) 1.5px, transparent 2.5px) 17px 11px/67px 59px",
  cards: "radial-gradient(ellipse 18px 26px at 50% 50%, rgba(255,255,255,.07) 0 100%, transparent 100%) 0 0/56px 70px",
  peaks: "linear-gradient(135deg, transparent 60%, rgba(255,255,255,.07) 60% 62%, transparent 62%) 0 0/120px 120px",
  gears: "repeating-conic-gradient(rgba(255,255,255,.07) 0 10deg, transparent 10deg 20deg) 78% 55%/260px 260px no-repeat",
  line: "linear-gradient(transparent 60%, rgba(255,255,255,.30) 60% 63%, transparent 63%), repeating-linear-gradient(90deg, rgba(255,255,255,.35) 0 2px, transparent 2px 40px) 0 62%/100% 18px no-repeat",
};

const html = (c) => {
  const [, , [a, b, glow], pat, big, acc] = c;
  // The listed slots are remapped so the small pictures sit around the big one without covering it.
  const slot = (x, y) => (x === 330 ? [372, y] : x === 470 ? [506, 10] : x === 560 ? (y < 60 ? [470, 150] : [534, y]) : [392, 12]);
  const accents = acc
    .map(([e, x, y, s, r]) => {
      const [ax, ay] = slot(x, y);
      return `<div class="a" style="left:${ax}px;top:${ay}px;font-size:${Math.min(s, 40)}px;transform:rotate(${r}deg)">${e}</div>`;
    })
    .join("");
  return `<!doctype html><meta charset=utf-8><style>
  html,body{margin:0;background:transparent}
  .c{position:relative;width:580px;height:192px;border-radius:18px;overflow:hidden;border:2px solid rgba(160,180,230,.65);
     background:linear-gradient(120deg, ${a}, ${b});font-family:"Noto Color Emoji","Apple Color Emoji",sans-serif}
  .p{position:absolute;inset:0;background:${PATTERNS[pat]}}
  .g{position:absolute;right:-30px;top:-40px;width:340px;height:300px;border-radius:50%;background:radial-gradient(${glow}88, ${glow}00 68%)}
  .big{position:absolute;left:424px;top:34px;font-size:104px;line-height:1;filter:drop-shadow(0 8px 10px rgba(0,0,0,.45))}
  .a{position:absolute;line-height:1;filter:drop-shadow(0 4px 5px rgba(0,0,0,.4));font-family:"Nunito",system-ui,"Noto Color Emoji",sans-serif;font-weight:900;color:#fff}
  .s{position:absolute;inset:0;background:linear-gradient(90deg, rgba(0,0,0,.55), rgba(0,0,0,.2) 45%, transparent 70%), linear-gradient(0deg, rgba(0,0,0,.35), transparent 40%)}
  </style><div class="c"><div class="p"></div><div class="g"></div><div class="a" style="display:none"></div>${accents}<div class="big">${big}</div><div class="s"></div></div>`;
};

(async () => {
  const out = process.argv[2];
  if (!out) throw new Error("usage: node scripts/make-covers.cjs <outDir>");
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 584, height: 196 }, deviceScaleFactor: 1 });
  for (const c of COVERS) {
    await page.setContent(html(c));
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".c").screenshot({ path: path.join(out, `${c[0]}-${c[1]}.png`), omitBackground: true });
  }
  await browser.close();
  console.log(`${COVERS.length} covers drawn`);
})();
