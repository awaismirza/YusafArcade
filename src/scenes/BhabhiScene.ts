import Phaser from "phaser";
import { gameAudio } from "../audio/sfx";
import { setTouchChrome } from "../input/touchChrome";
import { addMenuButton, FONT, makeButton } from "../ui/arcadeKit";
import { deal, legal, play, type Card, type State } from "../games/bhabhi/rules";

const suits = ["♠", "♥", "♣", "♦"];
const face = (c: Card) => (c.rank === 14 ? "A" : c.rank === 13 ? "K" : c.rank === 12 ? "Q" : c.rank === 11 ? "J" : String(c.rank)) + suits[c.suit];

export class BhabhiScene extends Phaser.Scene {
  private state!: State;
  private layer!: Phaser.GameObjects.Container;
  private humans = 1;
  private hidden = false;
  private offset = 0;
  private busy = false;
  private keys = new Map<string, () => void>();
  constructor() { super("Bhabhi"); }
  create(): void {
    setTouchChrome("hidden");
    this.cameras.main.setBackgroundColor(0x153d37);
    this.data.set("softBackdrop", true);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x173d37, 0x173d37, 0x102b31, 0x102b31, 1).fillRect(0, 0, 960, 540);
    bg.lineStyle(4, 0xc5a26d, 0.8).strokeRoundedRect(12, 12, 936, 516, 24);
    this.layer = this.add.container();
    const onKey = (e: KeyboardEvent) => { const action = this.keys.get(e.key.toLowerCase()); if (action && !e.repeat) { e.preventDefault(); gameAudio.unlock(); action(); } };
    window.addEventListener("keydown", onKey);
    this.events.once("shutdown", () => window.removeEventListener("keydown", onKey));
    addMenuButton(this, () => this.scene.start("Menu"));
    this.text(480, 112, "Bhabhi Thulla", 42, "#f5d297");
    this.text(480, 170, "Follow suit. Throw a thulla when you cannot.\nThe highest card of the led suit picks up the pile.", 22);
    this.text(480, 236, "Choose people sharing this iPad · 6 seats total", 22);
    for (let n = 1; n <= 6; n++) {
      const x = 220 + ((n - 1) % 3) * 260, y = 321 + Math.floor((n - 1) / 3) * 92;
      const label = n === 1 ? "1 player · solo" : `${n} players · same iPad`;
      this.button(x, y, 240, label, () => {
        gameAudio.unlock(); this.humans = n; this.state = deal();
        this.hidden = n > 1 && this.state.turn < n; this.render();
      });
    }
  }
  private text(x:number,y:number,value:string,size:number,color="#fff2d8"): Phaser.GameObjects.Text {
    const t=this.add.text(x,y,value,{fontFamily:FONT,fontSize:size,color,fontStyle:"800",align:"center",wordWrap:{width:850}}).setOrigin(0.5);
    this.layer.add(t); return t;
  }
  private button(x:number,y:number,w:number,label:string,fn:()=>void):void {
    const b=makeButton(this,x,y,w,58,label,0x286f5e,fn,20); this.layer.add(b.container);
  }
  private render():void {
    this.layer.removeAll(true);
    this.keys.clear();
    const s=this.state;
    this.text(480,38,"BHABHI THULLA",30,"#f5d297");
    for(let i=0;i<6;i++) this.text(100+i*150,93,`Player ${i+1} · ${s.hands[i].length} cards`,19,i===s.turn?"#ffd875":"#d5e4d5");
    if(s.loser!==null){
      this.text(480,225,`Player ${s.loser+1} is the Bhabhi!`,36);
      this.text(480,276,"Everyone else has played all their cards.",22);
      this.button(350,390,230,"Play again",()=>{this.state=deal();this.hidden=this.humans>1&&this.state.turn<this.humans;this.render();});
      this.button(610,390,230,"Board games",()=>this.scene.start("Menu"));return;
    }
    if(this.hidden){
      this.text(480,206,`Player ${s.turn+1}, pass the iPad`,32);
      this.text(480,252,"Tap Ready when only you can see your cards.",21);
      const ready=()=>{this.hidden=false;this.render();}; this.button(480,336,240,"Ready",ready); this.keys.set("enter", ready); return;
    }
    this.text(480,137,s.message || `Player ${s.turn+1}'s turn`,20,"#e8d5a7");
    s.pile.forEach((p,i)=>{
      const x=480+(i-(s.pile.length-1)/2)*86;
      const g=this.add.graphics();g.fillStyle(0xfaf2df).fillRoundedRect(x-32,178,64,88,8);this.layer.add(g);
      this.text(x,211,face(p.card),28,p.card.suit%2?"#b53d39":"#20333c");this.text(x,287,`P${p.player+1}`,17);
    });
    if(s.turn>=this.humans){
      this.text(480,352,`Player ${s.turn+1} is choosing a card…`,22);
      this.busy=true;
      this.time.delayedCall(520,()=>{if(!this.scene.isActive())return; const opts=legal(this.state); this.state=play(this.state,opts[0]);this.busy=false;this.offset=0;this.hidden=this.humans>1&&this.state.turn<this.humans&&this.state.loser===null;this.render();});
      return;
    }
    const hand=s.hands[s.turn], options=legal(s);
    this.offset=Math.min(this.offset,Math.max(0,hand.length-8));
    this.text(480,329,s.opening?"Play the ace of spades":s.pile.length?"Follow the led suit if you can":"Choose a card to lead",20,"#f4d19b");
    hand.slice(this.offset,this.offset+8).forEach((c,i)=>{
      const x=165+i*90, valid=options.includes(c);
      const g=this.add.graphics();g.fillStyle(valid?0xfff6e2:0xaeb8a9).fillRoundedRect(x-36,363,72,96,9);if(valid)g.lineStyle(3,0xe8c779).strokeRoundedRect(x-36,363,72,96,9);this.layer.add(g);
      this.text(x,404,face(c),27,c.suit%2?"#b53636":"#1d3035");
      const z=this.add.zone(x,411,84,100).setInteractive();this.layer.add(z);const choose=()=>{if(this.busy||!valid)return;gameAudio.jump();this.state=play(this.state,c);this.offset=0;this.hidden=this.humans>1&&this.state.turn<this.humans&&this.state.turn!==s.turn&&this.state.loser===null;this.render();};
      z.on("pointerdown",choose); this.keys.set(String(i+1),choose);
    });
    if(hand.length>8){
      const previous=()=>{this.offset=Math.max(0,this.offset-8);this.render();}; this.button(76,411,120,"‹ Cards",previous); this.keys.set("arrowleft",previous);
      const next=()=>{this.offset=Math.min(hand.length-8,this.offset+8);this.render();}; this.button(884,411,120,"Cards ›",next); this.keys.set("arrowright",next);
    }
    this.text(480,494,`Cards ${this.offset+1}–${Math.min(hand.length,this.offset+8)} of ${hand.length} · play with keys 1–8 or tap`,17);
  }
}
