/** Kart driving, items and computer drivers. Pure: no three.js, no DOM. */
import { angleDiff, clamp, Rng } from "../kit/math";
import { along, indexAt, locate, moverSide, PIT, Track, updateLap } from "./track";

export const LAPS = 3;
export const KART_R = 0.95;
const TOP = 23;
const OFF_TOP = 9;
const BOOST_TOP = 33;
const ACCEL = 13;
const BRAKE = 22;
const TURN = 2.1;

const TAU = Math.PI * 2;
/** How fast the direction of travel swings round to where the kart points (per second). */
export const GRIP = { road: 10, ice: 1.7, slick: 0.8 };
const AIR_TIME = 0.75;
/** Seconds of hard cornering for a small and a big drift boost. */
export const DRIFT_MIN = 0.5;
export const DRIFT_BIG = 1.1;
const JUMP_SPEED = 12;

export type Item = "rocket" | "banana" | null;
export type Kart = {
  id: number;
  x: number;
  z: number;
  /** Heading: angle of travel on the ground plane, measured from +x towards +z. */
  h: number;
  /** Direction the kart is really sliding in. It trails the heading: the gap is the slip angle. */
  vd: number;
  slip: number;
  speed: number;
  lap: number;
  /** Distance along the current lap, nearest track sample, and sideways offset. */
  s: number;
  i: number;
  side: number;
  boost: number;
  spin: number;
  item: Item;
  finished: number | null;
  offRoad: number;
  /** Drift charge (seconds of hard cornering at speed). Straightening up with enough charge gives a mini boost. */
  drift: number;
  /** Seconds of no grip left after an oil patch. */
  slick: number;
  /** Seconds left in the air after a ramp, and the height above the road. */
  air: number;
  y: number;
  /** Seconds before another obstacle crash can count. */
  crash: number;
  onIce: boolean;
};
export type Banana = { x: number; z: number; owner: number; age: number };
export type ItemBox = { x: number; z: number; respawn: number };
export type Race = { track: Track; karts: Kart[]; bananas: Banana[]; boxes: ItemBox[]; time: number; started: boolean };
export type Input = { steer: number; gas: number; useItem: boolean };
export type RaceEvent = { type: "boost" | "item" | "spin" | "lap" | "finish" | "bump" | "drift" | "jump" | "land" | "slip" | "crash"; kart: number; item?: Item };

/** Grid start: two by two behind the line. */
export function createRace(track: Track, karts: number): Race {
  const ks: Kart[] = [];
  for (let k = 0; k < karts; k++) {
    // The players (lowest ids) start at the back, so no kart sits between them and their camera.
    const slot = karts - 1 - k;
    const back = 4 + Math.floor(slot / 2) * 5;
    const i = indexAt(track, track.length - back);
    const lane = (slot % 2 === 0 ? -1 : 1) * track.width * 0.22;
    const x = track.xs[i] + -track.dz[i] * lane;
    const z = track.zs[i] + track.dx[i] * lane;
    const h = Math.atan2(track.dz[i], track.dx[i]);
    ks.push({ id: k, x, z, h, vd: h, slip: 0, speed: 0, lap: 0, s: track.s[i], i, side: lane, boost: 0, spin: 0, item: null, finished: null, offRoad: 0, drift: 0, slick: 0, air: 0, y: 0, crash: 0, onIce: false });
  }
  const boxes: ItemBox[] = [];
  for (const f of track.items) {
    const i = indexAt(track, f * track.length);
    for (const lane of [-0.28, 0, 0.28]) {
      boxes.push({ x: track.xs[i] + -track.dz[i] * lane * track.width, z: track.zs[i] + track.dx[i] * lane * track.width, respawn: 0 });
    }
  }
  // Karts start just behind the line, on "lap 0"; crossing it starts lap 1.
  return { track, karts: ks, bananas: [], boxes, time: 0, started: false };
}

/** How far along the race a kart is, for positions. */
export const progress = (k: Kart, t: Track): number => (k.finished !== null ? 1e9 - k.finished : k.lap * t.length + k.s);

export function placings(r: Race): number[] {
  return [...r.karts].sort((a, b) => progress(b, r.track) - progress(a, r.track)).map((k) => k.id);
}

/** World position of a point at a lap fraction and sideways offset. */
export function trackPoint(t: Track, f: number, side: number): { x: number; z: number; i: number } {
  const i = indexAt(t, f * t.length);
  return { x: t.xs[i] + -t.dz[i] * side, z: t.zs[i] + t.dx[i] * side, i };
}

const inRanges = (t: Track, s: number, ranges: [number, number][] | undefined): boolean => !!ranges?.some(([a, b]) => s >= a * t.length && s <= b * t.length);
/** True in the slow pit behind a ramp. */
export const inPit = (t: Track, s: number): boolean => !!t.jumps?.some((f) => along(t, s, f) > PIT.from && along(t, s, f) < PIT.to);

/** Drives one kart for dt. Returns events (boost pad, item box, banana spin, new lap, finish, drift, jump...). */
export function driveKart(r: Race, id: number, inp: Input, dt: number, topScale = 1): RaceEvent[] {
  const k = r.karts[id];
  const t = r.track;
  const ev: RaceEvent[] = [];
  if (!r.started) return ev;
  const done = k.finished !== null;
  const flying = k.air > 0;
  const onRoad = Math.abs(k.side) <= t.width / 2;
  k.boost = Math.max(0, k.boost - dt);
  k.slick = Math.max(0, k.slick - dt);
  k.crash = Math.max(0, k.crash - dt);
  k.onIce = !flying && onRoad && inRanges(t, k.s, t.ice);
  const steer = clamp(inp.steer, -1, 1);
  if (k.spin > 0) {
    // One full turn on the spot, ending on the old heading, while the kart slides on.
    const step = Math.min(dt, k.spin);
    k.spin -= dt;
    k.h += step * TAU;
    k.speed *= Math.max(0, 1 - dt * 2.5);
    k.drift = 0;
  } else if (flying) {
    // In the air: no grip, no pedals; a little steering to line up the landing.
    k.h += steer * 0.5 * dt;
  } else {
    const gas = done ? 0.35 : inp.gas;
    const slow = !onRoad || inPit(t, k.s);
    const top = (k.boost > 0 ? BOOST_TOP : slow ? OFF_TOP : TOP) * topScale;
    if (gas > 0) {
      const target = top * gas;
      // Speed up towards the target; above it (off the road, or after a boost) slow down quickly.
      k.speed = k.speed < target ? Math.min(target, k.speed + ACCEL * dt) : Math.max(target, k.speed - 30 * dt);
    } else if (gas < 0) k.speed = Math.max(-6, k.speed - BRAKE * dt);
    else k.speed *= Math.max(0, 1 - dt * 0.8);
    if (k.boost > 0) k.speed = Math.max(k.speed, BOOST_TOP * topScale * 0.95);
    const grip = clamp(Math.abs(k.speed) / 7, 0, 1);
    k.h += steer * TURN * grip * dt * Math.sign(k.speed || 1);
    // Drift charge: hold a hard turn at speed, then straighten up for a mini boost.
    if (Math.abs(steer) > 0.6 && k.speed > 15 && onRoad && !done) k.drift = Math.min(2, k.drift + dt);
    else {
      if (k.drift >= DRIFT_MIN && Math.abs(steer) < 0.4 && onRoad) {
        k.boost = Math.max(k.boost, k.drift >= DRIFT_BIG ? 0.9 : 0.5);
        ev.push({ type: "drift", kart: id });
      }
      if (Math.abs(steer) < 0.4 || k.speed <= 15 || !onRoad) k.drift = 0;
    }
    if (inp.useItem && k.item && !done) {
      if (k.item === "rocket") {
        k.boost = 1.4;
        ev.push({ type: "boost", kart: id });
      } else {
        r.bananas.push({ x: k.x - Math.cos(k.h) * 2.2, z: k.z - Math.sin(k.h) * 2.2, owner: id, age: 0 });
      }
      k.item = null;
    }
  }
  // Tyres: the direction of travel swings towards the heading. Little grip = a long slide.
  const rate = flying || k.spin > 0 ? 0 : k.slick > 0 ? GRIP.slick : k.onIce ? GRIP.ice : GRIP.road;
  k.vd += angleDiff(k.vd, k.h) * Math.min(1, rate * dt);
  k.slip = angleDiff(k.vd, k.h);
  if (!flying && k.spin <= 0) k.speed *= 1 - Math.min(0.6, Math.abs(k.slip)) * 0.5 * dt;
  // move in small steps
  const n = Math.max(1, Math.ceil((Math.abs(k.speed) * dt) / 0.6));
  for (let q = 0; q < n; q++) {
    k.x += (Math.cos(k.vd) * k.speed * dt) / n;
    k.z += (Math.sin(k.vd) * k.speed * dt) / n;
    const loc = locate(t, k.x, k.z, k.i);
    // Soft barrier a little outside the road: push back in and scrub speed.
    const limit = t.width / 2 + 3;
    if (Math.abs(loc.side) > limit) {
      const over = Math.abs(loc.side) - limit;
      const sgn = Math.sign(loc.side);
      k.x -= -t.dz[loc.i] * sgn * over;
      k.z -= t.dx[loc.i] * sgn * over;
      k.speed *= 0.97;
    }
  }
  const loc = locate(t, k.x, k.z, k.i);
  const prevS = k.s;
  k.i = loc.i;
  k.s = loc.s;
  k.side = loc.side;
  k.offRoad = Math.abs(k.side) > t.width / 2 ? k.offRoad + dt : 0;
  const lap = updateLap(k.lap, prevS, k.s, t.length);
  if (lap > k.lap && !done) {
    if (lap > LAPS) {
      k.finished = r.time;
      ev.push({ type: "finish", kart: id });
    } else if (lap > 1) ev.push({ type: "lap", kart: id });
  }
  k.lap = Math.min(lap, LAPS + 1);

  // flight
  if (k.air > 0) {
    k.air -= dt;
    const p = 1 - Math.max(0, k.air) / AIR_TIME;
    k.y = 1.7 * 4 * p * (1 - p);
    if (k.air <= 0) {
      k.air = 0;
      k.y = 0;
      k.vd = k.h;
      k.boost = Math.max(k.boost, 0.35);
      ev.push({ type: "land", kart: id });
    }
    return ev;
  }
  // ramps
  for (const f of t.jumps ?? []) {
    if (Math.abs(along(t, k.s, f)) < 1.3 && k.speed > JUMP_SPEED && Math.abs(k.side) < t.width / 2) {
      k.air = AIR_TIME;
      ev.push({ type: "jump", kart: id });
      return ev;
    }
  }
  // boost pads
  for (const f of t.boosts) {
    if (Math.abs(along(t, k.s, f)) < 1.2 && Math.abs(k.side) < t.width * 0.35 && k.boost < 0.5) {
      k.boost = 1.1;
      ev.push({ type: "boost", kart: id });
    }
  }
  // oil
  for (const [f, lane] of t.oil ?? []) {
    if (k.slick > 0 || Math.abs(along(t, k.s, f)) > 1.8 || Math.abs(k.side - lane * t.width) > 1.8) continue;
    k.slick = 1.2;
    ev.push({ type: "slip", kart: id });
  }
  // sliding obstacles
  for (const m of t.movers ?? []) {
    const d = along(t, k.s, m.at);
    const gap = k.side - moverSide(t, m, r.time);
    if (k.crash > 0 || Math.abs(d) > 1.5 || Math.abs(gap) > 1.6) continue;
    // Thump: lose most of the speed and get shoved to the open side.
    k.speed *= 0.25;
    k.boost = 0;
    k.drift = 0;
    k.crash = 0.9;
    const push = (gap >= 0 ? 1 : -1) * 1.2;
    k.x += -t.dz[k.i] * push;
    k.z += t.dx[k.i] * push;
    ev.push({ type: "crash", kart: id });
  }
  // item boxes
  for (const b of r.boxes) {
    if (b.respawn > 0) continue;
    if ((b.x - k.x) ** 2 + (b.z - k.z) ** 2 < 1.6 ** 2) {
      b.respawn = 3;
      if (!k.item && !done) {
        k.item = Math.floor(r.time * 7 + id) % 5 < 3 ? "rocket" : "banana";
        ev.push({ type: "item", kart: id, item: k.item });
      }
    }
  }
  // bananas
  for (const b of r.bananas) {
    if (b.age < 0.4 && b.owner === id) continue;
    if ((b.x - k.x) ** 2 + (b.z - k.z) ** 2 < 1.3 ** 2 && k.spin <= 0) {
      k.spin = 1;
      b.age = 999;
      ev.push({ type: "spin", kart: id });
    }
  }
  return ev;
}

/** Advances race time, item boxes, bananas, and kart-to-kart bumps. */
export function stepRace(r: Race, dt: number): RaceEvent[] {
  const ev: RaceEvent[] = [];
  if (r.started) r.time += dt;
  for (const b of r.boxes) b.respawn = Math.max(0, b.respawn - dt);
  for (const b of r.bananas) b.age += dt;
  r.bananas = r.bananas.filter((b) => b.age < 40);
  for (let a = 0; a < r.karts.length; a++) {
    for (let b = a + 1; b < r.karts.length; b++) {
      const p = r.karts[a];
      const q = r.karts[b];
      if (p.air > 0 !== q.air > 0) continue;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0 && d < KART_R * 2) {
        const push = (KART_R * 2 - d) / 2;
        p.x -= (dx / d) * push;
        p.z -= (dz / d) * push;
        q.x += (dx / d) * push;
        q.z += (dz / d) * push;
        if (d < KART_R * 1.6) {
          // The faster kart gives some of its speed to the slower one.
          const give = (p.speed - q.speed) * 0.15;
          p.speed -= give;
          q.speed += give;
          ev.push({ type: "bump", kart: a });
        }
      }
    }
  }
  return ev;
}

/** Computer levels: 0 easy, 1 medium, 2 fast, 3 pro. */
export const AI_LEVELS = ["Easy", "Medium", "Fast", "Pro"];
export type AiState = { lane: number; stuck: number; reverse: number; level: number; dodge: { m: number; lane: number } | null };
export const newAi = (id: number, level = 1): AiState => ({ lane: ((id % 3) - 1) * 0.18, stuck: 0, reverse: 0, level, dodge: null });

/** A computer driver: aims at a point further along the track, dodges hazards, uses items, and gets itself unstuck. */
export function aiDrive(r: Race, id: number, st: AiState, dt: number, rng: Rng): Input {
  const k = r.karts[id];
  const t = r.track;
  if (st.reverse > 0) {
    st.reverse -= dt;
    return { steer: -Math.sign(angleDiff(k.h, Math.atan2(t.dz[k.i], t.dx[k.i]))), gas: -1, useItem: false };
  }
  if (Math.abs(k.speed) < 2 && r.started && k.spin <= 0) st.stuck += dt;
  else st.stuck = 0;
  if (st.stuck > 1.2) {
    st.stuck = 0;
    st.reverse = 0.8;
  }
  const look = 7 + Math.abs(k.speed) * 0.45;
  const j = indexAt(t, k.s + look);
  let lane = st.lane;
  let gas = 1;
  // Better drivers cut to the inside of the bend that is coming.
  if (st.level >= 2) {
    const a = indexAt(t, k.s + 8);
    const b = indexAt(t, k.s + 30);
    const bend = angleDiff(Math.atan2(t.dz[a], t.dx[a]), Math.atan2(t.dz[b], t.dx[b]));
    lane = clamp(st.lane * 0.5 + bend * 0.35, -0.3, 0.3);
  }
  // Oil ahead in our lane: move over. (Easy drivers do not look.)
  if (st.level >= 1) {
    for (const [f, oilLane] of t.oil ?? []) {
      const ahead = -along(t, k.s, f);
      if (ahead > 0 && ahead < 26 && Math.abs(oilLane - lane) < 0.3) lane = oilLane > 0 ? oilLane - 0.38 : oilLane + 0.38;
    }
  }
  // A sliding obstacle ahead: pick the side it will not be on when we get there, and stick to that choice.
  for (const [mi, m] of (t.movers ?? []).entries()) {
    const ahead = -along(t, k.s, m.at);
    if (ahead <= -2 || ahead > 34) {
      if (st.dodge?.m === mi) st.dodge = null;
      continue;
    }
    const at = moverSide(t, m, r.time + Math.max(0, ahead) / Math.max(8, Math.abs(k.speed))) / t.width;
    if (st.dodge?.m !== mi || Math.abs(at - st.dodge.lane) < 0.24) {
      const pick = Math.abs(at - lane) >= 0.36 ? lane : at > 0 ? at - 0.44 : at + 0.44;
      st.dodge = { m: mi, lane: clamp(pick, -0.38, 0.38) };
    }
    lane = st.dodge.lane;
    // Too close to call: easy drivers plough on, the others lift off and wait for the gap.
    if (st.level >= 1 && ahead > 5 && ahead < 14 && Math.abs(at * t.width - k.side) < 2.3) gas = 0.1;
  }
  lane = clamp(lane, -0.38, 0.38);
  const tx = t.xs[j] + -t.dz[j] * lane * t.width;
  const tz = t.zs[j] + t.dx[j] * lane * t.width;
  const want = Math.atan2(tz - k.z, tx - k.x);
  const d = angleDiff(k.h, want);
  const steer = clamp(d * 2.6, -1, 1);
  if (Math.abs(d) > 0.9) gas = Math.min(gas, 0.55);
  if (k.onIce && Math.abs(d) > 0.35) gas = Math.min(gas, 0.6);
  let useItem = false;
  if (k.item === "rocket" && Math.abs(d) < 0.15 && !k.onIce) useItem = true;
  if (k.item === "banana" && rng() < dt * 0.6) useItem = true;
  return { steer, gas, useItem };
}

/** Rubber-banding: computers ease off when ahead of the best human and push a little when behind. Pros barely wait. */
export function aiTopScale(r: Race, id: number, humans: number[], level: number): number {
  const base = [0.85, 0.94, 1.01, 1.07][level] ?? 0.94;
  if (!humans.length) return base;
  const me = progress(r.karts[id], r.track);
  const best = Math.max(...humans.map((h) => progress(r.karts[h], r.track)));
  const gap = (me - best) / r.track.length;
  return clamp(base - gap * 0.25, base - [0.12, 0.1, 0.07, 0.04][level], base + 0.08);
}

/** Time-trial stars: 3 for a quick run, 2 for a steady one, 1 for finishing. */
export function trialStars(t: Track, time: number): number {
  const par = (LAPS * t.length) / TOP;
  return time <= par * 1.1 ? 3 : time <= par * 1.25 ? 2 : 1;
}
