/** Game feel helpers shared by Turbo Karts and Air Hockey: a one-draw-call particle pool and a results card. */
import * as THREE from "three";
import { el } from "../kit/ui";

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; g: number };
export type Burst = { speed?: number; up?: number; life?: number; size?: number; gravity?: number; vx?: number; vz?: number };

/** Small glowing chunks (sparks, dust, smoke) drawn as one instanced mesh. Purely visual, so it may use Math.random. */
export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private next = 0;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private scene: THREE.Scene, count = 140) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
    this.mesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      this.bits.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0, g: 0 });
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.set(0xffffff));
    }
    scene.add(this.mesh);
  }

  emit(x: number, y: number, z: number, color: number, n: number, o: Burst = {}): void {
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next];
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 3) * (0.4 + Math.random() * 0.6);
      b.x = x;
      b.y = y;
      b.z = z;
      b.vx = Math.cos(a) * sp + (o.vx ?? 0);
      b.vz = Math.sin(a) * sp + (o.vz ?? 0);
      b.vy = (o.up ?? 2) * (0.5 + Math.random() * 0.5);
      b.life = b.max = (o.life ?? 0.5) * (0.6 + Math.random() * 0.4);
      b.size = (o.size ?? 0.12) * (0.7 + Math.random() * 0.6);
      b.g = o.gravity ?? 9;
      this.mesh.setColorAt(this.next, this.color.set(color));
      this.next = (this.next + 1) % this.bits.length;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    for (const [i, b] of this.bits.entries()) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.vy -= b.g * dt;
      b.x += b.vx * dt;
      b.y = Math.max(0.03, b.y + b.vy * dt);
      b.z += b.vz * dt;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.scale.setScalar(b.life > 0 ? b.size * (b.life / b.max) : 0);
      this.dummy.rotation.set(b.life * 9, b.life * 7, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Gold stars out of a total, as HTML. */
export const stars = (n: number, of = 3): string =>
  `<span class="jx-stars" aria-label="${n} of ${of} stars"><span style="color:#facc15">${"★".repeat(n)}</span><span style="opacity:.3">${"★".repeat(Math.max(0, of - n))}</span></span>`;

export const MEDALS = ["🥇", "🥈", "🥉"];

export type CardButton = { label: string; color: string; onClick: () => void };

/** A results card built from the shared arena card styles, with any number of buttons. Returns a function that removes it. */
export function resultCard(root: HTMLElement, o: { title: string; html: string; buttons: CardButton[] }): () => void {
  const scrim = el("div", "ar-scrim", "", root);
  const card = el("div", "ar-card jx-card", `<h2>${o.title}</h2>${o.html}`, scrim);
  card.dataset.scroll = "1";
  const grid = el("div", "ar-grid", "", card);
  for (const b of o.buttons) {
    const btn = el("button", "ar-btn", b.label, grid);
    btn.style.backgroundColor = b.color;
    btn.addEventListener("click", () => {
      scrim.remove();
      b.onClick();
    });
  }
  return () => scrim.remove();
}

/** A decaying shake amount: add(x) on impacts, offset() for a random nudge this frame. */
export class Shake {
  private amp = 0;
  add(a: number): void {
    this.amp = Math.min(1, this.amp + a);
  }
  update(dt: number): void {
    this.amp *= Math.exp(-dt * 7);
  }
  offset(scale: number): number {
    return (Math.random() - 0.5) * 2 * this.amp * scale;
  }
}
