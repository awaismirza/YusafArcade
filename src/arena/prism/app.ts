import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { getBest, saveBest } from "../../ui/arcadeKit";
import { startShell } from "../kit/shell";
import { addLights, disposeScene, gradientTexture, mat } from "../kit/three";
import { addExitButton, el, hud, showPicker } from "../kit/ui";
import { BOARDS, readBoard, trace, pointsFor, tapMask, turnBudget, type Point } from "./rules";
import "./style.css";

export function start(onExit: () => void): () => void {
  const shell = startShell("#08232b");
  const { root, renderer } = shell;
  root.classList.add("prism-foundry");
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  scene.background = gradientTexture("#081b32", "#155058");
  addLights(scene, { hemiSky: 0xd7fbff, hemiGround: 0x316c74, sun: 0xffedcf });
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, 0.1, 80);
  camera.position.set(0, 12, 6.8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  let board = readBoard(BOARDS[0]), turns = 0, moves = 0, level = 0, score = 0, selected = 0;
  let active = false, disposed = false, winTime = -1;
  let table = new THREE.Group(), beams = new THREE.Group();
  const selectors: HTMLButtonElement[] = [];
  const mirrorFaces: THREE.Object3D[] = [];
  const gems: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>[] = [];
  const rings: THREE.Mesh[] = [];
  let route = trace(board, 0);
  let selection: THREE.Mesh, receiver: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
  const casting = new THREE.Vector3();
  const world = ({ x, z }: Point, y = 0): THREE.Vector3 => new THREE.Vector3(x - (board.width - 1) / 2, y, z - (board.height - 1) / 2);
  const indicator = hud(root, { top: "12px", right: "max(14px,env(safe-area-inset-right))" });
  const guide = el("div", "prism-guide", "", root);
  const controlLayer = el("div", "prism-targets", "", root);
  const copper = 0xc58858, teal = 0x14636d;
  function mesh(group: THREE.Object3D, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh {
    const m = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ color }) : mat(color, { metalness: 0.32 }));
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }

  // The metal bed and its engraved alignment grid extend beyond each removable puzzle plate.
  const grid = new THREE.GridHelper(60, 90, 0x24535c, 0x24535c);
  grid.position.y = -0.62;
  scene.add(grid);
  for (const x of [-6, 6]) {
    for (let z = -5; z <= 5; z += 2.5) {
      const housing = mesh(scene, new THREE.CylinderGeometry(0.66, 0.76, 0.3, 8), 0x18404c, x, -0.41, z);
      housing.rotation.y = Math.PI / 8;
      mesh(scene, new THREE.CylinderGeometry(0.39, 0.41, 0.13, 8), 0x3a6973, x, -0.21, z);
      mesh(scene, new THREE.BoxGeometry(0.47, 0.05, 0.07), copper, x, -0.12, z);
    }
    mesh(scene, new THREE.BoxGeometry(0.11, 0.12, 30), copper, x - Math.sign(x) * 0.92, -0.49, 0);
  }

  function fit(): void {
    const { w, h } = shell.size();
    const span = Math.max((board.width + 2.1) * h / w, (board.height * 0.87 + 0.85) / Math.max(0.52, 1 - 104 / h), 4.7);
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.right = span * w / h / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    selectors.forEach((button, i) => {
      casting.copy(world(board.mirrors[i], 0.34)).project(camera);
      button.style.left = ((casting.x + 1) / 2 * w) + "px";
      button.style.top = ((1 - casting.y) / 2 * h) + "px";
      const cell = h / span * 0.90;
      button.style.width = button.style.height = Math.max(44, cell) + "px";
    });
  }
  shell.onResize(fit);

  function drawBeam(): void {
    table.remove(beams);
    disposeScene(beams);
    beams = new THREE.Group();
    table.add(beams);
    route = trace(board, turns);
    for (let i = 1; i < route.path.length; i++) {
      const a = world(route.path[i - 1], 0.42), b = world(route.path[i], 0.42);
      const delta = b.clone().sub(a);
      const center = a.clone().lerp(b, 0.5);
      for (const [radius, color, opacity] of [[0.08, 0xffac47, 0.32], [0.028, 0xffffb2, 1]]) {
        const ray = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 8), new THREE.MeshBasicMaterial({ color, opacity, transparent: opacity < 1, depthWrite: opacity === 1, toneMapped: false }));
        ray.position.copy(center);
        ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
        beams.add(ray);
      }
    }
    gems.forEach((gem, i) => {
      const p = board.crystals[i];
      const lit = route.lit.has(p.z * board.width + p.x);
      gem.material.color.setHex(lit ? 0xffec86 : 0xcf8664);
      gem.material.emissive.setHex(lit ? 0xff9e27 : 0x5b2b16);
      rings[i].visible = lit;
    });
    receiver.material.emissive.setHex(route.won ? 0x42ffcb : 0x066c67);
    indicator.set("room", `Plate ${level + 1}/${BOARDS.length} · ${board.name}`);
    const left = turnBudget(board.par, level) - moves;
    indicator.set("moves", `Par ${board.par} · ${left} turn${left === 1 ? "" : "s"} of power left`, left <= 1 ? "#ff8f6b" : "rgba(255,255,255,.22)");
    guide.textContent = `${route.lit.size}/${board.crystals.length} crystals lit  ·  ${board.mirrors.some(m => m.geared) ? "Orange geared mirrors turn together" : shell.desktop ? "Tap a mirror or use ← → and Space" : "Tap a mirror to turn the light"}`;
  }

  function chooseMirror(i: number): void {
    selected = i;
    selection.position.copy(world(board.mirrors[i], 0.09));
  }
  function rotate(i: number): void {
    if (!active) return;
    gameAudio.unlock();
    chooseMirror(i);
    turns ^= tapMask(board, i);
    moves++;
    gameAudio.jump();
    drawBeam();
    if (!route.won && moves >= turnBudget(board.par, level)) {
      // Out of power: the plate snaps back to its starting position.
      turns = moves = 0;
      gameAudio.hit();
      drawBeam();
      guide.textContent = "Power ran out. The mirrors reset. Plan the route first.";
      return;
    }
    if (route.won) {
      active = false;
      winTime = 0.85;
      score += pointsFor(moves, board.par);
      saveBest("prism", score);
      guide.textContent = "Receiver powered";
      gameAudio.coin();
    }
  }
  function assemble(): void {
    scene.remove(table);
    disposeScene(table);
    table = new THREE.Group();
    beams = new THREE.Group();
    scene.add(table);
    mirrorFaces.length = gems.length = rings.length = selectors.length = 0;
    controlLayer.replaceChildren();
    const { width: w, height: h } = board;
    mesh(table, new THREE.BoxGeometry(w + 0.38, 0.44, h + 0.38), 0x263c4a, 0, -0.28, 0);
    for (const sign of [-1, 1]) {
      mesh(table, new THREE.BoxGeometry(w + 0.16, 0.12, 0.1), copper, 0, -0.015, sign * (h / 2 + 0.07));
      mesh(table, new THREE.BoxGeometry(0.10, 0.12, h + 0.14), copper, sign * (w / 2 + 0.07), -0.015, 0);
    }
    const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.965, 0.12, 0.965), mat(0xffffff), w * h);
    const marks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.084, 0.012, 0.026), mat(0x68888a), w * h * 2);
    const matrix = new THREE.Matrix4();
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
      const p = world({ x, z }, -0.048);
      tiles.setMatrixAt(z * w + x, matrix.makeTranslation(p.x, p.y, p.z));
      tiles.setColorAt(z * w + x, new THREE.Color((x + z) % 2 ? 0x23505b : 0x1e4753));
      const slot = (z * w + x) * 2;
      marks.setMatrixAt(slot, matrix.makeTranslation(p.x - 0.37, 0.018, p.z - 0.4));
      marks.setMatrixAt(slot + 1, matrix.makeTranslation(p.x + 0.37, 0.018, p.z + 0.4));
      if (board.rows[z][x] === "#") {
        mesh(table, new THREE.BoxGeometry(0.76, 0.49, 0.76), 0x25333c, p.x, 0.24, p.z);
        for (const offset of [-0.2, 0, 0.2]) mesh(table, new THREE.BoxGeometry(0.5, 0.04, 0.045), copper, p.x, 0.49, p.z + offset);
      }
    }
    table.add(tiles, marks);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (w / 2 + 0.059), z = sz * (h / 2 + 0.059);
      mesh(table, new THREE.CylinderGeometry(0.095, 0.10, 0.055, 6), 0xffc48e, x, 0.071, z);
      mesh(table, new THREE.BoxGeometry(0.088, 0.01, 0.019), 0x513e36, x, 0.10, z);
    }
    board.mirrors.forEach((m, i) => {
      const p = world(m);
      // Geared mirrors sit on a bright toothed base so it is clear they turn together.
      mesh(table, new THREE.CylinderGeometry(0.42, 0.44, 0.11, m.geared ? 8 : 16), m.geared ? 0xff9d5c : 0x997047, p.x, 0.08, p.z, m.geared);
      mesh(table, new THREE.CylinderGeometry(0.355, 0.37, 0.06, 16), teal, p.x, 0.158, p.z);
      const face = new THREE.Group();
      face.position.copy(p);
      face.rotation.y = m.slash ? Math.PI / 4 : -Math.PI / 4;
      mesh(face, new THREE.BoxGeometry(0.98, 0.48, 0.12), copper, 0, 0.41, 0);
      mesh(face, new THREE.BoxGeometry(0.85, 0.35, 0.143), 0x81e8f1, 0, 0.42, 0, true);
      mesh(face, new THREE.BoxGeometry(0.91, 0.054, 0.14), 0xd3ffff, 0, 0.655, 0, true);
      table.add(face);
      mirrorFaces.push(face);
      const hit = el("button", "prism-mirror", "", controlLayer);
      hit.setAttribute("aria-label", `Rotate mirror ${i + 1}`);
      hit.addEventListener("click", () => rotate(i));
      selectors.push(hit);
    });
    board.crystals.forEach(c => {
      const p = world(c);
      mesh(table, new THREE.CylinderGeometry(0.21, 0.26, 0.11, 6), copper, p.x, 0.085, p.z);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.27), mat(0xe8aa57));
      gem.scale.y = 1.48;
      gem.position.set(p.x, 0.4, p.z);
      table.add(gem);
      gems.push(gem);
      const ring = mesh(table, new THREE.TorusGeometry(0.31, 0.02, 5, 18), 0xffe79c, p.x, 0.06, p.z, true);
      ring.rotation.x = Math.PI / 2;
      rings.push(ring);
    });
    const source = world(board.source), goal = world(board.goal);
    mesh(table, new THREE.BoxGeometry(0.62, 0.46, 0.66), 0x9c6649, source.x - 0.1, 0.26, source.z);
    for (const x of [-0.27, -0.11, 0.05]) mesh(table, new THREE.BoxGeometry(0.08, 0.09, 0.58), 0xffbf6c, source.x + x, 0.52, source.z, true);
    const nozzle = mesh(table, new THREE.CylinderGeometry(0.23, 0.25, 0.24, 12), 0xffcc66, source.x + 0.24, 0.41, source.z, true);
    nozzle.rotation.z = Math.PI / 2;
    mesh(table, new THREE.CylinderGeometry(0.42, 0.47, 0.18, 6), 0x407a78, goal.x, 0.11, goal.z);
    receiver = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), mat(0x52ffd2));
    receiver.position.set(goal.x, 0.5, goal.z);
    receiver.scale.y = 1.32;
    table.add(receiver);
    selection = mesh(table, new THREE.TorusGeometry(0.445, 0.027, 5, 24), 0xd8f9f3, 0, 0, 0, true);
    selection.rotation.x = Math.PI / 2;
    chooseMirror(0);
    fit();
    drawBeam();
  }

  function begin(i: number): void {
    level = i;
    board = readBoard(BOARDS[i]);
    turns = moves = 0;
    assemble();
    active = true;
  }
  async function result(): Promise<void> {
    const last = level === BOARDS.length - 1;
    const next = await showPicker(root, {
      title: last ? "Foundry online!" : "Receiver powered!",
      subtitle: `${board.name} · ${moves} turn${moves === 1 ? "" : "s"} · ${pointsFor(moves, board.par)} points\n${last ? "Final score" : "Total"} ${score} · Best ${Math.max(score, getBest("prism"))}`,
      options: [{ label: last ? "Play again" : "Next plate", color: "#137d76", value: true }, { label: "Menu", color: "#415568", value: false }],
    });
    if (disposed) return;
    if (!next) return onExit();
    if (last) score = 0;
    begin(last ? 0 : level + 1);
  }
  const onKey = (e: KeyboardEvent): void => {
    if (!active || e.repeat) return;
    if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
      e.preventDefault();
      chooseMirror((selected + board.mirrors.length + (e.code === "ArrowRight" ? 1 : -1)) % board.mirrors.length);
    } else if (e.code === "Space" || e.code === "Enter") {
      if (e.target instanceof HTMLButtonElement && !e.target.classList.contains("prism-mirror")) return;
      e.preventDefault();
      rotate(selected);
    }
  };
  window.addEventListener("keydown", onKey);
  controlLayer.addEventListener("focusin", e => {
    const i = selectors.indexOf(e.target as HTMLButtonElement);
    if (i >= 0) chooseMirror(i);
  });
  shell.onFrame((dt, time) => {
    mirrorFaces.forEach((obj, i) => {
      const slash = board.mirrors[i].slash !== Boolean(turns & (1 << i));
      obj.rotation.y = THREE.MathUtils.damp(obj.rotation.y, slash ? Math.PI / 4 : -Math.PI / 4, 16, dt);
    });
    gems.forEach((g, i) => { g.rotation.y = time * 0.65 + i; });
    receiver.rotation.y = time * (route.won ? 2.5 : 0.7);
    selection.visible = active;
    if (winTime > 0 && (winTime -= dt) <= 0) void result();
    renderer.render(scene, camera);
  });
  assemble();
  addExitButton(root, onExit);
  void showPicker(root, {
    title: "Prism Foundry",
    subtitle: "Turn the mirrors to light every amber crystal, then send the beam into the mint receiver. Each plate has limited power: run out of turns and the mirrors reset. Orange geared mirrors all turn together.",
    options: [{ label: "Power up", sub: `${BOARDS.length} puzzle plates`, value: true, color: "#137d76" }],
  }).then(() => {
    if (disposed) return;
    gameAudio.unlock();
    // ?level=N opens a later plate directly (used when testing).
    const jump = Number(new URLSearchParams(window.location.search).get("level"));
    if (jump > 1 && jump <= BOARDS.length) begin(jump - 1);
    active = true;
  });
  return () => {
    disposed = true;
    window.removeEventListener("keydown", onKey);
    disposeScene(scene);
    shell.dispose();
  };
}
