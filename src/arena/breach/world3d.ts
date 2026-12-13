/** Three.js scenery and entity meshes for Aurora Breach. */
import * as THREE from "three";
import { disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { ENEMIES, PLAYER_EYE, TILE, type Level, type Pickup, type World } from "./rules";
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
  shotMeshes: Map<number, THREE.Mesh>;
  core: THREE.Object3D | null;
  gun: THREE.Group;
  muzzle: THREE.PointLight;
  dispose(): void;
  sync(w: World, bob: number, kick: number): void;
};

function box(w: number, h: number, d: number, color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh {
  return shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)));
}

function enemyMesh(kind: EnemyKind): THREE.Object3D {
  const def = ENEMIES[kind];
  const g = new THREE.Group();
  if (kind === "spark") {
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(def.radius, 0), mat(def.color, { emissive: def.color, emissiveIntensity: 0.45, metalness: 0.3 }));
    g.add(shadowed(body));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 1.15, 0.05, 8, 16), mat(0xfde68a, { emissive: 0xfbbf24, emissiveIntensity: 0.6 }));
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  } else if (kind === "mite") {
    const body = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 12, 10), mat(def.color, { roughness: 0.35 }));
    g.add(shadowed(body));
    for (const sx of [-1, 1]) {
      const leg = box(0.08, 0.08, def.radius * 1.4, 0x365314);
      leg.position.set(sx * def.radius * 0.6, -def.radius * 0.3, 0);
      g.add(leg);
    }
  } else if (kind === "shield") {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 1.6, def.radius * 1.2, def.radius * 1.8), mat(def.color, { metalness: 0.65, roughness: 0.25 }));
    g.add(shadowed(shell));
    const face = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 1.05, def.radius * 0.7, 0.08), mat(0x0ea5e9, { emissive: 0x0284c7, emissiveIntensity: 0.5 }));
    face.position.z = def.radius * 0.95;
    g.add(face);
  } else if (kind === "rail") {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 16, 12), mat(def.color, { emissive: def.color, emissiveIntensity: 0.55, metalness: 0.4 }));
    g.add(shadowed(orb));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.5, 10), mat(0xe0f2fe, { emissive: 0x7dd3fc, emissiveIntensity: 0.8 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = def.radius * 0.7;
    g.add(lens);
  } else if (kind === "sentinel") {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(def.radius * 0.55, def.radius * 1.1, 6, 10), mat(def.color, { metalness: 0.5, roughness: 0.3, emissive: 0x4a044e, emissiveIntensity: 0.35 }));
    torso.position.y = def.radius * 0.2;
    g.add(shadowed(torso));
    const head = new THREE.Mesh(new THREE.SphereGeometry(def.radius * 0.4, 12, 10), mat(0xf5d0fe, { emissive: 0xe879f9, emissiveIntensity: 0.5 }));
    head.position.y = def.radius * 1.35;
    g.add(head);
  } else {
    // Chronophage Heart
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(def.radius, 1), mat(def.color, { emissive: 0x7f1d1d, emissiveIntensity: 0.7, metalness: 0.2, roughness: 0.4 }));
    g.add(shadowed(core));
    const halo = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 1.35, 0.08, 8, 24), mat(0xf472b6, { emissive: 0xdb2777, emissiveIntensity: 0.8 }));
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
    const halo2 = halo.clone();
    halo2.rotation.z = Math.PI / 3;
    g.add(halo2);
  }
  g.userData.kind = kind;
  return g;
}

function pickupMesh(kind: Pickup["kind"]): THREE.Object3D {
  const g = new THREE.Group();
  if (kind === "health") {
    g.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.12), mat(0xf8fafc))));
    g.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.14), mat(0xef4444, { emissive: 0xb91c1c, emissiveIntensity: 0.4 }))));
    g.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.14), mat(0xef4444, { emissive: 0xb91c1c, emissiveIntensity: 0.4 }))));
  } else if (kind === "ammo") {
    g.add(shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.45, 10), mat(0xfbbf24, { metalness: 0.4 }))));
  } else {
    const c = WEAPON_COLORS[kind];
    g.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.22), mat(c, { emissive: c, emissiveIntensity: 0.35, metalness: 0.5 }))));
    g.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.45), mat(0xe2e8f0, { metalness: 0.6 }))));
  }
  return g;
}

function buildGun(): { gun: THREE.Group; muzzle: THREE.PointLight } {
  const gun = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.55), mat(0x334155, { metalness: 0.55, roughness: 0.35 }));
  body.position.set(0.22, -0.18, -0.45);
  gun.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.4, 10), mat(0x94a3b8, { metalness: 0.7, roughness: 0.25 }));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.22, -0.16, -0.75);
  gun.add(barrel);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mat(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.9 }));
  glow.position.set(0.22, -0.16, -0.95);
  gun.add(glow);
  gun.userData.glow = glow;
  const muzzle = new THREE.PointLight(0x7dd3fc, 0, 4);
  muzzle.position.set(0.22, -0.16, -0.95);
  gun.add(muzzle);
  return { gun, muzzle };
}

export function buildLevel(scene: THREE.Scene, level: Level): BreachView {
  const group = new THREE.Group();
  const [floorC, wallC, skyTop, skyBot] = level.stage.palette;
  scene.background = gradientTexture(`#${skyTop.toString(16).padStart(6, "0")}`, `#${skyBot.toString(16).padStart(6, "0")}`);
  scene.fog = new THREE.Fog(skyBot, 18, 48);

  const floorMat = mat(floorC, { roughness: 0.75, metalness: 0.12 });
  // Lift wall albedo so software WebGL and iPad still show shape.
  const wallMat = mat(wallC, { roughness: 0.62, metalness: 0.18, emissive: wallC, emissiveIntensity: 0.08 });
  const accent = mat(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.55, roughness: 0.35 });

  for (let cz = 0; cz < level.rows; cz++) {
    for (let cx = 0; cx < level.cols; cx++) {
      const x = (cx + 0.5) * TILE;
      const z = (cz + 0.5) * TILE;
      if (level.grid[cz * level.cols + cx]) {
        const h = 2.6 + ((cx + cz) % 3) * 0.15;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.98, h, TILE * 0.98), wallMat);
        wall.position.set(x, h / 2, z);
        group.add(shadowed(wall));
        if ((cx + cz) % 4 === 0) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.2, 0.08, TILE * 0.98), accent);
          strip.position.set(x, 1.2, z);
          group.add(strip);
        }
      } else {
        const tile = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.98, 0.12, TILE * 0.98), floorMat);
        tile.position.set(x, -0.06, z);
        group.add(shadowed(tile, false, true));
        if ((cx + cz) % 5 === 0) {
          const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 }));
          glow.rotation.x = -Math.PI / 2;
          glow.position.set(x, 0.02, z);
          group.add(glow);
        }
      }
    }
  }

  // Ceiling strips for depth (skip on low-end: still cheap boxes).
  for (let cz = 1; cz < level.rows - 1; cz += 2) {
    for (let cx = 1; cx < level.cols - 1; cx += 3) {
      if (level.grid[cz * level.cols + cx]) continue;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(TILE * 2.2, 0.12, 0.25), mat(0x1e293b, { metalness: 0.4 }));
      beam.position.set((cx + 0.5) * TILE, 2.85, (cz + 0.5) * TILE);
      group.add(beam);
    }
  }

  let core: THREE.Object3D | null = null;
  if (level.core) {
    core = new THREE.Group();
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat(0x22d3ee, { emissive: 0x0891b2, emissiveIntensity: 0.75, transparent: true, opacity: 0.92 }));
    crystal.position.y = 0.9;
    core.add(shadowed(crystal));
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.25, 8), mat(0x0f172a, { metalness: 0.5 }));
    base.position.y = 0.15;
    core.add(shadowed(base));
    const light = new THREE.PointLight(0x22d3ee, 1.4, 8);
    light.position.y = 1.1;
    core.add(light);
    core.position.set(level.core.x, 0, level.core.z);
    core.userData.crystal = crystal;
    group.add(core);
  }

  scene.add(group);
  const { gun, muzzle } = buildGun();

  const enemyMeshes = new Map<number, THREE.Object3D>();
  const pickupMeshes = new Map<number, THREE.Object3D>();
  const shotMeshes = new Map<number, THREE.Mesh>();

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
      // Enemies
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
        if (e.kind === "heart" || e.kind === "spark" || e.kind === "rail") {
          mesh.rotation.y += w.time * (e.kind === "heart" ? 0.6 : 1.2);
          mesh.position.y = e.y + Math.sin(w.time * 2 + e.id) * 0.12;
        }
      }
      for (const [id, mesh] of [...enemyMeshes]) {
        if (!live.has(id)) {
          group.remove(mesh);
          disposeScene(mesh);
          enemyMeshes.delete(id);
        }
      }

      // Pickups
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

      // Shots
      const shotIds = new Set<number>();
      for (const s of w.shots) {
        if (s.hitscan || s.life <= 0) continue;
        shotIds.add(s.id);
        let mesh = shotMeshes.get(s.id);
        if (!mesh) {
          mesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: s.color }));
          shotMeshes.set(s.id, mesh);
          group.add(mesh);
        }
        mesh.position.set(s.x, s.y, s.z);
      }
      for (const [id, mesh] of [...shotMeshes]) {
        if (!shotIds.has(id)) {
          group.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          shotMeshes.delete(id);
        }
      }

      if (core) {
        const crystal = core.userData.crystal as THREE.Object3D;
        crystal.rotation.y = w.time * 1.4;
        crystal.position.y = 0.9 + Math.sin(w.time * 2.2) * 0.08;
        core.visible = !w.coreSealed;
      }

      // Viewmodel
      const glow = gun.userData.glow as THREE.Mesh;
      const col = WEAPON_COLORS[w.player.weapon];
      (glow.material as THREE.MeshStandardMaterial).color.setHex(col);
      (glow.material as THREE.MeshStandardMaterial).emissive.setHex(col);
      muzzle.color.setHex(col);
      gun.position.set(0, bob * 0.02, kick * 0.08);
      gun.rotation.x = kick * 0.15;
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
  const n = 12;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = x + (Math.random() - 0.5) * 0.4;
    pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.4;
    pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.12, transparent: true, opacity: 0.9 }));
  scene.add(pts);
  return pts;
}
