/** Three.js scenery and entity meshes for Aurora Breach. */
import * as THREE from "three";
import { disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { dressForest, barkMap, rockMap } from "./forest";
import { ENEMIES, PLAYER_EYE, WEAPONS, type Level, type Pickup, type World } from "./rules";
import type { EnemyKind, WeaponId } from "./stages";

const WEAPON_COLORS: Record<WeaponId, number> = {
  pulse: 0x38bdf8,
  scatter: 0xfbbf24,
  rail: 0xa78bfa,
  nova: 0xfb7185,
};

export type BreachView = {
  group: THREE.Group;
  enemyMeshes: Map<number, THREE.Object3D>;
  pickupMeshes: Map<number, THREE.Object3D>;
  shotMeshes: Map<number, THREE.Object3D>;
  core: THREE.Object3D | null;
  gun: THREE.Group;
  muzzle: THREE.PointLight;
  dispose(): void;
  sync(w: World, bob: number, kick: number): void;
};

function box(w: number, h: number, d: number, color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh {
  return shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)));
}

function eye(r: number, color: number, emissive = color): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(r, 8, 6),
    mat(color, { emissive, emissiveIntensity: 1.1, roughness: 0.2, metalness: 0.1 })
  );
}

function addSpikes(parent: THREE.Object3D, count: number, radius: number, len: number, color: number, y = 0): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(len * 0.18, len, 5),
      mat(color, { metalness: 0.45, roughness: 0.35, map: rockMap() })
    );
    spike.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
    spike.lookAt(0, y + len * 0.2, 0);
    spike.rotateX(Math.PI / 2);
    parent.add(spike);
  }
}

function enemyMesh(kind: EnemyKind): THREE.Object3D {
  const def = ENEMIES[kind];
  const g = new THREE.Group();
  const r = def.radius;

  if (kind === "spark") {
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * 0.92, 1),
      mat(def.color, { emissive: 0x9a3412, emissiveIntensity: 0.35, metalness: 0.55, roughness: 0.28, map: rockMap() })
    );
    g.add(shadowed(shell));
    const collar = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.06, 6, 16), mat(0x0f172a, { metalness: 0.7, roughness: 0.25 }));
    collar.rotation.x = Math.PI / 2;
    g.add(collar);
    const iris = eye(r * 0.28, 0xfde68a, 0xfbbf24);
    iris.position.z = r * 0.72;
    g.add(iris);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.12, 6, 6), mat(0x0f172a, { roughness: 0.4 }));
    pupil.position.z = r * 0.95;
    g.add(pupil);
    const blades = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const blade = box(r * 1.55, 0.04, 0.1, 0xfbbf24, { emissive: 0xf59e0b, emissiveIntensity: 0.55, metalness: 0.4 });
      blade.rotation.y = (i * Math.PI) / 2;
      blades.add(blade);
    }
    blades.position.y = -r * 0.15;
    g.add(blades);
    g.userData.spin = blades;
    for (const sx of [-1, 1]) {
      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.28, 8), mat(0x1e293b, { metalness: 0.65, roughness: 0.3 }));
      thruster.rotation.z = Math.PI / 2;
      thruster.position.set(sx * r * 0.75, -r * 0.25, -r * 0.15);
      g.add(thruster);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, 0.22, 6),
        mat(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 })
      );
      flame.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      flame.position.set(sx * (r * 0.75 + 0.18), -r * 0.25, -r * 0.15);
      g.add(flame);
      g.userData.thrusters = [...(g.userData.thrusters ?? []), flame];
    }
    const antenna = box(0.04, r * 0.7, 0.04, 0x94a3b8, { metalness: 0.6 });
    antenna.position.set(0, r * 0.85, -r * 0.2);
    g.add(antenna);
    const tip = eye(0.05, 0xf97316);
    tip.position.set(0, r * 1.2, -r * 0.2);
    g.add(tip);
  } else if (kind === "mite") {
    const abdomen = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.95, 12, 10),
      mat(def.color, { roughness: 0.4, metalness: 0.15, map: barkMap(), emissive: 0x365314, emissiveIntensity: 0.2 })
    );
    abdomen.scale.set(1.15, 0.85, 1.35);
    g.add(shadowed(abdomen));
    const thorax = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 10, 8), mat(0x4d7c0f, { roughness: 0.45, map: barkMap() }));
    thorax.position.set(0, r * 0.15, r * 0.75);
    g.add(shadowed(thorax));
    const head = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38, 10, 8), mat(0x365314, { roughness: 0.35 }));
    head.position.set(0, r * 0.25, r * 1.15);
    g.add(head);
    for (const sx of [-1, 1]) {
      const e = eye(r * 0.12, 0xfacc15, 0xeab308);
      e.position.set(sx * r * 0.22, r * 0.35, r * 1.35);
      g.add(e);
      const mandible = new THREE.Mesh(new THREE.ConeGeometry(0.06, r * 0.55, 5), mat(0x1a2e05, { metalness: 0.3, roughness: 0.4 }));
      mandible.position.set(sx * r * 0.2, r * 0.05, r * 1.45);
      mandible.rotation.x = Math.PI / 2;
      mandible.rotation.z = sx * 0.35;
      g.add(mandible);
    }
    const legs = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      for (const sx of [-1, 1]) {
        const leg = new THREE.Group();
        const upper = box(0.07, 0.07, r * 0.85, 0x3f6212, { roughness: 0.5 });
        upper.position.z = r * 0.35;
        const tip = box(0.05, 0.05, r * 0.55, 0x1a2e05);
        tip.position.set(sx * 0.08, -r * 0.25, r * 0.85);
        tip.rotation.x = 0.4;
        leg.add(upper, tip);
        leg.position.set(sx * r * 0.55, -r * 0.35, (i - 1) * r * 0.45);
        leg.rotation.y = sx * (0.25 + i * 0.08);
        leg.rotation.z = sx * 0.35;
        legs.add(leg);
      }
    }
    g.add(legs);
    g.userData.legs = legs;
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.08, r * 0.7, 6), mat(0xa3e635, { emissive: 0x65a30d, emissiveIntensity: 0.5 }));
    stinger.rotation.x = Math.PI / 2;
    stinger.position.set(0, 0, -r * 1.15);
    g.add(stinger);
  } else if (kind === "shield") {
    const carapace = new THREE.Mesh(
      new THREE.BoxGeometry(r * 1.7, r * 1.05, r * 1.9),
      mat(def.color, { metalness: 0.72, roughness: 0.22, map: rockMap(), emissive: 0x1e293b, emissiveIntensity: 0.15 })
    );
    g.add(shadowed(carapace));
    const ridge = box(r * 0.35, r * 0.25, r * 2.0, 0x475569, { metalness: 0.8, roughness: 0.2 });
    ridge.position.y = r * 0.55;
    g.add(ridge);
    for (const sx of [-1, 1]) {
      const plate = box(r * 0.35, r * 0.7, r * 1.5, 0x334155, { metalness: 0.75, roughness: 0.28, map: rockMap() });
      plate.position.set(sx * r * 0.95, 0, -r * 0.1);
      plate.rotation.z = sx * -0.25;
      g.add(plate);
    }
    const shield = new THREE.Mesh(
      new THREE.BoxGeometry(r * 1.35, r * 0.95, 0.12),
      mat(0x0ea5e9, { emissive: 0x0284c7, emissiveIntensity: 0.75, metalness: 0.4, roughness: 0.2, transparent: true, opacity: 0.92 })
    );
    shield.position.z = r * 1.05;
    g.add(shield);
    g.userData.shield = shield;
    const hex = new THREE.Mesh(new THREE.CircleGeometry(r * 0.35, 6), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55 }));
    hex.position.z = r * 1.12;
    g.add(hex);
    for (const sx of [-1, 1]) {
      const sensor = eye(0.07, 0xf87171, 0xdc2626);
      sensor.position.set(sx * r * 0.35, r * 0.35, r * 0.85);
      g.add(sensor);
    }
    for (let i = 0; i < 4; i++) {
      for (const sx of [-1, 1]) {
        const leg = box(0.1, 0.12, r * 0.55, 0x1e293b, { metalness: 0.5 });
        leg.position.set(sx * r * 0.7, -r * 0.55, (i - 1.5) * r * 0.35);
        leg.rotation.z = sx * 0.4;
        g.add(leg);
      }
    }
  } else if (kind === "rail") {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.85, 16, 12),
      mat(def.color, { emissive: 0x0891b2, emissiveIntensity: 0.65, metalness: 0.55, roughness: 0.2 })
    );
    g.add(shadowed(core));
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * 0.45, 0),
      mat(0xe0f2fe, { emissive: 0x7dd3fc, emissiveIntensity: 0.95, transparent: true, opacity: 0.85 })
    );
    g.add(inner);
    g.userData.pulse = inner;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 0.55, 10), mat(0xf0f9ff, { emissive: 0x38bdf8, emissiveIntensity: 1.0, metalness: 0.3, roughness: 0.15 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = r * 0.75;
    g.add(lens);
    const rings = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * (1.15 + i * 0.25), 0.04, 6, 20),
        mat(0x67e8f9, { emissive: 0x22d3ee, emissiveIntensity: 0.7, metalness: 0.4 })
      );
      ring.rotation.x = Math.PI / 2 + i * 0.4;
      ring.rotation.z = i * 0.7;
      rings.add(ring);
    }
    g.add(rings);
    g.userData.spin = rings;
  } else if (kind === "sentinel") {
    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(r * 0.5, r * 1.05, 6, 10),
      mat(def.color, { metalness: 0.55, roughness: 0.28, emissive: 0x4a044e, emissiveIntensity: 0.4, map: rockMap() })
    );
    torso.position.y = r * 0.25;
    g.add(shadowed(torso));
    const chest = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 10, 8), mat(0xf0abfc, { emissive: 0xe879f9, emissiveIntensity: 0.95, metalness: 0.2 }));
    chest.position.set(0, r * 0.55, r * 0.35);
    g.add(chest);
    g.userData.pulse = chest;
    const head = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38, 12, 10), mat(0xf5d0fe, { emissive: 0xd946ef, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.35 }));
    head.position.y = r * 1.4;
    g.add(shadowed(head));
    const visor = new THREE.Mesh(new THREE.BoxGeometry(r * 0.55, r * 0.18, 0.08), mat(0x22d3ee, { emissive: 0x06b6d4, emissiveIntensity: 1.0, metalness: 0.4 }));
    visor.position.set(0, r * 1.42, r * 0.32);
    g.add(visor);
    for (const sx of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(r * 0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        mat(0x86198f, { metalness: 0.6, roughness: 0.3, map: rockMap() })
      );
      pauldron.position.set(sx * r * 0.65, r * 0.95, 0);
      pauldron.rotation.z = sx * -0.4;
      g.add(pauldron);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, r * 0.55, 4, 8), mat(0x6b21a8, { metalness: 0.45 }));
      arm.position.set(sx * r * 0.75, r * 0.35, 0.05);
      arm.rotation.z = sx * 0.35;
      g.add(arm);
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 8), mat(0xe0e7ff, { emissive: 0xa78bfa, emissiveIntensity: 0.55, metalness: 0.5 }));
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(sx * r * 0.85, r * 0.15, r * 0.35);
      g.add(cannon);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, r * 0.55, 4, 8), mat(0x581c87, { metalness: 0.4 }));
      leg.position.set(sx * r * 0.28, -r * 0.65, 0);
      g.add(leg);
    }
    addSpikes(g, 5, r * 0.55, r * 0.35, 0x86198f, r * 0.9);
  } else {
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * 0.95, 1),
      mat(def.color, { emissive: 0x7f1d1d, emissiveIntensity: 0.75, metalness: 0.25, roughness: 0.35, map: rockMap() })
    );
    g.add(shadowed(core));
    g.userData.pulse = core;
    for (let i = 0; i < 3; i++) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 10, 8), mat(0xb91c1c, { emissive: 0x991b1b, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.45 }));
      const a = (i / 3) * Math.PI * 2;
      lobe.position.set(Math.cos(a) * r * 0.7, Math.sin(a * 1.3) * r * 0.35, Math.sin(a) * r * 0.7);
      g.add(lobe);
    }
    const rings = new THREE.Group();
    const halo = new THREE.Mesh(new THREE.TorusGeometry(r * 1.35, 0.09, 8, 28), mat(0xf472b6, { emissive: 0xdb2777, emissiveIntensity: 0.85, metalness: 0.35 }));
    halo.rotation.x = Math.PI / 2;
    rings.add(halo);
    const halo2 = halo.clone();
    halo2.rotation.z = Math.PI / 3;
    halo2.scale.setScalar(0.92);
    rings.add(halo2);
    g.add(rings);
    g.userData.spin = rings;
    addSpikes(g, 8, r * 1.05, r * 0.55, 0x7f1d1d, 0);
    const bossEye = eye(r * 0.22, 0xfef08a, 0xfacc15);
    bossEye.position.set(0, r * 0.25, r * 0.85);
    g.add(bossEye);
  }

  g.userData.kind = kind;
  return g;
}

function pickupMesh(kind: Pickup["kind"]): THREE.Object3D {
  const g = new THREE.Group();
  if (kind === "health") {
    // Heal potion vial (kept tiny so environment workers can still rewrite scenery freely).
    const bottle = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.42, 10), mat(0xf87171, { transparent: true, opacity: 0.85, emissive: 0xb91c1c, emissiveIntensity: 0.35 })));
    bottle.position.y = 0.05;
    g.add(bottle);
    const neck = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.14, 8), mat(0xf8fafc, { metalness: 0.2 })));
    neck.position.y = 0.32;
    g.add(neck);
    const crossV = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), mat(0xfef2f2, { emissive: 0xfca5a5, emissiveIntensity: 0.5 })));
    crossV.position.y = 0.06;
    g.add(crossV);
    const crossH = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), mat(0xfef2f2, { emissive: 0xfca5a5, emissiveIntensity: 0.5 })));
    crossH.position.y = 0.06;
    g.add(crossH);
  } else if (kind === "ammo") {
    const crate = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.4), mat(0x92400e, { metalness: 0.25, roughness: 0.55, map: barkMap() })));
    g.add(crate);
    g.add(shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.35, 8), mat(0xfbbf24, { metalness: 0.55, roughness: 0.3 }))));
  } else {
    const mini = buildWeaponModel(kind, 0.55);
    mini.rotation.y = Math.PI / 2;
    g.add(mini);
  }
  return g;
}

/**
 * Firearm-style viewmodels (no melee). Shapes read as pistol / shotgun / marksman / launcher.
 */
function buildWeaponModel(id: WeaponId, scale = 1): THREE.Group {
  const gun = new THREE.Group();
  const col = WEAPON_COLORS[id];
  const polymer = mat(0x1f2937, { metalness: 0.35, roughness: 0.45, map: rockMap() });
  const blued = mat(0x374151, { metalness: 0.85, roughness: 0.28 });
  const steel = mat(0x9ca3af, { metalness: 0.9, roughness: 0.18 });
  const wood = mat(0x78350f, { metalness: 0.15, roughness: 0.65, map: barkMap() });
  const accent = mat(col, { emissive: col, emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.25 });

  if (id === "pulse") {
    // Compact polymer sidearm — rounded receiver, slide, barrel, grip texture
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.38), polymer);
    frame.position.set(0, 0.02, 0);
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.07, 0.34), blued);
    slide.position.set(0, 0.09, -0.02);
    // Bevel the slide nose
    const slideNose = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.08), steel);
    slideNose.position.set(0, 0.085, -0.22);
    gun.userData.slide = slide;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.32, 12), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, -0.4);
    const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.05, 10), steel);
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.set(0, 0.05, -0.58);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.13), mat(0x111827, { metalness: 0.25, roughness: 0.55, map: barkMap() }));
    grip.position.set(0, -0.14, 0.1);
    grip.rotation.x = 0.32;
    const triggerGuard = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 6, 14, Math.PI), steel);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.position.set(0, -0.02, 0.02);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.04, 0.02), steel);
    trigger.position.set(0, -0.02, 0.02);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), mat(0x0f172a, { metalness: 0.55, roughness: 0.35 }));
    mag.position.set(0, -0.18, 0.0);
    const sightF = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.035, 0.018), mat(0xe2e8f0, { metalness: 0.6, roughness: 0.3 }));
    sightF.position.set(0, 0.14, -0.3);
    const sightDot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), accent);
    sightDot.position.set(0, 0.155, -0.3);
    const sightR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.02), mat(0xe2e8f0, { metalness: 0.6 }));
    sightR.position.set(0, 0.13, 0.1);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.2), steel);
    rail.position.set(0, 0.125, -0.02);
    gun.add(frame, slide, slideNose, barrel, muzzleBrake, grip, triggerGuard, trigger, mag, sightF, sightDot, sightR, rail);
    gun.userData.muzzleLocal = new THREE.Vector3(0, 0.05, -0.62);
  } else if (id === "scatter") {
    // Pump-action shotgun
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.36), blued);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.72, 10), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.5);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.55, 8), blued);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.02, -0.42);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 8), wood);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.02, -0.22);
    gun.userData.pump = pump;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.38), wood);
    stock.position.set(0, 0.0, 0.34);
    stock.rotation.x = -0.08;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.12), wood);
    grip.position.set(0, -0.14, 0.08);
    grip.rotation.x = 0.35;
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), accent);
    bead.position.set(0, 0.09, -0.84);
    const ejector = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.08), steel);
    ejector.position.set(0.06, 0.06, -0.05);
    gun.add(receiver, barrel, tube, pump, stock, grip, bead, ejector);
    gun.userData.muzzleLocal = new THREE.Vector3(0, 0.04, -0.88);
  } else if (id === "rail") {
    // Bolt-action marksman rifle with optic
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.5), blued);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.95, 10), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.65);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.42), wood);
    stock.position.set(0, -0.02, 0.4);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.2), wood);
    cheek.position.set(0, 0.08, 0.35);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.1), polymer);
    grip.position.set(0, -0.14, 0.12);
    grip.rotation.x = 0.25;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.12), polymer);
    mag.position.set(0, -0.14, -0.02);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), steel);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(0.08, 0.06, 0.05);
    gun.userData.bolt = bolt;
    // Scope
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 10), mat(0x111827, { metalness: 0.7, roughness: 0.25 }));
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.14, -0.05);
    const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), mat(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.5, metalness: 0.2 }));
    lensF.position.set(0, 0.14, -0.19);
    const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), mat(0x67e8f9, { emissive: col, emissiveIntensity: 0.35 }));
    lensR.position.set(0, 0.14, 0.09);
    const bipod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 4), steel);
    bipod.position.set(0.05, -0.08, -0.35);
    bipod.rotation.z = 0.4;
    gun.add(receiver, barrel, stock, cheek, grip, mag, bolt, scope, lensF, lensR, bipod);
    gun.userData.muzzleLocal = new THREE.Vector3(0, 0.03, -1.12);
  } else {
    // Break-action / revolver grenade launcher (Nova) — chunky, not a sword
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.34), blued);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.42, 12), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.38);
    const chamber = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      mat(col, { emissive: col, emissiveIntensity: 0.75, metalness: 0.35, roughness: 0.25, transparent: true, opacity: 0.92 })
    );
    chamber.position.set(0, 0.1, -0.05);
    gun.userData.chamber = chamber;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.36), wood);
    stock.position.set(0, -0.02, 0.32);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.12), wood);
    grip.position.set(0, -0.16, 0.06);
    grip.rotation.x = 0.3;
    const leafSight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.04), accent);
    leafSight.position.set(0, 0.14, 0.08);
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), steel);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(0, 0.0, 0.12);
    gun.add(receiver, barrel, chamber, stock, grip, leafSight, hinge);
    gun.userData.muzzleLocal = new THREE.Vector3(0, 0.02, -0.6);
  }

  gun.scale.setScalar(scale);
  gun.userData.weaponId = id;
  return gun;
}

function buildMuzzleFlash(color: number): THREE.Group {
  const flash = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.12;
  const side = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), new THREE.MeshBasicMaterial({ color: 0xfff7ed, transparent: true, opacity: 0.7 }));
  side.rotation.x = -Math.PI / 2;
  side.rotation.z = 0.6;
  side.position.set(0.04, 0, -0.06);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 }));
  flash.add(core, cone, side, ring);
  flash.visible = false;
  flash.userData.core = core;
  flash.userData.cone = cone;
  return flash;
}

function buildGun(): { gun: THREE.Group; muzzle: THREE.PointLight; flash: THREE.Group } {
  const gun = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(0.28, -0.22, -0.42);
  gun.add(holder);
  const model = buildWeaponModel("pulse");
  holder.add(model);
  gun.userData.holder = holder;
  gun.userData.model = model;

  const flash = buildMuzzleFlash(WEAPON_COLORS.pulse);
  const mz = (model.userData.muzzleLocal as THREE.Vector3).clone();
  flash.position.copy(mz);
  holder.add(flash);
  gun.userData.flash = flash;

  const muzzle = new THREE.PointLight(0x7dd3fc, 0, 5);
  muzzle.position.copy(mz);
  holder.add(muzzle);
  return { gun, muzzle, flash };
}

function setGunWeapon(gun: THREE.Group, id: WeaponId, muzzle: THREE.PointLight, flash: THREE.Group): void {
  const holder = gun.userData.holder as THREE.Group;
  const prev = gun.userData.model as THREE.Object3D | undefined;
  if (prev && (prev.userData.weaponId as WeaponId) === id) return;
  if (prev) {
    holder.remove(prev);
    disposeScene(prev);
  }
  const model = buildWeaponModel(id);
  holder.add(model);
  gun.userData.model = model;
  const mz = (model.userData.muzzleLocal as THREE.Vector3).clone();
  flash.position.copy(mz);
  muzzle.position.copy(mz);
  const col = WEAPON_COLORS[id];
  (flash.userData.core as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 });
  (flash.userData.cone as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8 });
}

function shotMesh(color: number, fromPlayer: boolean): THREE.Object3D {
  const g = new THREE.Group();
  if (fromPlayer) {
    const bolt = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 6), new THREE.MeshBasicMaterial({ color }));
    bolt.rotation.x = Math.PI / 2;
    g.add(bolt);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5 })));
  } else {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), new THREE.MeshBasicMaterial({ color })));
  }
  return g;
}

export function buildLevel(scene: THREE.Scene, level: Level, opts: { touch?: boolean } = {}): BreachView {
  const group = new THREE.Group();
  const [floorC, wallC, skyTop, skyBot] = level.stage.palette;
  void floorC;
  void wallC;
  scene.background = gradientTexture(`#${skyTop.toString(16).padStart(6, "0")}`, `#${skyBot.toString(16).padStart(6, "0")}`);

  const env = dressForest(group, level, !!opts.touch);
  scene.fog = new THREE.Fog(skyBot, env.fogNear, env.fogFar);

  // Ambient fill so forest canopies stay readable on iPad / SwiftShader.
  const ambient = new THREE.AmbientLight(env.hemi, 0.35);
  group.add(ambient);
  const bounce = new THREE.HemisphereLight(env.hemi, skyBot, 0.55);
  group.add(bounce);

  let core: THREE.Object3D | null = null;
  if (level.core) {
    core = new THREE.Group();
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      mat(0x22d3ee, { emissive: 0x0891b2, emissiveIntensity: 0.75, transparent: true, opacity: 0.92 })
    );
    crystal.position.y = 0.9;
    core.add(shadowed(crystal));
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.25, 8), mat(0x0f172a, { metalness: 0.5, map: rockMap() }));
    base.position.y = 0.15;
    core.add(shadowed(base));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.04, 6, 20), mat(0x67e8f9, { emissive: 0x22d3ee, emissiveIntensity: 0.6 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    core.add(ring);
    const light = new THREE.PointLight(0x22d3ee, 1.6, 10);
    light.position.y = 1.1;
    core.add(light);
    core.position.set(level.core.x, 0, level.core.z);
    core.userData.crystal = crystal;
    group.add(core);
  }

  scene.add(group);
  const { gun, muzzle, flash } = buildGun();

  const enemyMeshes = new Map<number, THREE.Object3D>();
  const pickupMeshes = new Map<number, THREE.Object3D>();
  const shotMeshes = new Map<number, THREE.Object3D>();
  let lastWeapon: WeaponId = "pulse";
  let prevKick = 0;

  return {
    group,
    enemyMeshes,
    pickupMeshes,
    shotMeshes,
    core,
    gun,
    muzzle,
    dispose() {
      disposeScene(group);
      scene.remove(group);
      disposeScene(gun);
    },
    sync(w: World, bob: number, kick: number) {
      const live = new Set<number>();
      for (const e of w.enemies) {
        if (!e.alive) {
          const m = enemyMeshes.get(e.id);
          if (m) {
            group.remove(m);
            disposeScene(m);
            enemyMeshes.delete(e.id);
          }
          continue;
        }
        live.add(e.id);
        let mesh = enemyMeshes.get(e.id);
        if (!mesh) {
          mesh = enemyMesh(e.kind);
          enemyMeshes.set(e.id, mesh);
          group.add(mesh);
        }
        mesh.position.set(e.x, e.y, e.z);
        mesh.rotation.y = e.yaw;
        const spin = mesh.userData.spin as THREE.Object3D | undefined;
        if (spin) spin.rotation.y = w.time * (e.kind === "heart" ? 0.9 : e.kind === "spark" ? 14 : 2.2);
        const pulse = mesh.userData.pulse as THREE.Mesh | undefined;
        if (pulse) {
          pulse.scale.setScalar(1 + Math.sin(w.time * 4 + e.id) * 0.08);
          const pm = pulse.material as THREE.MeshStandardMaterial;
          if (pm.emissiveIntensity !== undefined) pm.emissiveIntensity = 0.7 + Math.sin(w.time * 5 + e.id) * 0.25;
        }
        const shield = mesh.userData.shield as THREE.Mesh | undefined;
        if (shield) {
          const sm = shield.material as THREE.MeshStandardMaterial;
          sm.emissiveIntensity = 0.55 + Math.sin(w.time * 6) * 0.25;
          sm.opacity = 0.85 + Math.sin(w.time * 4) * 0.1;
        }
        const legs = mesh.userData.legs as THREE.Object3D | undefined;
        if (legs) legs.rotation.y = Math.sin(w.time * 8 + e.id) * 0.12;
        const thrusters = mesh.userData.thrusters as THREE.Mesh[] | undefined;
        if (thrusters) {
          for (const t of thrusters) {
            const s = 0.85 + Math.sin(w.time * 18 + e.id) * 0.2;
            t.scale.set(s, 1 + (1 - s), s);
          }
        }
        if (e.kind === "heart" || e.kind === "spark" || e.kind === "rail") {
          mesh.position.y = e.y + Math.sin(w.time * 2 + e.id) * 0.12;
        }
        if (e.kind === "sentinel") mesh.position.y = e.y + Math.sin(w.time * 1.6 + e.id) * 0.05;
      }
      for (const [id, mesh] of [...enemyMeshes]) {
        if (!live.has(id)) {
          group.remove(mesh);
          disposeScene(mesh);
          enemyMeshes.delete(id);
        }
      }

      for (const pk of w.pickups) {
        if (pk.taken) {
          const m = pickupMeshes.get(pk.id);
          if (m) {
            group.remove(m);
            disposeScene(m);
            pickupMeshes.delete(pk.id);
          }
          continue;
        }
        let mesh = pickupMeshes.get(pk.id);
        if (!mesh) {
          mesh = pickupMesh(pk.kind);
          pickupMeshes.set(pk.id, mesh);
          group.add(mesh);
        }
        mesh.position.set(pk.x, 0.55 + Math.sin(w.time * 3 + pk.id) * 0.1, pk.z);
        mesh.rotation.y = w.time * 1.5;
      }

      const shotIds = new Set<number>();
      for (const s of w.shots) {
        if (s.hitscan || s.life <= 0) continue;
        shotIds.add(s.id);
        let mesh = shotMeshes.get(s.id);
        if (!mesh) {
          mesh = shotMesh(s.color, s.fromPlayer);
          shotMeshes.set(s.id, mesh);
          group.add(mesh);
        }
        mesh.position.set(s.x, s.y, s.z);
        if (s.fromPlayer) mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      }
      for (const [id, mesh] of [...shotMeshes]) {
        if (!shotIds.has(id)) {
          group.remove(mesh);
          disposeScene(mesh);
          shotMeshes.delete(id);
        }
      }

      if (core) {
        const crystal = core.userData.crystal as THREE.Object3D;
        crystal.rotation.y = w.time * 1.4;
        crystal.position.y = 0.9 + Math.sin(w.time * 2.2) * 0.08;
        core.visible = !w.coreSealed;
      }

      if (w.player.weapon !== lastWeapon) {
        setGunWeapon(gun, w.player.weapon, muzzle, flash);
        lastWeapon = w.player.weapon;
      }
      const col = WEAPON_COLORS[w.player.weapon];
      muzzle.color.setHex(col);
      // Drive muzzle light from kick so app.ts need not own flash timing.
      const wpn = WEAPONS[w.player.weapon];
      const kickBoost = wpn.blast > 0 ? 3.2 : wpn.pellets > 1 ? 2.8 : wpn.speed === 0 ? 3.0 : 2.4;
      muzzle.intensity = kick * kickBoost;

      const flashOn = kick > 0.12;
      flash.visible = flashOn;
      if (flashOn) {
        const f = 0.55 + kick * 1.5;
        flash.scale.setScalar(f * (w.player.weapon === "scatter" ? 1.4 : w.player.weapon === "nova" ? 1.55 : w.player.weapon === "rail" ? 1.25 : 1));
        flash.rotation.z = kick * 2.2;
      }

      const model = gun.userData.model as THREE.Group;
      // Firearm part animations on recoil rising edge / while kicking
      const slide = model?.userData.slide as THREE.Mesh | undefined;
      if (slide) slide.position.z = -0.04 - kick * 0.08;
      const pump = model?.userData.pump as THREE.Mesh | undefined;
      if (pump) pump.position.z = -0.22 + kick * 0.12;
      const bolt = model?.userData.bolt as THREE.Mesh | undefined;
      if (bolt) {
        bolt.rotation.z = Math.PI / 2 + kick * 1.2;
        bolt.position.x = 0.08 + kick * 0.04;
      }
      const chamber = model?.userData.chamber as THREE.Mesh | undefined;
      if (chamber) {
        const cm = chamber.material as THREE.MeshStandardMaterial;
        cm.emissiveIntensity = 0.65 + Math.sin(w.time * 6) * 0.2 + kick * 0.55;
        chamber.scale.setScalar(1 + kick * 0.08);
      }

      const kickScale = wpn.cooldown > 0.5 ? 1.25 : 1;
      gun.position.set(bob * 0.01, bob * 0.02, kick * 0.12 * kickScale);
      gun.rotation.x = kick * 0.22 * kickScale;
      gun.rotation.z = kick * -0.05;
      gun.rotation.y = bob * 0.015;
      // Slight settle after shot
      if (kick < prevKick && kick > 0) gun.rotation.x += (prevKick - kick) * 0.05;
      prevKick = kick;
    },
  };
}

export function syncCamera(camera: THREE.PerspectiveCamera, e: { x: number; y: number; z: number; yaw: number; pitch: number }, bob: number): void {
  camera.position.set(e.x, PLAYER_EYE + bob * 0.04, e.z);
  const lookX = e.x + Math.sin(e.yaw) * Math.cos(e.pitch);
  const lookY = PLAYER_EYE + bob * 0.04 + Math.sin(e.pitch);
  const lookZ = e.z + Math.cos(e.yaw) * Math.cos(e.pitch);
  camera.lookAt(lookX, lookY, lookZ);
}

export function flashHit(scene: THREE.Scene, x: number, y: number, z: number, color: number): THREE.Points {
  const n = 16;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = x + (Math.random() - 0.5) * 0.5;
    pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.5;
    pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.14, transparent: true, opacity: 0.95 }));
  scene.add(pts);
  return pts;
}
