/** Soft Glass HTML overlays for the 3D Arena games: pickers, game over, HUD chips, exit button. */

export const PLAYER_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308"];
export const PLAYER_HEX = [0xef4444, 0x3b82f6, 0x22c55e, 0xeab308];
export const PLAYER_NAMES = ["Red", "Blue", "Green", "Yellow"];

const CSS = `
.arena-root{position:fixed;inset:0;z-index:200;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;
  font-family:Nunito,system-ui,-apple-system,'Apple Color Emoji',sans-serif;color:#fff;}
.arena-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;}
.ar-layer{position:absolute;inset:0;pointer-events:none;}
.ar-layer > *{pointer-events:auto;}
.ar-scrim{position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 40%,rgba(22,18,62,.5),rgba(6,5,22,.82));display:flex;align-items:center;justify-content:center;padding:12px;z-index:30;
  animation:ar-fade .22s ease-out both;}
.ar-card{position:relative;background:linear-gradient(155deg,#22314ff0,#111930f7 55%,#0d1326fa);border:1px solid #c4dcff40;border-radius:26px;box-sizing:border-box;overscroll-behavior:contain;touch-action:pan-y;
  box-shadow:0 26px 70px rgba(0,0,0,.55),0 0 0 1px #ffffff0d,inset 0 1px 0 rgba(255,255,255,.28);padding:clamp(18px,3.8vmin,34px);max-width:min(780px,96vw);max-height:94%;overflow:auto;text-align:center;
  backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);animation:ar-pop .32s cubic-bezier(.2,1.25,.4,1) both;}
.ar-card::before{content:"";position:absolute;left:14%;right:14%;top:0;height:3px;border-radius:0 0 6px 6px;background:linear-gradient(90deg,transparent,#8fd3ff,#c9a6ff,transparent);opacity:.85;}
.ar-card h2{font-size:clamp(23px,4.6vmin,42px);font-weight:800;line-height:1.05;letter-spacing:-.035em;margin:2px 0 10px;text-shadow:0 2px 14px #0006;}
.ar-card p{font-size:clamp(14px,2.6vmin,19px);color:#d6e4f0;opacity:.92;margin:0 0 14px;line-height:1.4;white-space:pre-line;}
.ar-grid{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;}
.ar-btn{position:relative;overflow:hidden;border:1px solid #ffffff3d;border-radius:16px;color:#fff;font-family:inherit;font-weight:800;font-size:clamp(16px,3vmin,22px);line-height:1.1;padding:13px 22px;min-height:56px;min-width:148px;cursor:pointer;
  background-image:linear-gradient(180deg,#ffffff38,#ffffff00 46%,#0000002e);background-blend-mode:overlay;
  box-shadow:inset 0 1px 0 #ffffff4d,0 5px 0 #00000047,0 10px 20px #0000003d;touch-action:manipulation;transition:transform .09s ease-out,box-shadow .09s ease-out,filter .15s;
  animation:ar-rise .34s cubic-bezier(.2,1.2,.4,1) both;}
.ar-btn:nth-child(2){animation-delay:.04s}.ar-btn:nth-child(3){animation-delay:.08s}.ar-btn:nth-child(4){animation-delay:.12s}.ar-btn:nth-child(n+5){animation-delay:.16s}
.ar-btn small{display:block;font-size:.64em;font-weight:700;opacity:.92;margin-top:4px;letter-spacing:.01em;}
.ar-btn:active{transform:translateY(4px);box-shadow:inset 0 2px 0 rgba(255,255,255,.3),0 1px 0 #00000047;filter:brightness(1.12);}
.ar-exit{position:absolute;left:max(10px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top));z-index:32;border:1px solid rgba(255,255,255,.3);
  background:linear-gradient(180deg,#1b2a47e6,#0e172be6);color:#fff;font-family:inherit;font-weight:800;font-size:17px;line-height:1;border-radius:14px;padding:0 16px;height:46px;min-width:96px;cursor:pointer;
  box-shadow:inset 0 1px 0 #ffffff33,0 4px 12px #0005;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transition:transform .09s;}
.ar-exit:active{transform:scale(.95);}
.ar-hud{position:absolute;display:flex;gap:8px;align-items:center;z-index:20;pointer-events:none;}
.ar-chip{background:linear-gradient(180deg,#1b2a47e0,#0e172be0);font-variant-numeric:tabular-nums;border:1px solid rgba(255,255,255,.24);border-radius:14px;padding:8px 14px;font-weight:800;font-size:clamp(13px,2.5vmin,19px);
  white-space:nowrap;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 4px 12px #0004;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:border-color .2s;}
.ar-toast{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);font-weight:800;font-size:clamp(34px,9vmin,90px);z-index:22;pointer-events:none;letter-spacing:-.03em;
  text-shadow:0 4px 18px rgba(0,0,0,.5),0 0 40px currentColor;transition:opacity .25s, transform .25s;animation:ar-toast .3s cubic-bezier(.2,1.5,.4,1) both;}
@keyframes ar-fade{from{opacity:0}}
@keyframes ar-pop{from{opacity:0;transform:translateY(14px) scale(.94)}}
@keyframes ar-rise{from{opacity:0;transform:translateY(10px)}}
@keyframes ar-toast{from{opacity:0;transform:translate(-50%,-40%) scale(.6)}}
@media (prefers-reduced-motion:reduce){.ar-scrim,.ar-card,.ar-btn,.ar-toast{animation:none}}
.ar-stick{position:absolute;border-radius:50%;background:rgba(255,255,255,.14);border:2px solid rgba(255,255,255,.35);z-index:15;touch-action:none;}
.ar-stick .knob{position:absolute;left:50%;top:50%;width:46%;height:46%;margin:-23% 0 0 -23%;border-radius:50%;box-shadow:0 4px 10px rgba(0,0,0,.35),inset 0 2px 0 rgba(255,255,255,.45);}
.ar-pad{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;z-index:15;touch-action:none;
  box-shadow:0 5px 0 rgba(0,0,0,.3),inset 0 2px 0 rgba(255,255,255,.4);border:2px solid rgba(255,255,255,.35);}
.ar-pad.on{transform:translateY(3px);filter:brightness(1.2);box-shadow:0 2px 0 rgba(0,0,0,.3),inset 0 2px 0 rgba(255,255,255,.4);}
.ar-btn:focus-visible,.ar-exit:focus-visible{outline:3px solid #fef08a;outline-offset:2px}
@media (pointer:coarse) and (orientation:portrait){
.arena-root::after{content:"Turn your device sideways to play";position:absolute;z-index:40;bottom:0;left:0;right:0;padding:7px 0 max(7px,env(safe-area-inset-bottom));text-align:center;font-size:14px;background:#101727eb;pointer-events:none}
}
`;

export function injectArenaCss(): void {
  if (document.getElementById("arena-css")) return;
  const s = document.createElement("style");
  s.id = "arena-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = "", parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

export type PickOption<T> = { label: string; sub?: string; color: string; value: T };

/** A glass card with big buttons. Resolves with the chosen option's value. */
export function showPicker<T>(root: HTMLElement, o: { title: string; subtitle?: string; options: PickOption<T>[] }): Promise<T> {
  return new Promise((resolve) => {
    const scrim = el("div", "ar-scrim", "", root);
    const card = el("div", "ar-card", `<h2>${o.title}</h2>${o.subtitle ? `<p>${o.subtitle}</p>` : ""}`, scrim);
    card.dataset.scroll = "1";
    const grid = el("div", "ar-grid", "", card);
    for (const opt of o.options) {
      const b = el("button", "ar-btn", `${opt.label}${opt.sub ? `<small>${opt.sub}</small>` : ""}`, grid);
      b.style.backgroundColor = opt.color;
      b.addEventListener("click", () => {
        scrim.remove();
        resolve(opt.value);
      });
    }
  });
}

export function showGameOver(root: HTMLElement, o: { title: string; detail: string; onAgain: () => void; onMenu: () => void }): () => void {
  const scrim = el("div", "ar-scrim", "", root);
  const card = el("div", "ar-card", `<h2>${o.title}</h2><p>${o.detail}</p>`, scrim);
  const grid = el("div", "ar-grid", "", card);
  const again = el("button", "ar-btn", "↻ Play again", grid);
  again.style.backgroundColor = "#16a34a";
  const menu = el("button", "ar-btn", "Menu", grid);
  menu.style.backgroundColor = "#6d5dfc";
  again.addEventListener("click", () => {
    scrim.remove();
    o.onAgain();
  });
  menu.addEventListener("click", () => o.onMenu());
  return () => scrim.remove();
}

export function addExitButton(root: HTMLElement, onExit: () => void): HTMLButtonElement {
  const b = el("button", "ar-exit", "‹ Menu", root);
  b.addEventListener("click", onExit);
  return b;
}

/** A row of glass chips at a screen position. set(id, html) adds or updates a chip. */
export function hud(root: HTMLElement, pos: Partial<Record<"left" | "right" | "top" | "bottom", string>>, center = false): { set(id: string, html: string, color?: string): void; el: HTMLDivElement } {
  const box = el("div", "ar-hud", "", root);
  Object.assign(box.style, pos);
  if (center) box.style.transform = "translateX(-50%)";
  const chips = new Map<string, HTMLDivElement>();
  return {
    el: box,
    set(id, html, color) {
      let c = chips.get(id);
      if (!c || c.parentNode !== box) {
        c = el("div", "ar-chip", "", box);
        chips.set(id, c);
      }
      if (c.innerHTML !== html) c.innerHTML = html;
      if (color) c.style.borderColor = color;
    },
  };
}

/** Big centred text that fades away (e.g. "3", "GO!", "Goal!"). */
export function toast(root: HTMLElement, text: string, ms = 800, color = "#ffffff"): void {
  const t = el("div", "ar-toast", text, root);
  t.style.color = color;
  window.setTimeout(() => {
    t.style.opacity = "0";
    t.style.transform = "translate(-50%,-60%)";
  }, ms);
  window.setTimeout(() => t.remove(), ms + 300);
}
