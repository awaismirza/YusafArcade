/** Gizmo Lab 3D models: one chunky toy-like model per part, posed from the physics world each frame. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mat } from "../kit/three";
import type { Body, Sensor } from "./sim";
import { BALLS, fanAngle, pinAngle, Placed, plankAngle, plankLen, springAngle } from "./parts";

/** Shared geometries and materials, so rebuilding a part never allocates GPU memory twice. */
export class Kit {
  private geos = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.Material>();
  private texs: THREE.Texture[] = [];

  geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      g = make();
      this.geos.set(key, g);
    }
    return g;
  }
  box(w: number, h: number, d: number, r = 0.08): THREE.BufferGeometry {
    const k = `rb${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)},${r}`;
    return this.geo(k, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001)));
  }
  m(color: number, opts: THREE.MeshStandardMaterialParameters = {}, key = ""): THREE.Material {
    const k = `${color}|${key}|${JSON.stringify(opts)}`;
    let m = this.mats.get(k);
    if (!m) {
      m = mat(color, opts);
      this.mats.set(k, m);
    }
    return m;
  }
  /** True for materials this kit made (shared; the kit disposes them). */
  owns(m: THREE.Material): boolean {
    for (const x of this.mats.values()) if (x === m) return true;
    return false;
  }
  tex(make: () => THREE.Texture): THREE.Texture {
    const t = make();
    this.texs.push(t);
    return t;
  }
  stripes(): THREE.Texture {
    return this.ballTex ?? (this.ballTex = this.tex(() => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 64;
      const g = c.getContext("2d")!;
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 128, 64);
      g.fillStyle = "#ffffff99";
      g.fillStyle = "rgba(0,0,0,0.28)";
      g.fillRect(0, 26, 128, 12);
      g.beginPath();
      g.arc(32, 14, 7, 0, Math.PI * 2);
      g.arc(96, 50, 7, 0, Math.PI * 2);
      g.fill();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }));
  }
  private ballTex: THREE.Texture | null = null;
  dispose(): void {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.texs.forEach((t) => t.dispose());
    this.geos.clear();
    this.mats.clear();
  }
}

export type PartState = { bodies: Body[]; sensors: Sensor[] };
export type View = {
  g: THREE.Group;
  p: Placed;
  sync(st: PartState, t: number): void;
  /** A physics event touched this part (bounce, spring, switch…). */
  kick(type: string): void;
};

const WOOD = 0xe9a65b, WOOD_FIXED = 0xb7834f, STEEL = 0xb9c3cf, DARK = 0x39404f;

export function makeView(kit: Kit, p: Placed, mine: boolean, ghost: THREE.Material | null = null): View {
  const g = new THREE.Group();
  const M = (color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.Material => ghost ?? kit.m(color, opts);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = g, x = 0, y = 0, z = 0): THREE.Mesh => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = !ghost;
    o.receiveShadow = !ghost;
    parent.add(o);
    return o;
  };
  const cyl = (r: number, h: number, seg = 16): THREE.BufferGeometry => kit.geo(`cy${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg));
  const bolt = (parent: THREE.Object3D, x = 0, y = 0): void => {
    const b = add(cyl(0.11, 1.2, 10), M(STEEL, { metalness: 0.7, roughness: 0.3 }), parent, x, y, -0.2);
    b.rotation.x = Math.PI / 2;
  };
  let pulse = 0;
  let sync: View["sync"] = () => undefined;
  let kick: View["kick"] = () => {
    pulse = 1;
  };
  const poseRigid = (st: PartState): Body | undefined => {
    const b = st.bodies[0];
    if (!b) return undefined;
    g.visible = b.alive || !!ghost;
    g.position.set(b.x, b.y, 0);
    return b;
  };
  g.position.set(p.x, p.y, 0);

  switch (p.k) {
    case "ramp":
    case "beam":
    case "tramp": {
      const len = plankLen(p);
      g.rotation.z = plankAngle(p);
      if (p.k === "tramp") {
        add(kit.box(len + 0.1, 0.16, 0.86, 0.06), M(DARK), g, 0, -0.1, 0);
        const pad = add(kit.box(len - 0.12, 0.16, 0.72, 0.07), M(0xff5d8f, { roughness: 0.4 }), g, 0, 0.07, 0);
        for (const sx of [-1, 1]) add(kit.box(0.12, 0.3, 0.12, 0.04), M(0xffd166), g, sx * (len / 2 - 0.15), -0.12, 0.3);
        sync = () => {
          pulse = Math.max(0, pulse - 0.06);
          pad.scale.y = 1 - Math.sin(pulse * Math.PI) * 0.45;
          pad.position.y = 0.07 - Math.sin(pulse * Math.PI) * 0.05;
        };
      } else {
        add(kit.box(len + 0.26, 0.26, 0.82, 0.1), M(mine ? WOOD : WOOD_FIXED, { roughness: 0.7 }));
        add(kit.box(len - 0.2, 0.05, 0.6, 0.02), M(mine ? 0xf6c27f : 0x9c6d3f, { roughness: 0.8 }), g, 0, 0.12, 0);
      }
      bolt(g);
      break;
    }
    case "belt": {
      const len = plankLen(p), dir = (p.r ?? 0) === 0 ? 1 : -1;
      add(kit.box(len + 0.44, 0.44, 0.84, 0.21), M(0x2f3644, { roughness: 0.85 }));
      for (const sx of [-1, 1]) {
        const roll = add(cyl(0.24, 0.9, 16), M(STEEL, { metalness: 0.6, roughness: 0.35 }), g, (sx * len) / 2, 0, 0);
        roll.rotation.x = Math.PI / 2;
      }
      const chev: THREE.Mesh[] = [];
      for (let i = 0; i < 7; i++) {
        const c = add(kit.box(0.22, 0.06, 0.5, 0.02), M(0xffc93c, { emissive: 0x5a4300 }), g, 0, 0.23, 0);
        c.rotation.y = dir > 0 ? 0.5 : -0.5;
        chev.push(c);
      }
      sync = (_st, t) => {
        chev.forEach((c, i) => {
          const u = (((i / chev.length) * len + dir * 4.2 * t) % len + len) % len;
          c.position.x = -len / 2 + u;
        });
      };
      break;
    }
    case "spring": {
      g.rotation.z = springAngle(p) - Math.PI / 2;
      add(kit.box(0.9, 0.34, 0.82, 0.08), M(0x3a5ba0), g, 0, -0.25, 0);
      const coil = new THREE.Group();
      coil.position.y = -0.08;
      g.add(coil);
      for (let i = 0; i < 4; i++) {
        const ring = add(kit.geo("coil", () => new THREE.TorusGeometry(0.26, 0.05, 6, 18)), M(STEEL, { metalness: 0.8, roughness: 0.25 }), coil, 0, i * 0.09, 0);
        ring.rotation.x = Math.PI / 2;
      }
      const top = add(kit.box(0.74, 0.12, 0.74, 0.05), M(0xef4444), g, 0, 0.28, 0);
      add(kit.geo("arrow", () => new THREE.ConeGeometry(0.16, 0.3, 3)), M(0xffffff, { emissive: 0x666666 }), g, 0, 0.52, 0.2);
      sync = () => {
        pulse = Math.max(0, pulse - 0.05);
        const s = 1 + Math.sin(pulse * Math.PI) * 0.9;
        coil.scale.y = s;
        top.position.y = 0.28 + (s - 1) * 0.3;
      };
      break;
    }
    case "fan": {
      g.rotation.z = fanAngle(p);
      add(kit.box(0.9, 0.9, 0.84, 0.16), M(0x2bb3a3, { roughness: 0.45 }));
      const ring = add(kit.geo("fanring", () => new THREE.TorusGeometry(0.36, 0.06, 6, 20)), M(0xe8f3f2, { metalness: 0.4 }), g, 0.47, 0, 0);
      ring.rotation.y = Math.PI / 2;
      const hub = new THREE.Group();
      hub.position.x = 0.5;
      g.add(hub);
      for (let i = 0; i < 3; i++) {
        const blade = add(kit.box(0.04, 0.32, 0.12, 0.02), M(0xffffff), hub, 0, 0, 0);
        blade.position.set(0, Math.cos((i * Math.PI * 2) / 3) * 0.16, Math.sin((i * Math.PI * 2) / 3) * 0.16);
        blade.rotation.x = (i * Math.PI * 2) / 3;
      }
      const streaks: THREE.Mesh[] = [];
      if (!ghost) {
        const wind = new THREE.MeshBasicMaterial({ color: 0xe0fffb, transparent: true, opacity: 0.0, depthWrite: false });
        for (let i = 0; i < 6; i++) {
          const s = new THREE.Mesh(kit.geo("streak", () => new THREE.PlaneGeometry(0.9, 0.05)), wind.clone());
          s.position.set(1, ((i % 3) - 1) * 0.5, 0.45);
          g.add(s);
          streaks.push(s);
        }
        wind.dispose();
      }
      sync = (st, t) => {
        const fan = st.sensors[0];
        const on = !!fan && fan.t === "fan" && fan.on;
        hub.rotation.x = on ? t * 18 : 0;
        streaks.forEach((s, i) => {
          const u = (t * 1.6 + i * 0.37) % 1;
          s.position.x = 0.7 + u * 5.6;
          (s.material as THREE.MeshBasicMaterial).opacity = on ? 0.5 * Math.sin(u * Math.PI) : 0;
        });
      };
      break;
    }
    case "seesaw": {
      add(kit.geo("tri", () => new THREE.CylinderGeometry(0.05, 0.42, 0.7, 3)), M(DARK), g, 0, -0.3, -0.25);
      const arm = new THREE.Group();
      g.add(arm);
      add(kit.box(5.28, 0.28, 0.8, 0.1), M(mine ? 0x8fd16a : 0x6aa651, { roughness: 0.6 }), arm);
      for (const sx of [-1, 1]) add(kit.box(0.16, 0.42, 0.8, 0.06), M(0x4d8a3a), arm, sx * 2.42, 0.18, 0);
      bolt(g);
      sync = (st) => {
        const b = st.bodies[0];
        if (b?.dof) arm.rotation.z = b.dof.q;
      };
      break;
    }
    case "domino":
      add(kit.box(0.28, 1.3, 0.7, 0.06), M(mine ? 0xfff6e2 : 0xe8dcc0, { roughness: 0.35 }));
      for (const y of [0.3, -0.3]) add(kit.geo("pip", () => new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10)), M(0x222222), g, 0, y, 0.36).rotation.x = Math.PI / 2;
      add(kit.box(0.3, 0.04, 0.72, 0.01), M(0x222222), g, 0, 0, 0);
      sync = (st) => {
        const b = poseRigid(st);
        if (b) g.rotation.z = b.a;
      };
      break;
    case "crate":
      add(kit.box(0.9, 0.9, 0.8, 0.06), M(0xc68a4b, { roughness: 0.8 }));
      for (const r of [0.78, -0.78]) add(kit.box(1.2, 0.12, 0.05, 0.02), M(0x8d5a2b), g, 0, 0, 0.41).rotation.z = r;
      sync = (st) => {
        const b = poseRigid(st);
        if (b) g.rotation.z = b.a;
      };
      break;
    case "magnet": {
      const red = M(0xe23c3c, { roughness: 0.4 }), tip = M(STEEL, { metalness: 0.85, roughness: 0.25 });
      add(kit.box(0.9, 0.28, 0.8, 0.08), red, g, 0, 0.31, 0);
      for (const sx of [-1, 1]) {
        add(kit.box(0.28, 0.5, 0.8, 0.06), red, g, sx * 0.31, 0.02, 0);
        add(kit.box(0.28, 0.22, 0.8, 0.04), tip, g, sx * 0.31, -0.33, 0);
      }
      const field = new THREE.Mesh(kit.geo("field", () => new THREE.RingGeometry(0.9, 1.0, 40)), ghost ?? new THREE.MeshBasicMaterial({ color: 0xff9b9b, transparent: true, opacity: 0.25, depthWrite: false }));
      field.position.z = -0.4;
      g.add(field);
      sync = (_st, t) => {
        const s = 1 + ((t * 0.8) % 1) * 3.4;
        field.scale.set(s, s, 1);
        if (!ghost) (field.material as THREE.MeshBasicMaterial).opacity = 0.3 * (1 - ((t * 0.8) % 1));
      };
      break;
    }
    case "pin":
      g.rotation.z = pinAngle(p) - Math.PI / 2;
      add(kit.geo("pincone", () => new THREE.ConeGeometry(0.11, 0.6, 12)), M(0xdfe6ee, { metalness: 0.9, roughness: 0.2 }), g, 0, 0.12, 0);
      add(cyl(0.2, 0.22, 14), M(0xd6336c), g, 0, -0.28, 0);
      break;
    case "portal":
    case "portalIn": {
      const col = p.k === "portal" ? 0xff9f1c : 0x3a86ff;
      add(kit.geo("portring", () => new THREE.TorusGeometry(0.48, 0.09, 8, 28)), M(col, { emissive: col, emissiveIntensity: 0.6 }), g, 0, 0, 0.1);
      const disc = new THREE.Mesh(kit.geo("portdisc", () => new THREE.CircleGeometry(0.42, 6)), ghost ?? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55 }));
      disc.position.z = 0.05;
      g.add(disc);
      sync = (_st, t) => {
        disc.rotation.z = t * (p.k === "portal" ? -3 : 3);
        const s = 1 + pulse * 0.4;
        disc.scale.set(s, s, 1);
        pulse = Math.max(0, pulse - 0.04);
      };
      break;
    }
    case "wall": {
      g.rotation.z = ((p.a ?? 0) * Math.PI) / 180;
      add(kit.box(p.w ?? 1, p.h ?? 1, 0.9, 0.08), M(0x8c7b6b, { roughness: 0.85 }));
      add(kit.box(Math.max(0.1, (p.w ?? 1) - 0.18), Math.max(0.1, (p.h ?? 1) - 0.18), 0.05, 0.03), M(0xa18f7c, { roughness: 0.9 }), g, 0, 0, 0.45);
      break;
    }
    case "ball":
    case "steel":
    case "heavy":
    case "rubber": {
      const spec = BALLS[p.k];
      const look: Record<string, [number, THREE.MeshStandardMaterialParameters]> = {
        ball: [0xff7a2f, { roughness: 0.35 }],
        steel: [0xd5dde6, { metalness: 0.95, roughness: 0.18 }],
        heavy: [0x2b3a8f, { roughness: 0.25, metalness: 0.1 }],
        rubber: [0x5be36b, { roughness: 0.5 }],
      };
      const [col, o] = look[p.k];
      const body = new THREE.Group();
      g.add(body);
      const sphere = add(kit.geo(`ball${spec.r}`, () => new THREE.SphereGeometry(spec.r, 24, 16)), ghost ?? kit.m(col, { ...o, map: kit.stripes() }, "striped"), body);
      sphere.rotation.x = Math.PI / 2;
      let squash = 0;
      kick = (type) => {
        if (type === "hit" || type === "bounce") squash = 1;
      };
      sync = (st) => {
        const b = poseRigid(st);
        if (!b) return;
        sphere.rotation.y = -b.a;
        squash = Math.max(0, squash - 0.12);
        const s = Math.sin(squash * Math.PI) * 0.22;
        body.scale.set(1 + s, 1 - s, 1 + s * 0.5);
        body.position.y = -s * spec.r;
      };
      break;
    }
    case "balloon": {
      const sphere = add(kit.geo("balloon", () => new THREE.SphereGeometry(0.47, 22, 16)), M(0xff4f79, { roughness: 0.25 }));
      sphere.scale.y = 1.15;
      add(kit.geo("knot", () => new THREE.ConeGeometry(0.08, 0.14, 8)), M(0xff4f79), g, 0, -0.56, 0);
      add(cyl(0.015, 0.9, 4), M(0xffffff), g, 0, -1.05, 0);
      add(kit.geo("shine", () => new THREE.SphereGeometry(0.1, 8, 6)), M(0xffffff, { emissive: 0xffffff }), g, -0.15, 0.22, 0.38);
      sync = (st, t) => {
        const b = poseRigid(st);
        if (b) g.rotation.z = Math.sin(t * 2) * 0.08;
      };
      break;
    }
    case "basket": {
      const wick = M(0xc98b4a, { roughness: 0.9 });
      add(kit.box(0.24, 1.4, 0.9, 0.08), wick, g, -0.95, 0.05, 0);
      add(kit.box(0.24, 1.4, 0.9, 0.08), wick, g, 0.95, 0.05, 0);
      add(kit.box(2.14, 0.24, 0.9, 0.08), wick, g, 0, -0.65, 0);
      add(kit.box(1.7, 1.2, 0.06, 0.03), M(0x9c6a35, { roughness: 1 }), g, 0, 0, -0.42);
      for (const y of [-0.2, 0.25]) add(kit.box(2.1, 0.06, 0.92, 0.02), M(0xe0a96a), g, 0, y, 0.01);
      add(kit.geo("flagpole", () => new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6)), M(0xffffff), g, 0.95, 1.25, 0);
      const flag = add(kit.box(0.5, 0.32, 0.04, 0.02), M(0x22c55e, { emissive: 0x0a4a20 }), g, 1.2, 1.62, 0);
      sync = (_st, t) => {
        flag.rotation.y = Math.sin(t * 3) * 0.3;
      };
      break;
    }
    case "button":
    case "switch": {
      add(kit.box(1.2, 0.24, 0.84, 0.06), M(0x56606f));
      const cap = add(kit.box(0.92, 0.2, 0.62, 0.08), M(p.k === "button" ? 0x22c55e : 0xffc23c, { emissive: p.k === "button" ? 0x0d3d1d : 0x4d3500 }), g, 0, 0.2, 0);
      sync = (st) => {
        const s = st.sensors[0];
        const down = !!s && s.t === "switch" && s.pressed;
        cap.position.y = THREE.MathUtils.lerp(cap.position.y, down ? 0.1 : 0.2, 0.4);
      };
      break;
    }
    case "lamp": {
      add(kit.box(1.1, 0.28, 0.84, 0.06), M(0xb87333, { metalness: 0.7, roughness: 0.35 }));
      add(kit.box(0.7, 0.05, 0.6, 0.02), M(0xffd08a, { emissive: 0x553300 }), g, 0, (p.r ?? 0) === 1 ? -0.15 : 0.15, 0);
      add(cyl(0.05, 1.8, 6), M(DARK), g, 0.62, 0.9, -0.3);
      add(cyl(0.05, 0.5, 6), M(DARK), g, 0.37, 1.8, -0.3).rotation.z = Math.PI / 2;
      add(kit.geo("shade", () => new THREE.ConeGeometry(0.4, 0.35, 16, 1, true)), M(0x3b82f6, { side: THREE.DoubleSide }), g, 0.1, 1.72, -0.3);
      const bulbMat = ghost ?? new THREE.MeshStandardMaterial({ color: 0xfff4c2, emissive: 0x000000, roughness: 0.3 });
      const bulb = add(kit.geo("bulb", () => new THREE.SphereGeometry(0.26, 16, 12)), bulbMat, g, 0.1, 1.42, -0.3);
      const glow = new THREE.Mesh(kit.geo("glow", () => new THREE.CircleGeometry(1.4, 24)), ghost ?? new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, depthWrite: false }));
      glow.position.set(0.1, 1.42, -0.55);
      g.add(glow);
      sync = (st) => {
        const s = st.sensors[0];
        const lit = !!s && s.t === "lamp" && s.lit;
        if (!ghost) {
          (bulbMat as THREE.MeshStandardMaterial).emissive.setHex(lit ? 0xffd34d : 0x000000);
          (glow.material as THREE.MeshBasicMaterial).opacity = lit ? 0.45 : 0;
        }
        bulb.scale.setScalar(lit ? 1.12 : 1);
      };
      break;
    }
    case "trapdoor": {
      const len = p.w ?? 2, dir = (p.r ?? 0) === 0 ? 1 : -1;
      const arm = new THREE.Group();
      g.add(arm);
      add(kit.box(len, 0.26, 0.8, 0.06), M(0xffc23c, { emissive: 0x332200 }), arm, (len / 2) * dir, 0, 0);
      for (let i = 0; i < Math.floor(len / 0.5); i++) add(kit.box(0.16, 0.27, 0.82, 0.02), M(0x222222), arm, (0.25 + i * 0.5) * dir, 0, 0).rotation.z = 0.5;
      const hinge = add(cyl(0.16, 0.9, 12), M(STEEL, { metalness: 0.7 }), g);
      hinge.rotation.x = Math.PI / 2;
      sync = (st) => {
        const b = st.bodies[0];
        if (b?.dof) arm.rotation.z = b.dof.q;
      };
      break;
    }
    case "gate": {
      const h = p.h ?? 2;
      const bar = new THREE.Group();
      g.add(bar);
      add(kit.box(0.32, h + 0.04, 0.8, 0.08), M(0xef4444), bar);
      for (let i = 0; i < Math.floor(h / 0.5); i++) add(kit.box(0.33, 0.14, 0.82, 0.02), M(0xffffff), bar, 0, -h / 2 + 0.25 + i * 0.5, 0);
      for (const sx of [-0.26, 0.26]) add(kit.box(0.08, h * 2 + 0.6, 0.12, 0.03), M(DARK), g, sx, h / 2 + 0.2, -0.4);
      sync = (st) => {
        const b = st.bodies[0];
        if (b?.dof) bar.position.y = b.dof.q;
      };
      break;
    }
    case "pulley": {
      const span = p.span ?? 4, travel = p.travel ?? 2.5, dy = p.h ?? 0;
      const top = Math.max(0, dy) + 1.6;
      for (const x of [0, span]) {
        const w = add(cyl(0.38, 0.3, 20), M(0xa0a8b5, { metalness: 0.7, roughness: 0.3 }), g, x, top, 0);
        w.rotation.x = Math.PI / 2;
        bolt(g, x, top);
      }
      add(kit.box(span, 0.05, 0.05, 0.02), M(0xd8c39a), g, span / 2, top + 0.38, 0);
      const rope = (x: number): THREE.Mesh => add(cyl(0.03, 1, 5), M(0xd8c39a), g, x, 0, 0);
      const ra = rope(-0.38), rb = rope(span + 0.38);
      const pa = add(kit.box(1.86, 0.26, 0.8, 0.08), M(0x5aa9e6), g);
      for (const sx of [-0.8, 0.8]) add(kit.box(0.16, 0.5, 0.8, 0.05), M(0x3b7fb8), pa, sx, 0.2, 0);
      const pb = new THREE.Group();
      g.add(pb);
      add(kit.box(1.86, 0.26, 0.8, 0.08), M(0x5aa9e6), pb);
      add(kit.box(0.8, 0.7, 0.7, 0.1), M(0x4b5563, { metalness: 0.4 }), pb, 0, -0.55, 0);
      const setRope = (r: THREE.Mesh, y0: number): void => {
        const l = Math.max(0.05, top - y0);
        r.scale.y = l;
        r.position.y = y0 + l / 2;
      };
      sync = (st) => {
        const q = st.bodies[0]?.dof?.q ?? 0;
        pa.position.set(0, -q, 0);
        pb.position.set(span, dy + q, 0);
        setRope(ra, -q);
        setRope(rb, dy + q);
      };
      void travel;
      break;
    }
    case "pendulum": {
      const len = p.w ?? 3;
      const arm = new THREE.Group();
      g.add(arm);
      add(cyl(0.07, len, 8), M(0x6b7280, { metalness: 0.6 }), arm, 0, -len / 2, 0);
      const head = add(cyl(0.5, 0.86, 20), M(0x374151, { metalness: 0.5, roughness: 0.35 }), arm, 0, -len, 0);
      head.rotation.x = Math.PI / 2;
      add(kit.geo("hring", () => new THREE.TorusGeometry(0.5, 0.06, 6, 24)), M(0xef4444), arm, 0, -len, 0.43);
      bolt(g);
      sync = (st) => {
        const b = st.bodies[0];
        if (b?.dof) arm.rotation.z = b.dof.q;
      };
      break;
    }
  }
  return { g, p, sync: (st, t) => sync(st, t), kick: (type) => kick(type) };
}

/** A golden bonus star. */
export function starView(kit: Kit): THREE.Mesh {
  const geo = kit.geo("star", () => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.14 : 0.32, a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 1 });
    g.center();
    return g;
  });
  return new THREE.Mesh(geo, kit.m(0xffd23f, { emissive: 0x7a5a00, metalness: 0.3, roughness: 0.3 }));
}
