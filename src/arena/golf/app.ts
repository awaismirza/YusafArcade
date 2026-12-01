import * as THREE from "three";
import { gameAudio } from "../../audio/sfx";
import { Keys } from "../kit/controls";
import { mulberry32 } from "../kit/math";
import { courseRecord } from "../kit/record";
import "./style.css";
import { startShell } from "../kit/shell";
import { addLights, Confetti, disposeScene, gradientTexture, mat, shadowed } from "../kit/three";
import { addExitButton, el, hud, PLAYER_COLORS, PLAYER_HEX, PLAYER_NAMES, showPicker, toast } from "../kit/ui";
import { Course, COURSES, Hole, holeSize, holeWalls, roundStars, surfaceAt } from "./course";
import { dotTexture, Sparks } from "./fx";
import { Ball, BALL_R, CUP_R, Fx, moverPose, PIPE_R, planShot, previewShot, shotVelocity, stepBall } from "./physics";

const THEMES: Record<string, { sky: [string, string]; lawn: number; fair: number; wall: number; leaves: number[] }> = {
  "classic-nine": { sky: ["#93c5fd", "#bbf7d0"], lawn: 0x65a30d, fair: 0x22c55e, wall: 0xb45309, leaves: [0x15803d, 0x166534, 0x4d7c0f] },
  coastal: { sky: ["#7dd3fc", "#fde9c8"], lawn: 0x167c91, fair: 0x44aa87, wall: 0xc98a4b, leaves: [0x2f8f6b, 0x1f7a6a, 0x6aa84f] },
  summit: { sky: ["#5b7fd1", "#e8f0fb"], lawn: 0xdbe7f1, fair: 0x3f9b7a, wall: 0x64748b, leaves: [0x2f5d50, 0xf1f5f9, 0x3b6b63] },
};
const PIPE_HEX = [0xa855f7, 0xf97316];
const stars = (n: number): string => "★".repeat(n) + `<i>${"★".repeat(3 - n)}</i>`;

const MAX_STROKES = 8;
type Mode = { players: number; computer: boolean };
type Golfer = { name: string; color: string; hex: number; cpu: boolean; strokes: number[] };

export function start(onExit: () => void): () => void {
  const shell = startShell("#0c3b1e");
  const { root, renderer } = shell;
  root.classList.add("golf-world");
  const keys = new Keys();
  shell.addCleanup(() => keys.dispose());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  const sun = addLights(scene, { shadowSize: 10, hemiGround: 0x4d7c0f });

  // A big lawn under every hole.
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(0x65a30d, { roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.3;
  lawn.receiveShadow = true;
  scene.add(lawn);

  // ---------------------------------------------------------------- hole <-> world mapping
  let course: Course = COURSES[0];
  let holes = course.holes;
  let hole: Hole = holes[0];
  let themed = "";
  let tall = true;
  let size = holeSize(hole);
  /** World position of a hole point. Tall holes are turned on their side so they fill a landscape screen. */
  const toWorld = (x: number, y: number, h = 0): THREE.Vector3 =>
    tall ? new THREE.Vector3(size.h / 2 - y, h, x - size.w / 2) : new THREE.Vector3(x - size.w / 2, h, y - size.h / 2);
  const fromWorld = (v: THREE.Vector3): { x: number; y: number } => (tall ? { x: v.z + size.w / 2, y: size.h / 2 - v.x } : { x: v.x + size.w / 2, y: v.z + size.h / 2 });
  /** Rotation (around world y) that matches the mapping, for meshes laid out in hole space. */
  const holeGroup = new THREE.Group();
  scene.add(holeGroup);
  const moverMeshes: { mover: Hole["movers"][number]; obj: THREE.Object3D }[] = [];
  const bumperMeshes: THREE.Object3D[] = [];
  const bumperPulse: number[] = [];
  const camBase = new THREE.Vector3();
  let flag: THREE.Mesh | null = null;

  const box = (x: number, y: number, w: number, h: number, height: number, m: THREE.Material, y0 = 0): THREE.Mesh => {
    const ww = tall ? h : w;
    const dd = tall ? w : h;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(ww, height, dd), m);
    mesh.position.copy(toWorld(x + w / 2, y + h / 2, y0 + height / 2));
    return mesh;
  };

  const buildHole = (): void => {
    for (const c of [...holeGroup.children]) {
      holeGroup.remove(c);
      disposeScene(c);
    }
    moverMeshes.length = bumperMeshes.length = bumperPulse.length = 0;
    size = holeSize(hole);
    tall = size.h > size.w;
    const coast = course.id === "coastal";
    const theme = THEMES[course.id];
    if (themed !== course.id) {
      themed = course.id;
      (scene.background as THREE.Texture | null)?.dispose();
      scene.background = gradientTexture(...theme.sky);
      lawn.material.color.setHex(theme.lawn);
    }
    if (coast) {
      const beacon = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36 - i * 0.04, 0.40 - i * 0.04, 0.5, 12), mat(i % 2 ? 0xcd5145 : 0xffedc7));
        band.position.y = i * 0.5;
        beacon.add(band);
      }
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.38, 10), mat(0xffdd86, { emissive: 0xffad33 }));
      lantern.position.y = 1.96;
      beacon.add(lantern);
      beacon.position.copy(toWorld(-1.4, 2));
      holeGroup.add(beacon);
    }
    const fairM = mat(theme.fair, { roughness: 0.85 });
    for (const r of hole.fairway) holeGroup.add(shadowed(box(r.x, r.y, r.w, r.h, 0.12, fairM, -0.12), false, true));
    const slopeM = mat(0x16a34a, { roughness: 0.85 });
    for (const s of hole.slopes) {
      holeGroup.add(shadowed(box(s.x, s.y, s.w, s.h, 0.02, slopeM, 0), false, true));
      // arrows show which way the hill pushes the ball
      const ang = Math.atan2(s.ay, s.ax);
      for (let i = 0; i < 3; i++) {
        const a = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 3), mat(0xbbf7d0, { roughness: 0.6 }));
        const px = s.x + s.w * (0.25 + 0.25 * i);
        const py = s.y + s.h / 2;
        a.position.copy(toWorld(px, py, 0.05));
        const d = toWorld(px + Math.cos(ang), py + Math.sin(ang), 0.05).sub(a.position).normalize();
        a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        holeGroup.add(a);
      }
    }
    const sandM = mat(0xf5deb3, { roughness: 1 });
    for (const s of hole.sand) holeGroup.add(shadowed(box(s.x, s.y, s.w, s.h, 0.02, sandM, 0), false, true));
    const iceM = mat(0xd5f1ff, { roughness: 0.08, metalness: 0.25, emissive: 0x7dd3fc, emissiveIntensity: 0.18 });
    for (const s of hole.ice) holeGroup.add(shadowed(box(s.x, s.y, s.w, s.h, 0.02, iceM, 0), false, true));
    const waterM = mat(0x38bdf8, { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x0369a1, emissiveIntensity: 0.3 });
    for (const s of hole.water) holeGroup.add(box(s.x, s.y, s.w, s.h, 0.03, waterM, 0.002));
    const wallM = mat(theme.wall, { roughness: 0.6 });
    for (const w of holeWalls(hole)) holeGroup.add(shadowed(box(w.x, w.y, w.w, w.h, 0.32, wallM, -0.1)));
    for (const b of hole.bumpers) {
      const g = new THREE.Group();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r, 0.35, 28), mat(0xef4444, { roughness: 0.35 }));
      cyl.position.y = 0.17;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r * 0.8, 0.05, 8, 28), mat(0xffffff));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.36;
      g.add(cyl, ring);
      g.position.copy(toWorld(b.x, b.y));
      holeGroup.add(shadowed(g));
      bumperMeshes.push(g);
      bumperPulse.push(0);
    }
    // Pipes: a dark mouth with a coloured rim, and a matching rim with an arrow where the ball comes out.
    for (const [i, p] of hole.pipes.entries()) {
      const rimM = mat(PIPE_HEX[i % PIPE_HEX.length], { roughness: 0.3, emissive: PIPE_HEX[i % PIPE_HEX.length], emissiveIntensity: 0.35 });
      for (const [end, at] of [p.a, p.b].entries()) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(PIPE_R, end ? 0.04 : 0.08, 8, 24), rimM);
        rim.rotation.x = Math.PI / 2;
        rim.position.copy(toWorld(at.x, at.y, 0.05));
        holeGroup.add(rim);
        if (end) continue;
        const mouth = new THREE.Mesh(new THREE.CircleGeometry(PIPE_R, 24), new THREE.MeshBasicMaterial({ color: 0x140a24 }));
        mouth.rotation.x = -Math.PI / 2;
        mouth.position.copy(toWorld(at.x, at.y, 0.025));
        holeGroup.add(mouth);
      }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 3), rimM);
      tip.position.copy(toWorld(p.b.x + Math.cos(p.out) * 0.5, p.b.y + Math.sin(p.out) * 0.5, 0.05));
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toWorld(p.b.x + Math.cos(p.out), p.b.y + Math.sin(p.out)).sub(toWorld(p.b.x, p.b.y)).normalize());
      holeGroup.add(tip);
    }
    for (const m of hole.movers) {
      const g = new THREE.Group();
      if (m.kind === "spin") {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.6, 16), mat(0xf8fafc));
        hub.position.y = 0.3;
        g.add(hub);
        const bladeM = mat(0x7c3aed, { roughness: 0.4 });
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(m.len * 2, 0.3, m.width), bladeM);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(m.width, 0.3, m.len * 2), bladeM);
        b1.position.y = b2.position.y = 0.15;
        g.add(b1, b2);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.5, 4), mat(0xdc2626));
        roof.position.y = 0.85;
        g.add(roof);
      } else {
        const ww = tall ? m.h : m.w;
        const dd = tall ? m.w : m.h;
        const blk = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.4, dd), mat(0x2563eb, { roughness: 0.4 }));
        blk.position.y = 0.2;
        g.add(blk);
      }
      holeGroup.add(shadowed(g));
      moverMeshes.push({ mover: m, obj: g });
    }
    // cup, flag and tee
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R * 1.15, 28), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
    cup.rotation.x = -Math.PI / 2;
    cup.position.copy(toWorld(hole.cup.x, hole.cup.y, 0.003));
    holeGroup.add(cup);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), mat(0xf8fafc));
    pole.position.copy(toWorld(hole.cup.x, hole.cup.y, 0.8));
    holeGroup.add(shadowed(pole));
    flag = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.34, 6, 1), new THREE.MeshStandardMaterial({ color: 0xfacc15, side: THREE.DoubleSide, roughness: 0.6 }));
    flag.position.copy(toWorld(hole.cup.x, hole.cup.y, 1.43)).add(new THREE.Vector3(0.28, 0, 0));
    holeGroup.add(shadowed(flag));
    const tee = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    tee.rotation.x = -Math.PI / 2;
    tee.position.copy(toWorld(hole.tee.x, hole.tee.y, 0.004));
    holeGroup.add(tee);
    // Low-poly trees around the hole: two instanced meshes, so 26 trees cost two draw calls.
    const N = 26;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6), mat(0x92400e), N);
    const tops = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.2, 7), mat(0xffffff), N);
    const half = new THREE.Vector2((tall ? size.h : size.w) / 2, (tall ? size.w : size.h) / 2);
    const o = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = 2.4 + ((i * 37) % 7) * 0.4;
      const k = 0.7 + (i % 3) * 0.14;
      o.scale.setScalar(0.7);
      o.position.set(Math.cos(a) * (half.x + r), -0.3 + 0.25 * 0.7, Math.sin(a) * (half.y + r));
      o.updateMatrix();
      trunks.setMatrixAt(i, o.matrix);
      o.scale.set(k, 0.7 + (i % 4) * 0.1, k);
      o.position.y = -0.3 + 0.95 * 0.7;
      o.updateMatrix();
      tops.setMatrixAt(i, o.matrix);
      tops.setColorAt(i, tint.setHex(theme.leaves[i % 3]));
    }
    holeGroup.add(shadowed(trunks), shadowed(tops));
    sun.shadow.camera.left = sun.shadow.camera.bottom = -Math.max(size.w, size.h);
    sun.shadow.camera.right = sun.shadow.camera.top = Math.max(size.w, size.h);
    sun.shadow.camera.updateProjectionMatrix();
    fitCamera();
  };

  const fitCamera = (): void => {
    const { w, h } = shell.size();
    camera.aspect = w / h;
    const sx = (tall ? size.h : size.w) + 2;
    // a short (phone) screen needs more room under the hole for the power meter
    const sz = (tall ? size.w : size.h) + (h < 480 ? 5.6 : 3.8);
    const vFov = (camera.fov * Math.PI) / 180;
    const d = Math.max(sz / 2 / Math.tan(vFov / 2), sx / 2 / (Math.tan(vFov / 2) * camera.aspect)) * 1.05;
    const elev = (60 * Math.PI) / 180;
    // Aim a little in front of the middle so the hole sits clear of the power meter and hints at the bottom.
    camera.position.set(0, Math.sin(elev) * d, Math.cos(elev) * d + 0.4);
    camBase.copy(camera.position);
    camera.lookAt(0, 0, 0.4);
    camera.updateProjectionMatrix();
  };
  shell.onResize(fitCamera);

  // ---------------------------------------------------------------- ball and aim arrow
  // The holder carries position and squash; the ball inside it carries the rolling spin.
  const ballHolder = new THREE.Group();
  const ballMesh = shadowed(new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), mat(0xffffff, { roughness: 0.25 })));
  const stripeM = mat(0xef4444, { roughness: 0.4 });
  ballMesh.add(new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 0.99, 0.022, 6, 24), stripeM));
  ballHolder.add(ballMesh);
  scene.add(ballHolder);
  const ring = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2.1, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  const arrow = new THREE.Group();
  const shaftM = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.09), shaftM);
  shaft.position.x = 0.5;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 12), shaftM);
  head.rotation.z = -Math.PI / 2;
  arrow.add(shaft, head);
  scene.add(arrow);
  // The aim guide: dots along the real path up to the first bounce and a little past it (one draw call).
  const GUIDE = 28;
  const guidePos = new Float32Array(GUIDE * 3);
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute("position", new THREE.BufferAttribute(guidePos, 3));
  const dot = dotTexture();
  const guide = new THREE.Points(guideGeo, new THREE.PointsMaterial({ size: 0.36, map: dot, transparent: true, depthWrite: false, depthTest: false, color: 0xffffff }));
  guide.frustumCulled = false;
  scene.add(guide);
  const bounceMark = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.17, 20), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.95, depthWrite: false }));
  bounceMark.rotation.x = -Math.PI / 2;
  scene.add(bounceMark);
  const sparks = new Sparks();
  scene.add(sparks.points);
  shell.addCleanup(() => dot.dispose());

  // ---------------------------------------------------------------- game state
  let mode: Mode = { players: 1, computer: false };
  let golfers: Golfer[] = [];
  let holeIndex = 0;
  let firstHole = 0;
  let turn = 0;
  let stroke = 0;
  let phase: "pick" | "aim" | "rolling" | "between" | "over" = "pick";
  const ball: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
  let lastSpot = { x: 0, y: 0 };
  let aimAngle = 0;
  let aimPower = 0.4;
  let holeTime = 0;
  let cpuWait = 0;
  let confetti: Confetti | null = null;
  const fx: Fx[] = [];
  let squash = 0;
  let shake = 0;
  let sink = 0;
  let rollTime = 0;
  let lastTap = 0;
  let lie = "grass";
  const rng = mulberry32((Date.now() & 0xffff) + 11);
  const info = hud(root, { left: "50%", top: "max(10px, env(safe-area-inset-top))" }, true);
  const foot = el("div", "golf-foot", "", root);
  const power = el("div", "ar-chip golf-power", `<span>Power</span><div class="golf-meter"><i></i></div><b></b>`, foot);
  const powerFill = power.querySelector("i") as HTMLElement;
  const powerText = power.querySelector("b") as HTMLElement;
  const tip = el("div", "ar-chip golf-tip", "", foot);
  const showHud = (on: boolean): void => {
    info.el.style.display = foot.style.display = on ? "" : "none";
  };
  showHud(false);

  const golfer = (): Golfer => golfers[turn];
  const total = (g: Golfer): number => g.strokes.reduce((a, b) => a + b, 0);
  const renderInfo = (): void => {
    info.set("hole", `⛳ ${holeIndex + 1}/${holes.length} · ${hole.name}`);
    info.set("par", `Par ${hole.par}`);
    const g = golfer();
    if (g) info.set("who", `<span style="color:${g.color}">●</span> ${golfers.length > 1 ? `${g.name}'s turn · ` : ""}Stroke ${Math.min(stroke + 1, MAX_STROKES)}`, g.color);
    const on = surfaceAt(hole, ball.x, ball.y);
    const lieHint = on === "sand" ? "In the sand: hit harder. " : on === "ice" ? "On ice: it will slide a long way. " : "";
    tip.innerHTML = g?.cpu
      ? "The computer is lining up its shot…"
      : lieHint +
        (shell.desktop
          ? "Drag back and let go to putt · or <kbd>←</kbd> <kbd>→</kbd> aim, <kbd>↑</kbd> <kbd>↓</kbd> power, <kbd>Space</kbd> putt"
          : "Drag back like a slingshot, let go to putt");
  };

  const placeBall = (x: number, y: number): void => {
    ball.x = x;
    ball.y = y;
    ball.vx = ball.vy = 0;
    lastSpot = { x, y };
    sink = 0;
    ballMesh.rotation.set(0, 0, 0);
    aimAngle = Math.atan2(hole.cup.y - y, hole.cup.x - x);
    aimPower = 0.4;
  };

  const startTurn = (): void => {
    stroke = 0;
    placeBall(hole.tee.x, hole.tee.y);
    phase = "aim";
    cpuWait = 1.1;
    renderInfo();
    toast(root, `${golfer().name}'s turn`, 700, golfer().color);
  };

  const startHole = (i: number): void => {
    holeIndex = i;
    hole = holes[i];
    holeTime = 0;
    buildHole();
    turn = 0;
    startTurn();
  };

  const shoot = (angle: number, power: number): void => {
    if (phase !== "aim" || power < 0.05) return;
    const v = shotVelocity(angle, power);
    lastSpot = { x: ball.x, y: ball.y };
    ball.vx = v.vx;
    ball.vy = v.vy;
    stroke += 1;
    phase = "rolling";
    rollTime = 0;
    squash = 0.5 + power * 0.5;
    lie = surfaceAt(hole, ball.x, ball.y);
    sparks.emit(toWorld(ball.x, ball.y, 0.05), 4 + Math.round(power * 8), lie === "sand" ? 0xf5deb3 : 0xbbf7d0, 1 + power * 1.5, 0.4);
    gameAudio.jump();
    renderInfo();
  };

  const cardTable = (): string => {
    const cell = (n: number | undefined, par: number): string => (n === undefined ? "" : `<span class="golf-s ${n < par ? "under" : n > par ? "over" : ""}">${n}</span>`);
    const now = (i: number): string => (i === holeIndex ? ` class="now"` : "");
    const rows = golfers
      .map((g) => `<tr><td style="color:${g.color}">● ${g.name}</td>${holes.map((h, i) => `<td${now(i)}>${cell(g.strokes[i], h.par)}</td>`).join("")}<td class="total">${total(g)}</td></tr>`)
      .join("");
    return `<div style="overflow-x:auto" data-scroll="1"><table>
      <tr class="dim"><td>Hole</td>${holes.map((_, i) => `<td${now(i)}>${i + 1}</td>`).join("")}<td class="total">Total</td></tr>
      <tr class="dim"><td>Par</td>${holes.map((h, i) => `<td${now(i)}>${h.par}</td>`).join("")}<td class="total">${holes.reduce((a, h) => a + h.par, 0)}</td></tr>${rows}</table></div>`;
  };
  const button = (parent: HTMLElement, label: string, color: string, onClick: () => void): void => {
    const b = el("button", "ar-btn", label, parent);
    b.style.background = color;
    b.addEventListener("click", onClick);
  };

  const scorecard = (onNext: () => void): void => {
    const scrim = el("div", "ar-scrim", "", root);
    const next = holes[holeIndex + 1];
    const card = el("div", "ar-card golf-card", `<h2>Hole ${holeIndex + 1} done</h2>${cardTable()}<p>Next: ${next.name} · par ${next.par}</p>`, scrim);
    button(card, "Next hole ▶", "#16a34a", () => {
      scrim.remove();
      onNext();
    });
  };

  const finishTurn = (): void => {
    golfer().strokes[holeIndex] = stroke;
    if (turn < golfers.length - 1) {
      turn += 1;
      window.setTimeout(startTurn, 900);
      return;
    }
    phase = "between";
    window.setTimeout(() => (holeIndex === holes.length - 1 ? gameOver() : scorecard(() => startHole(holeIndex + 1))), 900);
  };

  const gameOver = (): void => {
    phase = "over";
    showHud(false);
    gameAudio.stopMusic();
    const ranked = [...golfers].sort((a, b) => total(a) - total(b));
    const best = ranked[0];
    const solo = golfers.length === 1;
    // A round started part-way through (the ?golfHole testing aid) is scored on the holes played and never saved.
    const played = holes.slice(firstHole);
    const full = firstHole === 0;
    const before = solo && full ? courseRecord(course.id) : null;
    const record = solo && full ? courseRecord(course.id, total(best)) : null;
    const earned = roundStars(total(solo ? best : (ranked.find((g) => !g.cpu) ?? best)), played);
    confetti?.dispose();
    confetti = new Confetti(scene, new THREE.Vector3(0, 0, 0), 9);
    const parTotal = played.reduce((a, h) => a + h.par, 0);
    const rel = (n: number): string => (n === parTotal ? "level par" : n < parTotal ? `${parTotal - n} under par` : `${n - parTotal} over par`);
    const scrim = el("div", "ar-scrim", "", root);
    const card = el(
      "div",
      "ar-card golf-card",
      `<div class="golf-stars">${stars(earned)}</div>
       <h2>${solo ? `${course.name}: ${total(best)} strokes` : best.cpu ? "The computer wins this time" : `${best.name} wins! 🎉`}</h2>
       <p>${solo ? `${rel(total(best))}${record !== null && (before === null || record < before) ? " · New best round! 🏆" : record ? ` · Best round ${record}` : ""}` : ranked.map((g, i) => `${i + 1}. ${g.name} ${total(g)}`).join("  ·  ") + ` · par ${parTotal}`}</p>
       ${cardTable()}`,
      scrim
    );
    card.dataset.scroll = "1";
    const grid = el("div", "ar-grid", "", card);
    const again = (c: Course): void => {
      scrim.remove();
      course = c;
      holes = c.holes;
      gameAudio.startMusic();
      beginMatch();
    };
    const harder = COURSES[COURSES.indexOf(course) + 1];
    button(grid, "↻ Play again", "#16a34a", () => again(course));
    if (harder) button(grid, `${harder.name} ▶<small>${harder.level} · ${harder.holes.length} holes</small>`, harder.color, () => again(harder));
    button(grid, "Menu", "#6d5dfc", onExit);
  };

  const beginMatch = (): void => {
    confetti?.dispose();
    confetti = null;
    golfers = [];
    for (let p = 0; p < mode.players; p++) golfers.push({ name: mode.players === 1 && !mode.computer ? "You" : PLAYER_NAMES[p], color: PLAYER_COLORS[p], hex: PLAYER_HEX[p], cpu: false, strokes: [] });
    if (mode.computer) golfers.push({ name: "Computer", color: PLAYER_COLORS[1], hex: PLAYER_HEX[1], cpu: true, strokes: [] });
    showHud(true);
    // Testing aid: ?golfHole=4 starts on hole 4.
    const jump = Number(new URLSearchParams(window.location.search).get("golfHole"));
    firstHole = jump >= 1 && jump <= holes.length ? jump - 1 : 0;
    startHole(firstHole);
  };

  const choose = async (): Promise<void> => {
    phase = "pick";
    mode = await showPicker<Mode>(root, {
      title: "Mini Golf World ⛳",
      subtitle: "Drag back to aim, let go to putt. Fewest strokes wins.",
      options: [
        { label: "🏌️ Practice", sub: "1 player", color: "#16a34a", value: { players: 1, computer: false } },
        { label: "🤖 vs Computer", sub: "1 player", color: "#7c3aed", value: { players: 1, computer: true } },
        { label: "👫 2 players", sub: "same iPad", color: "#0369a1", value: { players: 2, computer: false } },
        { label: "👨‍👩‍👦 3 players", sub: "same iPad", color: "#ea580c", value: { players: 3, computer: false } },
        { label: "👨‍👩‍👧‍👦 4 players", sub: "same iPad", color: "#db2777", value: { players: 4, computer: false } },
      ],
    });
    course = await showPicker<Course>(root, {
      title: "Pick a course",
      subtitle: "Three stars for a round at par or better.",
      options: COURSES.map((c) => {
        const best = courseRecord(c.id);
        return {
          label: `${c.name} ${"★".repeat(c.stars)}`,
          sub: `${c.level} · ${c.holes.length} holes · ${c.blurb}<br>${best ? `Best ${best} · ${"★".repeat(roundStars(best, c.holes))}` : `Par ${c.holes.reduce((a, h) => a + h.par, 0)}`}`,
          color: c.color,
          value: c,
        };
      }),
    });
    holes = course.holes;
    gameAudio.unlock();
    gameAudio.startMusic();
    beginMatch();
  };

  // ---------------------------------------------------------------- drag to aim
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ground = (cx: number, cy: number): THREE.Vector3 | null => {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
    const v = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, v) ? v : null;
  };
  let drag: { id: number; sx: number; sy: number; start: THREE.Vector3 } | null = null;
  const canvas = renderer.domElement;
  const human = (): boolean => phase === "aim" && !!golfer() && !golfer().cpu;
  const onDown = (e: PointerEvent): void => {
    gameAudio.unlock();
    if (!human() || drag) return;
    const g = ground(e.clientX, e.clientY);
    if (!g) return;
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, start: g };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const g = ground(e.clientX, e.clientY);
    if (!g) return;
    const a = fromWorld(drag.start);
    const b = fromWorld(g);
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const { w, h } = shell.size();
    const px = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
    if (Math.hypot(dx, dy) > 0.05) aimAngle = Math.atan2(dy, dx);
    aimPower = Math.min(1, px / (0.38 * Math.min(w, h)));
  };
  const onUp = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (aimPower >= 0.06) shoot(aimAngle, aimPower);
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", () => (drag = null));
  shell.addCleanup(() => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
  });

  // ---------------------------------------------------------------- impacts: particles, squash, shake and sound
  const spinAxis = new THREE.Vector3();
  const onFx = (f: Fx, state: string): void => {
    const at = toWorld(f.x, f.y, BALL_R);
    const hard = Math.min(1, f.speed / 6);
    if (f.kind === "pipe") {
      const p = hole.pipes[f.i ?? 0];
      const hex = PIPE_HEX[(f.i ?? 0) % PIPE_HEX.length];
      sparks.emit(at, 14, hex, 2.2);
      sparks.emit(toWorld(p.b.x, p.b.y, BALL_R), 14, hex, 2.2);
      squash = 0.8;
      gameAudio.slash();
      window.setTimeout(() => gameAudio.playNote(660), 90);
      return;
    }
    if (f.kind === "lip") {
      if (state !== "sunk") {
        gameAudio.playNote(294);
        sparks.emit(at, 6, 0xffffff, 1.2, 0.35);
      }
      return;
    }
    squash = Math.max(squash, 0.3 + hard * 0.7);
    shake = Math.max(shake, hard * 0.09);
    sparks.emit(at, 3 + Math.round(hard * 9), f.kind === "bumper" ? 0xfca5a5 : f.kind === "mover" ? 0xc4b5fd : 0xfde68a, 0.8 + hard * 2.4, 0.4);
    if (f.kind === "bumper") {
      bumperPulse[f.i ?? 0] = 1;
      gameAudio.playNote(440 + hard * 440);
    } else if (holeTime - lastTap > 0.08 && f.speed > 0.8) {
      lastTap = holeTime;
      if (f.kind === "mover") gameAudio.slash();
      else gameAudio.shoot();
    }
  };

  // ---------------------------------------------------------------- loop
  shell.onFrame((dt) => {
    holeTime += dt;
    for (const { mover, obj } of moverMeshes) {
      const p = moverPose(mover, holeTime);
      obj.position.copy(toWorld(p.x, p.y));
      // A turn of +a in hole space is a turn of -a around the world's up axis (for both layouts).
      obj.rotation.y = -p.angle;
    }
    if (flag) {
      const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        pos.setZ(i, Math.sin(holeTime * 5 + x * 6) * 0.05 * (x + 0.28));
      }
      pos.needsUpdate = true;
    }

    if (phase === "aim" && golfer()) {
      if (golfer().cpu) {
        cpuWait -= dt;
        if (cpuWait <= 0) {
          const p = planShot(hole, ball, holeTime, rng, 60);
          aimAngle = p.angle + (rng() - 0.5) * 0.12;
          aimPower = Math.min(1, p.power * (0.92 + rng() * 0.16));
          shoot(aimAngle, aimPower);
        }
      } else {
        if (keys.down("ArrowLeft")) aimAngle -= dt * 1.6;
        if (keys.down("ArrowRight")) aimAngle += dt * 1.6;
        if (keys.down("ArrowUp")) aimPower = Math.min(1, aimPower + dt * 0.6);
        if (keys.down("ArrowDown")) aimPower = Math.max(0.05, aimPower - dt * 0.6);
        if (keys.pressed("Space") || keys.pressed("Enter")) shoot(aimAngle, aimPower);
      }
    }

    if (phase === "rolling") {
      const steps = 2;
      rollTime += dt;
      for (let s = 0; s < steps && phase === "rolling"; s++) {
        const wet = { x: ball.x, y: ball.y };
        let st = stepBall(ball, hole, holeTime, dt / steps, fx);
        // Safety net: nothing rolls for ever.
        if (st === "moving" && rollTime > 14) st = "stopped";
        for (const f of fx.splice(0)) onFx(f, st);
        const on = surfaceAt(hole, ball.x, ball.y);
        if (on !== lie && st === "moving") {
          if (on === "sand") sparks.emit(toWorld(ball.x, ball.y, 0.05), 10, 0xf5deb3, 1.4, 0.45);
          lie = on;
        }
        if (st === "sunk") {
          sink = 0.001;
          sparks.emit(toWorld(hole.cup.x, hole.cup.y, 0.1), 24, 0xfacc15, 2.6, 0.7);
          gameAudio.coin();
          const rel = stroke - hole.par;
          const word = stroke === 1 ? "Hole in one! 🌟" : rel <= -2 ? "Eagle! 🦅" : rel === -1 ? "Birdie! 🐦" : rel === 0 ? "Par 👍" : `${stroke} strokes`;
          toast(root, word, 1000, "#facc15");
          if (stroke === 1 || rel < 0) {
            confetti?.dispose();
            confetti = new Confetti(scene, toWorld(hole.cup.x, hole.cup.y), 3, 50);
          }
          phase = "between";
          finishTurn();
        } else if (st === "water") {
          gameAudio.hit();
          sparks.emit(toWorld(wet.x, wet.y, 0.1), 30, 0x7dd3fc, 2.8, 0.7, 9);
          shake = 0.1;
          toast(root, "Splash! +1", 800, "#38bdf8");
          stroke += 1;
          placeBall(lastSpot.x, lastSpot.y);
          phase = stroke >= MAX_STROKES ? "between" : "aim";
          cpuWait = 1;
          if (phase === "between") finishTurn();
          renderInfo();
        } else if (st === "stopped") {
          if (stroke >= MAX_STROKES) {
            toast(root, "Picked up", 700);
            phase = "between";
            finishTurn();
          } else {
            placeBall(ball.x, ball.y);
            phase = "aim";
            cpuWait = 0.9;
            renderInfo();
          }
        }
      }
    }

    // draw the ball (spin, squash, trail), the aim arrow and the path guide
    const visible = phase !== "pick" && phase !== "over" && sink < 1;
    ballHolder.visible = ring.visible = visible;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (phase === "rolling" && speed > 0.02) {
      const d = toWorld(ball.x + ball.vx, ball.y + ball.vy).sub(toWorld(ball.x, ball.y)).normalize();
      ballMesh.rotateOnWorldAxis(spinAxis.set(d.z, 0, -d.x), (speed * dt) / BALL_R);
      if (speed > 2.2) sparks.emit(toWorld(ball.x, ball.y, BALL_R * 0.6), 1, lie === "ice" ? 0x7dd3fc : 0xffffff, 0, 0.3, 0);
    }
    if (sink > 0) sink = Math.min(1, sink + dt * 3);
    squash = Math.max(0, squash - dt * 5);
    ballHolder.position.copy(toWorld(ball.x, ball.y, BALL_R - sink * 0.38));
    ballHolder.scale.set(1 + squash * 0.25, 1 - squash * 0.3, 1 + squash * 0.25).multiplyScalar(1 - sink * 0.45);
    ring.position.copy(toWorld(ball.x, ball.y, 0.006));
    if (golfer()) {
      (ring.material as THREE.MeshBasicMaterial).color.setHex(golfer().hex);
      stripeM.color.setHex(golfer().hex);
    }
    for (const [i, g] of bumperMeshes.entries()) {
      bumperPulse[i] = Math.max(0, bumperPulse[i] - dt * 5);
      g.scale.setScalar(1 + bumperPulse[i] * 0.3);
    }
    shake = Math.max(0, shake - dt * 0.6);
    camera.position.copy(camBase);
    if (shake > 0) camera.position.add(spinAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shake));

    const showAim = phase === "aim" && !!golfer();
    const showGuide = showAim && !golfer().cpu;
    arrow.visible = showAim;
    guide.visible = showGuide;
    bounceMark.visible = false;
    power.style.visibility = showGuide ? "" : "hidden";
    if (showAim) {
      const len = 0.4 + aimPower * 2.4;
      const p0 = toWorld(ball.x, ball.y, 0.12);
      const p1 = toWorld(ball.x + Math.cos(aimAngle), ball.y + Math.sin(aimAngle), 0.12);
      const dir = p1.sub(p0).normalize();
      arrow.position.copy(p0);
      arrow.rotation.set(0, Math.atan2(-dir.z, dir.x), 0);
      shaft.scale.x = len;
      shaft.position.x = len / 2;
      head.position.x = len + 0.15;
      shaftM.color.setHSL(0.33 - aimPower * 0.33, 0.85, 0.5);
    }
    if (showGuide) {
      const pct = Math.round(aimPower * 100);
      powerFill.style.width = `${pct}%`;
      powerFill.style.backgroundSize = `${10000 / Math.max(pct, 1)}% 100%`;
      powerText.textContent = `${pct}%`;
      const path = previewShot(hole, ball, aimAngle, aimPower, holeTime);
      let n = 0;
      let last = { x: ball.x, y: ball.y };
      for (const p of path.pts) {
        if (n >= GUIDE || Math.hypot(p.x - last.x, p.y - last.y) < 0.24) continue;
        last = p;
        toWorld(p.x, p.y, 0.14).toArray(guidePos, n++ * 3);
      }
      guideGeo.setDrawRange(0, n);
      guideGeo.attributes.position.needsUpdate = true;
      if (path.bounce) {
        bounceMark.visible = true;
        bounceMark.position.copy(toWorld(path.bounce.x, path.bounce.y, 0.03));
        bounceMark.scale.setScalar(1 + Math.sin(holeTime * 8) * 0.12);
      }
    }
    sparks.update(dt);
    confetti?.update(dt);
    renderer.render(scene, camera);
  });

  addExitButton(root, onExit);
  buildHole();
  void choose();

  return () => {
    gameAudio.stopMusic();
    confetti?.dispose();
    disposeScene(scene);
    shell.dispose();
  };
}
