/**
 * Procedural forest scenery for Aurora Breach.
 * Cheap shared textures + instancing keep iPad fill-rate under control.
 */
import * as THREE from "three";
import { mat, shadowed } from "../kit/three";
import { TILE, type Level } from "./rules";
import type { BiomeId } from "./stages";

export type BiomeLook = {
  grass: number;
  dirt: number;
  trunk: number;
  leaf: number;
  leaf2: number;
  rock: number;
  moss: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  hemi: number;
  /** Extra emissive tint for glow / corrupt biomes. */
  glow?: number;
  snow?: boolean;
  mushrooms?: boolean;
  dense?: boolean;
};

export const BIOMES: Record<BiomeId, BiomeLook> = {
  clearing: { grass: 0x4d7c0f, dirt: 0x57534e, trunk: 0x44403c, leaf: 0x65a30d, leaf2: 0x3f6212, rock: 0x78716c, moss: 0x3f6212, fogNear: 22, fogFar: 55, sun: 0xfff7ed, hemi: 0xbae6fd },
  pine: { grass: 0x3f6212, dirt: 0x44403c, trunk: 0x292524, leaf: 0x166534, leaf2: 0x14532d, rock: 0x57534e, moss: 0x365314, fogNear: 16, fogFar: 42, sun: 0xe2e8f0, hemi: 0x93c5fd, dense: true },
  jungle: { grass: 0x15803d, dirt: 0x365314, trunk: 0x3f2e14, leaf: 0x22c55e, leaf2: 0x166534, rock: 0x57534e, moss: 0x4d7c0f, fogNear: 14, fogFar: 38, sun: 0xfef9c3, hemi: 0x86efac, dense: true },
  autumn: { grass: 0xa16207, dirt: 0x78350f, trunk: 0x44403c, leaf: 0xea580c, leaf2: 0xb45309, rock: 0x78716c, moss: 0x854d0e, fogNear: 18, fogFar: 48, sun: 0xffedd5, hemi: 0xfcd34d },
  mushroom: { grass: 0x4c1d95, dirt: 0x2e1065, trunk: 0x1e1b4b, leaf: 0xa78bfa, leaf2: 0x7c3aed, rock: 0x5b21b6, moss: 0x6d28d9, fogNear: 12, fogFar: 36, sun: 0xe9d5ff, hemi: 0xc4b5fd, glow: 0xa78bfa, mushrooms: true },
  ridge: { grass: 0x4d7c0f, dirt: 0x57534e, trunk: 0x44403c, leaf: 0x65a30d, leaf2: 0x3f6212, rock: 0x64748b, moss: 0x3f6212, fogNear: 24, fogFar: 60, sun: 0xf0f9ff, hemi: 0xbae6fd },
  snow: { grass: 0xe2e8f0, dirt: 0x94a3b8, trunk: 0x44403c, leaf: 0x166534, leaf2: 0x0f766e, rock: 0x94a3b8, moss: 0xcbd5e1, fogNear: 14, fogFar: 40, sun: 0xf8fafc, hemi: 0xe0f2fe, snow: true },
  glow: { grass: 0x1e1b4b, dirt: 0x312e81, trunk: 0x1e1b4b, leaf: 0xd946ef, leaf2: 0x7c3aed, rock: 0x4c1d95, moss: 0x86198f, fogNear: 12, fogFar: 34, sun: 0xf5d0fe, hemi: 0xe879f9, glow: 0xe879f9, dense: true },
  corrupt: { grass: 0x7f1d1d, dirt: 0x450a0a, trunk: 0x1c1917, leaf: 0xef4444, leaf2: 0xb91c1c, rock: 0x7f1d1d, moss: 0x991b1b, fogNear: 10, fogFar: 32, sun: 0xfecaca, hemi: 0xf87171, glow: 0xf43f5e, dense: true },
  grove: { grass: 0x1e293b, dirt: 0x0f172a, trunk: 0x0f172a, leaf: 0xc026d3, leaf2: 0x4c1d95, rock: 0x334155, moss: 0x581c87, fogNear: 14, fogFar: 40, sun: 0xfae8ff, hemi: 0xf0abfc, glow: 0xf0abfc },
};

function canvasTex(paint: (g: CanvasRenderingContext2D, s: number) => void, size = 64): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 2;
  return t;
}

let grassTex: THREE.CanvasTexture | null = null;
let barkTex: THREE.CanvasTexture | null = null;
let rockTex: THREE.CanvasTexture | null = null;
let leafTex: THREE.CanvasTexture | null = null;
let dirtTex: THREE.CanvasTexture | null = null;

export function grassMap(): THREE.CanvasTexture {
  return (grassTex ??= canvasTex((g, s) => {
    g.fillStyle = "#3f6212";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = i % 3 ? "#65a30d" : "#84cc16";
      g.globalAlpha = 0.35 + (i % 4) * 0.1;
      const x = (i * 17) % s;
      const y = (i * 29) % s;
      g.beginPath();
      g.moveTo(x, y + 6);
      g.lineTo(x + ((i % 5) - 2), y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }));
}

export function barkMap(): THREE.CanvasTexture {
  return (barkTex ??= canvasTex((g, s) => {
    g.fillStyle = "#44403c";
    g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 4) {
      g.strokeStyle = x % 8 ? "#292524" : "#57534e";
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + (x % 3), s);
      g.stroke();
    }
    for (let i = 0; i < 20; i++) {
      g.fillStyle = "rgba(0,0,0,0.15)";
      g.fillRect((i * 13) % s, (i * 23) % s, 3, 8);
    }
  }));
}

export function rockMap(): THREE.CanvasTexture {
  return (rockTex ??= canvasTex((g, s) => {
    g.fillStyle = "#78716c";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = i % 2 ? "#57534e" : "#a8a29e";
      g.globalAlpha = 0.35;
      g.beginPath();
      g.arc((i * 19) % s, (i * 31) % s, 4 + (i % 5), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }));
}

export function leafMap(): THREE.CanvasTexture {
  return (leafTex ??= canvasTex((g, s) => {
    g.fillStyle = "#166534";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = i % 2 ? "#22c55e" : "#4d7c0f";
      g.globalAlpha = 0.5;
      const x = (i * 11) % s;
      const y = (i * 17) % s;
      g.beginPath();
      g.ellipse(x, y, 5, 3, (i % 7) * 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }));
}

export function dirtMap(): THREE.CanvasTexture {
  return (dirtTex ??= canvasTex((g, s) => {
    g.fillStyle = "#57534e";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 80; i++) {
      g.fillStyle = i % 2 ? "#44403c" : "#78716c";
      g.globalAlpha = 0.4;
      g.fillRect((i * 7) % s, (i * 13) % s, 2, 2);
    }
    g.globalAlpha = 1;
  }));
}

const hash = (x: number, z: number, salt = 0): number => {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

function makeTree(look: BiomeLook, variant: number): THREE.Group {
  const g = new THREE.Group();
  const h = 2.2 + variant * 0.9;
  const trunkR = 0.12 + variant * 0.04;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(trunkR * 0.7, trunkR, h * 0.55, 6),
    mat(look.trunk, { map: barkMap(), roughness: 0.9, metalness: 0.05 })
  );
  trunk.position.y = h * 0.28;
  g.add(shadowed(trunk, true, false));

  if (look.snow) {
    // Evergreen cones
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.55 - i * 0.1, 0.85, 7),
        mat(look.leaf, { map: leafMap(), roughness: 0.75, emissive: look.glow ?? 0x000000, emissiveIntensity: look.glow ? 0.15 : 0 })
      );
      cone.position.y = h * 0.45 + i * 0.55;
      g.add(shadowed(cone, true, false));
    }
    const snowCap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 4), mat(0xf8fafc, { roughness: 0.95 }));
    snowCap.position.y = h * 0.45 + 1.7;
    g.add(snowCap);
  } else if (look.dense && variant > 0.5) {
    // Broad jungle / glow canopy — stacked icosahedra
    for (let i = 0; i < 3; i++) {
      const canopy = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.55 - i * 0.05, 0),
        mat(i % 2 ? look.leaf : look.leaf2, {
          map: leafMap(),
          roughness: 0.7,
          emissive: look.glow ?? 0x000000,
          emissiveIntensity: look.glow ? 0.25 : 0,
        })
      );
      canopy.position.set((i - 1) * 0.25, h * 0.55 + i * 0.2, (i % 2) * 0.2);
      g.add(shadowed(canopy, true, false));
    }
  } else {
    // Deciduous blob canopy
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.7 + variant * 0.15, 8, 6),
      mat(look.leaf, {
        map: leafMap(),
        roughness: 0.72,
        emissive: look.glow ?? 0x000000,
        emissiveIntensity: look.glow ? 0.2 : 0,
      })
    );
    canopy.position.y = h * 0.55 + 0.35;
    canopy.scale.set(1.15, 0.85, 1.1);
    g.add(shadowed(canopy, true, false));
    const canopy2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 7, 5),
      mat(look.leaf2, { map: leafMap(), roughness: 0.75, emissive: look.glow ?? 0x000000, emissiveIntensity: look.glow ? 0.15 : 0 })
    );
    canopy2.position.set(0.35, h * 0.55 + 0.15, -0.15);
    g.add(canopy2);
  }
  return g;
}

function makeBush(look: BiomeLook): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 + i * 0.04, 6, 5),
      mat(i % 2 ? look.leaf : look.leaf2, { map: leafMap(), roughness: 0.8, emissive: look.glow ?? 0x000000, emissiveIntensity: look.glow ? 0.12 : 0 })
    );
    ball.position.set((i - 1) * 0.18, 0.18, (i % 2) * 0.12);
    g.add(ball);
  }
  return g;
}

function makeRock(look: BiomeLook, big: boolean, jitter = 0.5): THREE.Mesh {
  const s = big ? 0.55 + jitter * 0.25 : 0.25 + jitter * 0.15;
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(s, 0),
    mat(look.rock, { map: rockMap(), roughness: 0.92, metalness: 0.08 })
  );
  rock.scale.set(1, 0.65 + (big ? 0.4 : 0.2), 1.1);
  return shadowed(rock, true, true);
}

function makeMushroom(look: BiomeLook): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.28, 6), mat(0xf5f5f4, { roughness: 0.7 }));
  stem.position.y = 0.14;
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(look.glow ?? look.leaf, { emissive: look.glow ?? look.leaf, emissiveIntensity: 0.55, roughness: 0.45 })
  );
  cap.position.y = 0.28;
  g.add(stem, cap);
  return g;
}

function makeFern(look: BiomeLook): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.45, 4),
      mat(look.moss, { roughness: 0.85 })
    );
    blade.position.y = 0.2;
    blade.rotation.z = (i - 2) * 0.35;
    blade.rotation.x = 0.2;
    g.add(blade);
  }
  return g;
}

/** Solid wall cell as rocky outcrop + trunks + ivy (collision still uses the grid). */
function wallCluster(look: BiomeLook, cx: number, cz: number): THREE.Group {
  const g = new THREE.Group();
  const rockMat = mat(look.rock, { map: rockMap(), roughness: 0.92, metalness: 0.08, emissive: look.moss, emissiveIntensity: 0.05 });
  // Irregular boulder pile instead of a single cube face.
  const boulders = 3 + Math.floor(hash(cx, cz, 3) * 3);
  for (let i = 0; i < boulders; i++) {
    const s = 0.55 + hash(cx, cz, 4 + i) * 0.55;
    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    boulder.position.set(
      (hash(cx, cz, 10 + i) - 0.5) * TILE * 0.45,
      s * 0.55 + hash(cx, cz, 20 + i) * 0.4,
      (hash(cx, cz, 30 + i) - 0.5) * TILE * 0.45
    );
    boulder.rotation.set(hash(cx, cz, 40 + i), hash(cx, cz, 50 + i) * Math.PI, hash(cx, cz, 60 + i));
    boulder.scale.set(1.1, 0.75 + hash(cx, cz, 70 + i) * 0.5, 1.05);
    g.add(shadowed(boulder));
  }
  // Tall back plate keeps sightlines blocked like the old wall box.
  const h = 2.2 + hash(cx, cz, 2) * 0.7;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.88, h, TILE * 0.88), rockMat);
  plate.position.y = h / 2;
  g.add(shadowed(plate));
  // Moss / canopy cap
  const moss = new THREE.Mesh(
    new THREE.BoxGeometry(TILE * 0.95, 0.16, TILE * 0.95),
    mat(look.moss, { map: grassMap(), roughness: 0.95 })
  );
  moss.position.y = h + 0.02;
  g.add(moss);
  // Ivy strips on the face toward the playable cell
  for (let i = 0; i < 2; i++) {
    const ivy = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 1.1),
      mat(look.leaf, { map: leafMap(), roughness: 0.85, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    ivy.position.set((i - 0.5) * 0.5, 1.0 + hash(cx, cz, 80 + i) * 0.4, TILE * 0.45);
    g.add(ivy);
  }
  // 1–2 packed trunks rising from the rocks
  const trunks = 1 + (hash(cx, cz, 5) > 0.45 ? 1 : 0);
  for (let i = 0; i < trunks; i++) {
    const tree = makeTree(look, hash(cx, cz, 7 + i));
    tree.position.set((hash(cx, cz, 8 + i) - 0.5) * 0.55, 0.1, (hash(cx, cz, 9 + i) - 0.5) * 0.55);
    tree.scale.setScalar(0.85 + hash(cx, cz, 10 + i) * 0.45);
    g.add(tree);
  }
  if (look.snow) {
    const snow = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.96, 0.1, TILE * 0.96), mat(0xf8fafc, { roughness: 0.98 }));
    snow.position.y = h + 0.12;
    g.add(snow);
  }
  return g;
}

/**
 * Builds ground, walls-as-cliffs, trees, grass instances, bushes, rocks.
 * Does not change collision — decorative only on open cells.
 */
export function dressForest(group: THREE.Group, level: Level, touch: boolean): { fogNear: number; fogFar: number; sun: number; hemi: number } {
  const look = BIOMES[level.stage.biome];
  const occupied = new Set<string>();
  for (const e of level.enemies) occupied.add(`${Math.floor(e.x / TILE)},${Math.floor(e.z / TILE)}`);
  for (const p of level.pickups) occupied.add(`${Math.floor(p.x / TILE)},${Math.floor(p.z / TILE)}`);
  if (level.core) occupied.add(`${Math.floor(level.core.x / TILE)},${Math.floor(level.core.z / TILE)}`);
  occupied.add(`${Math.floor(level.player.x / TILE)},${Math.floor(level.player.z / TILE)}`);

  const grassMat = mat(look.grass, { map: grassMap(), roughness: 0.95, metalness: 0.02 });
  grassMat.map!.repeat.set(2, 2);
  const dirtMat = mat(look.dirt, { map: dirtMap(), roughness: 0.92, metalness: 0.05 });

  // Shared grass blade geometry for instancing (thin quads read better than cones).
  const bladeGeo = new THREE.PlaneGeometry(0.08, 0.32);
  bladeGeo.translate(0, 0.16, 0);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: look.leaf2,
    map: grassMap(),
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: look.glow ?? 0x000000,
    emissiveIntensity: look.glow ? 0.1 : 0,
  });
  const grassDummy = new THREE.Object3D();
  const grassTransforms: { x: number; y: number; z: number; s: number; ry: number }[] = [];

  const maxTrees = touch ? 55 : 90;
  let treeCount = 0;

  for (let cz = 0; cz < level.rows; cz++) {
    for (let cx = 0; cx < level.cols; cx++) {
      const x = (cx + 0.5) * TILE;
      const z = (cz + 0.5) * TILE;
      const wall = level.grid[cz * level.cols + cx];
      if (wall) {
        const cluster = wallCluster(look, cx, cz);
        cluster.position.set(x, 0, z);
        group.add(cluster);
        continue;
      }

      // Ground tile with slight height noise (visual only)
      const lift = (hash(cx, cz, 1) - 0.5) * 0.08;
      const path = hash(cx, cz, 2) > 0.78;
      const tile = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.98, 0.14, TILE * 0.98), path ? dirtMat : grassMat);
      tile.position.set(x, -0.05 + lift, z);
      group.add(shadowed(tile, false, true));

      // Edge rim / root mound near walls
      let nearWall = false;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= level.cols || nz >= level.rows) continue;
        if (level.grid[nz * level.cols + nx]) nearWall = true;
      }

      const key = `${cx},${cz}`;
      const clear = !occupied.has(key);

      // Grass blades (collect for instancing)
      const blades = look.dense ? 7 : 4;
      if (!path) {
        for (let i = 0; i < blades; i++) {
          grassTransforms.push({
            x: x + (hash(cx, cz, 20 + i) - 0.5) * TILE * 0.8,
            y: lift,
            z: z + (hash(cx, cz, 40 + i) - 0.5) * TILE * 0.8,
            s: 0.7 + hash(cx, cz, 60 + i) * 0.8,
            ry: hash(cx, cz, 80 + i) * Math.PI * 2,
          });
        }
      }

      if (nearWall && clear && hash(cx, cz, 11) > 0.4) {
        const bush = makeBush(look);
        bush.position.set(x + (hash(cx, cz, 12) - 0.5) * 0.6, lift, z + (hash(cx, cz, 13) - 0.5) * 0.6);
        bush.scale.setScalar(0.8 + hash(cx, cz, 14) * 0.5);
        group.add(bush);
      }

      if (nearWall && clear && hash(cx, cz, 15) > 0.55) {
        const rock = makeRock(look, hash(cx, cz, 16) > 0.7, hash(cx, cz, 16));
        rock.position.set(x + (hash(cx, cz, 17) - 0.5) * 0.7, lift + 0.05, z + (hash(cx, cz, 18) - 0.5) * 0.7);
        rock.rotation.y = hash(cx, cz, 19) * Math.PI;
        group.add(rock);
      }

      if (clear && nearWall && hash(cx, cz, 21) > 0.45) {
        const fern = makeFern(look);
        fern.position.set(x + (hash(cx, cz, 22) - 0.5) * 0.5, lift, z + (hash(cx, cz, 23) - 0.5) * 0.5);
        group.add(fern);
      }

      if (look.mushrooms && clear && hash(cx, cz, 24) > 0.62) {
        const m = makeMushroom(look);
        m.position.set(x + (hash(cx, cz, 25) - 0.5) * 0.5, lift, z + (hash(cx, cz, 26) - 0.5) * 0.5);
        m.scale.setScalar(0.8 + hash(cx, cz, 27) * 0.6);
        group.add(m);
      }

      // Decorative trees — edges first; sparse corner trees in open clearings
      const treeChance = look.dense ? 0.28 : 0.16;
      if (clear && treeCount < maxTrees && (nearWall ? hash(cx, cz, 28) < treeChance : hash(cx, cz, 28) < treeChance * 0.35)) {
        const tree = makeTree(look, hash(cx, cz, 29));
        const edge = nearWall ? 0.35 : 0.7;
        tree.position.set(x + (hash(cx, cz, 30) - 0.5) * edge, lift, z + (hash(cx, cz, 31) - 0.5) * edge);
        tree.rotation.y = hash(cx, cz, 32) * Math.PI * 2;
        tree.scale.setScalar(0.9 + hash(cx, cz, 33) * 0.45);
        group.add(tree);
        treeCount++;
      }
    }
  }

  // Cap grass instances for fill rate (touch devices get fewer).
  const maxGrass = touch ? 420 : 900;
  const use = grassTransforms.length > maxGrass ? grassTransforms.filter((_, i) => i % Math.ceil(grassTransforms.length / maxGrass) === 0) : grassTransforms;
  if (use.length) {
    const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, use.length);
    inst.castShadow = false;
    inst.receiveShadow = false;
    for (let i = 0; i < use.length; i++) {
      const t = use[i];
      grassDummy.position.set(t.x, t.y, t.z);
      grassDummy.rotation.set(0, t.ry, 0);
      grassDummy.scale.setScalar(t.s);
      grassDummy.updateMatrix();
      inst.setMatrixAt(i, grassDummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  // Soft ground mist lights for glow biomes (few point lights only).
  if (look.glow) {
    const step = look.dense ? 4 : 5;
    for (let cz = 2; cz < level.rows - 2; cz += step) {
      for (let cx = 2; cx < level.cols - 2; cx += step) {
        if (level.grid[cz * level.cols + cx]) continue;
        const pl = new THREE.PointLight(look.glow, 0.55, 6);
        pl.position.set((cx + 0.5) * TILE, 1.2, (cz + 0.5) * TILE);
        group.add(pl);
      }
    }
  }

  return { fogNear: look.fogNear, fogFar: look.fogFar, sun: look.sun, hemi: look.hemi };
}
