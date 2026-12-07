import { Body, Quaternion, Vec3 } from "cannon-es";
import {
  DT,
  dieSide,
  clamp,
  FACES,
  MATERIALS,
  EDGES,
  COLORS,
  DEFAULTS,
} from "./config.js";
import { DiceTable, topFace } from "./physics.js";

import {
  YACHT_CUP_SCALE as SCALE,
  insideYacht,
  rackSlot,
} from "./yacht-geometry.js";
import {
  cupFloor,
  cupMouth,
  coverCup,
  keepInShakingCup,
  makeCupBody,
  placeCup,
  driveCup,
} from "./cup-collider.js";

export const isYachtRoute = (hash) => hash.split("?")[0] === "#yacht";
export function yachtLink(studio) {
  if (
    ["material", "color", "shape", "count"].every(
      (k) => studio[k] === DEFAULTS[k],
    )
  )
    return "#yacht";
  const q = new URLSearchParams({
    material: studio.material,
    color: studio.color.slice(1),
    shape: studio.shape,
    count: String(studio.count),
  });
  return "#yacht?" + q;
}
export function linkedDice(hash) {
  if (!isYachtRoute(hash)) return {};
  const q = new URLSearchParams(hash.split("?")[1] ?? "");
  const material = q.get("material"),
    color = "#" + q.get("color"),
    shape = q.get("shape"),
    count = Number(q.get("count"));
  if (
    !Object.keys(MATERIALS).includes(material) ||
    !COLORS.some((c) => c.hex === color) ||
    !Object.keys(EDGES).includes(shape) ||
    ![1, 2, 3].includes(count)
  )
    return {};
  return { material, color, shape, count };
}

export function yachtOptions(studio) {
  return {
    material: studio.material,
    color: studio.color,
    shape: studio.shape,
    side: dieSide(studio.count) * 0.9,
    count: 5,
    surface: "felt",
    trayStyle: "yacht",
  };
}
const IDLE = {
  x: 2.12,
  y: 1.45 * SCALE + 0.035,
  z: 0.22,
  tilt: 0,
  scale: SCALE,
};
const UP = new Vec3(0, 1, 0);
const SHAKE_TIME = 1.34,
  TIP_TIME = 0.76,
  RETURN_TIME = 0.56;
const smooth = (t) => {
  const n = clamp(t, 0, 1);
  return n * n * (3 - 2 * n);
};
const lerp = (a, b, t) => a + (b - a) * t;

function faceUp(value, yaw = 0) {
  const normal = new Vec3(...FACES.find((f) => f.value === value).n);
  return new Quaternion()
    .setFromAxisAngle(UP, yaw)
    .mult(new Quaternion().setFromVectors(normal, UP));
}
function packed(slot, side) {
  const d = side * 0.525;
  return slot === 4
    ? [side * 0.23, -side * 0.25, 1]
    : [
        [-d, -d, 0],
        [d, d, 0],
        [d, -d, 0],
        [-d, d, 0],
      ][slot];
}
function snapshot(b) {
  return { position: b.position.clone(), quaternion: b.quaternion.clone() };
}
function clearMotion(b) {
  b.velocity.setZero();
  b.angularVelocity.setZero();
  b.force.setZero();
  b.torque.setZero();
  b.aabbNeedsUpdate = true;
  b.updateInertiaWorld(true);
}
function enroll(world, b) {
  if (b.world !== world) world.addBody(b);
}
function remove(world, b) {
  if (b.world === world) world.removeBody(b);
}

function readableOnFelt(b, face) {
  return face.alignment >= 0.99 &&
    Math.abs(b.position.y - b.side / 2) <= b.side * 0.045 &&
    insideYacht(b.position.x, b.position.z, b.side * 0.8);
}

// Project the two settled cubes onto their horizontal axes to check a rack return.
const axes = [new Vec3(1, 0, 0), UP, new Vec3(0, 0, 1)];
function footprintsOverlap(a, b) {
  const dx = a.position.x - b.position.x, dz = a.position.z - b.position.z;
  if (Math.hypot(dx, dz) >= (a.side + b.side) * Math.SQRT1_2) return false;
  const horizontal = (die) => axes.map((axis) => die.quaternion.vmult(axis))
    .filter((axis) => Math.abs(axis.y) < 0.5);
  const aAxes = horizontal(a), bAxes = horizontal(b);
  const reach = (dir, edges, side) => edges.reduce(
    (sum, axis) => sum + Math.abs(dir.x * axis.x + dir.z * axis.z) * side / 2, 0);
  return [...aAxes, ...bAxes].every((dir) =>
    Math.abs(dx * dir.x + dz * dir.z) + 0.002 <
      reach(dir, aAxes, a.side) + reach(dir, bAxes, b.side));
}

// Select nearby flat felt, leaving enough room for a die to tip in any direction.
function clearLanding(b, occupied) {
  let best = null, bestCost = Infinity;
  for (const x of [-3, -1.5, 0, 1.5, 3]) {
    for (const z of [-1.65, 0, 1.65]) {
      const room = Math.min(Infinity, ...occupied.map(
        (p) => Math.hypot(x - p.x, z - p.z),
      ));
      const travel = Math.hypot(x - b.position.x, z - b.position.z);
      const cost = travel + 100 * Math.max(0, 1.85 * b.side - room);
      if (cost < bestCost) {
        bestCost = cost;
        best = new Vec3(x, 0, z);
      }
    }
  }
  return best;
}

export class CupThrow {
  constructor(options, onImpact = () => {}, random = Math.random) {
    this.options = options;
    this.random = random;
    this.engine = new DiceTable(options, onImpact, random);
    this.world = this.engine.world;
    this.vessel = makeCupBody(this.engine);
    this.local = new Vec3();
    this.prepareHand();
  }
  prepareHand() {
    this.dice = this.engine.bodies.slice();
    this.view = this.dice.map((b) => ({
      ...snapshot(b),
      side: b.side,
      hidden: false,
      inCup: true,
      racked: false,
    }));
    this.tablePoses = this.dice.map(snapshot);
    this.held = Array(5).fill(false);
    this.resolved = Array(5).fill(null);
    this.separation = null;
    this.settlePasses = 0;
    this.playing = false;
    this.loaded = true;
    this.phase = "ready";
    this.cup = { ...IDLE };
    coverCup(this.vessel, false);
    placeCup(this.vessel, this.cup);
    enroll(this.world, this.vessel);
    // The first hand is already in the upright cup. Let gravity seat it on the lining.
    this.dice.forEach((b, i) => {
      const [x, z, layer] = packed(i, b.side);
      b.position.set(
        IDLE.x + x,
        IDLE.y + cupFloor + b.side * (0.54 + layer * 1.08),
        IDLE.z + z,
      );
      b.quaternion.copy(faceUp(i + 1, [0.27, -0.17, 0.12, -0.24, 0.37][i]));
      clearMotion(b);
      b.wakeUp();
    });
    for (let i = 0; i < 38; i++) this.world.step(DT);
    this.dice.forEach((b) => b.sleep());
    this.sync();
  }
  newHand() {
    this.dice.forEach((b) => remove(this.world, b));
    this.engine.bodies = [];
    this.engine.reset(this.options);
    this.prepareHand();
  }
  restoreHand(values, held) {
    if (!values.some(Boolean)) return;
    this.loaded = false;
    this.cup = null;
    remove(this.world, this.vessel);
    this.dice.forEach((b, i) => {
      b.position.copy(this.tablePoses[i].position);
      b.quaternion.copy(faceUp(values[i] || i + 1, (i - 2) * 0.12));
      clearMotion(b);
      b.sleep();
      this.tablePoses[i] = snapshot(b);
    });
    this.showHeld(held);
  }
  sync() {
    for (const [i, b] of this.dice.entries()) {
      const v = this.view[i];
      v.position.copy(b.position);
      v.quaternion.copy(b.quaternion);
      v.racked = this.held[i];
      v.inCup =
        !!this.cup &&
        b.world === this.world &&
        b.type === Body.DYNAMIC &&
        !v.racked &&
        (b.collisionFilterMask & this.vessel.collisionFilterGroup) !== 0 &&
        this.contains(b);
    }
  }
  contains(b, margin = 0) {
    this.vessel.pointToLocalFrame(b.position, this.local);
    return (
      this.local.y <= margin &&
      this.local.y >= cupFloor - 0.08 &&
      Math.hypot(this.local.x, this.local.z) < cupMouth + margin
    );
  }
  showHeld(held) {
    const onFelt = this.dice.filter((_, i) => !this.held[i] && !held[i]);
    this.dice.forEach((b, i) => {
      if (this.held[i] === held[i]) return;
      if (held[i]) {
        this.tablePoses[i] = snapshot(b);
        remove(this.world, b);
        const slot = rackSlot(i);
        b.position.set(slot.x, slot.y + b.side / 2, slot.z);
        b.quaternion.copy(faceUp(topFace(this.tablePoses[i].quaternion).value));
      } else {
        b.position.copy(this.tablePoses[i].position);
        b.quaternion.copy(this.tablePoses[i].quaternion);
        if (onFelt.some((other) => footprintsOverlap(b, other))) {
          const free = clearLanding(b, onFelt.map((other) => other.position));
          b.position.x = free.x;
          b.position.z = free.z;
          this.tablePoses[i] = snapshot(b);
        }
        onFelt.push(b);
        enroll(this.world, b);
      }
      clearMotion(b);
      b.sleep();
    });
    this.held = held.slice();
    this.sync();
  }
  begin(indices) {
    if (this.playing || !indices.length) return false;
    this.resolved.fill(null);
    this.active = indices.slice();
    this.settlePasses = 0;
    this.separation = null;
    this.origins = this.dice.map((b) => b.position.clone());
    this.time = 0;
    this.phase = this.loaded ? "shaking" : "loading";
    this.loadTime = this.loaded ? 0 : 1.28;
    this.retractAt = null;
    this.playing = true;
    this.cup = { ...IDLE };
    this.variation = {
      phase: this.random() * Math.PI * 2,
      frequency: 2.45 + this.random() * 0.5,
      amplitude: 0.21 + this.random() * 0.08,
      z: (this.random() - 0.5) * 1.6,
      landingX: -0.85 + (this.random() - 0.5) * 1.2,
    };
    coverCup(this.vessel, this.loaded);
    if (this.loadTime) this.cup = this.poseAt(-this.loadTime);
    placeCup(this.vessel, this.cup);
    enroll(this.world, this.vessel);
    this.dice.forEach((b, i) => {
      if (!indices.includes(i)) {
        // A die left on the felt still blocks the moving dice.
        if (!this.held[i]) {
          b.type = Body.STATIC;
          b.updateMassProperties();
        }
        return;
      }
      b.type = Body.DYNAMIC;
      b.collisionFilterMask = -1;
      b.updateMassProperties();
      b.allowSleep = false;
      b.leftTray = false;
      b.watch.stable = 0;
      if (this.loaded) enroll(this.world, b);
      else remove(this.world, b); // Pick up an unlocked die only until it reaches the mouth.
      b.wakeUp();
    });
    this.loaded = false;
    this.engine.bodies = indices.map((i) => this.dice[i]);
    this.engine.beginRoll();
    this.sync();
    return true;
  }
  loadDice() {
    for (const [j, id] of this.active.entries()) {
      const b = this.dice[id];
      if (b.world === this.world) continue;
      const end = 0.43 + j * 0.064;
      const u = smooth((this.time - j * 0.045) / (end - j * 0.045));
      const [x, z, layer] = packed(j, b.side);
      const p = this.origins[id];
      const entryY = IDLE.y + b.side * (0.68 + layer * 0.55);
      // Lift above the rim before crossing it horizontally, then release above the opening.
      const lift = smooth(u / 0.57),
        travel = smooth((u - 0.24) / 0.76);
      b.position.set(
        lerp(p.x, IDLE.x + x, travel),
        lerp(p.y, entryY, lift) + 0.36 * Math.sin(Math.PI * travel),
        lerp(p.z, IDLE.z + z, travel),
      );
      if (this.time >= end) {
        clearMotion(b);
        enroll(this.world, b);
        b.wakeUp();
      }
    }
  }
  poseAt(t) {
    if (t < 0) {
      const entering = 1 - smooth(this.time / 0.36);
      return {
        ...IDLE,
        x: IDLE.x + 8.8 * entering,
        y: IDLE.y + 0.72 * entering,
        tilt: 0.28 * entering,
      };
    }
    const v = this.variation;
    if (t < SHAKE_TIME) {
      const envelope = smooth(t / 0.16) * smooth((SHAKE_TIME - t) / 0.19);
      const phase = 2 * Math.PI * v.frequency * t + v.phase;
      return {
        ...IDLE,
        x: IDLE.x + v.amplitude * envelope * Math.sin(phase),
        y: IDLE.y + envelope * (0.13 + 0.075 * Math.sin(phase * 1.12)),
        z: IDLE.z + 0.19 * envelope * Math.cos(phase * 1.11),
        tilt: 0.10 * envelope * Math.sin(phase + 0.7),
      };
    }
    const tip = smooth((t - SHAKE_TIME) / TIP_TIME);
    const tipped = t - SHAKE_TIME - TIP_TIME;
    const angle = 2.42 * tip + 0.53 * smooth((tipped - 0.54) / 0.5);
    const retract =
      this.retractAt === null
        ? 0
        : smooth((this.time - this.retractAt) / RETURN_TIME);
    const sweep = smooth((tipped + 0.12) / 0.98);
    return {
      x:
        lerp(IDLE.x, 0.88, tip) +
        (v.landingX - 0.88) * sweep +
        (12.0 - v.landingX) * retract,
      y:
        lerp(IDLE.y, 1.83, tip) +
        0.35 * Math.sin(tip * Math.PI) +
        1.53 * smooth((tipped - 0.35) / 0.74) +
        0.62 * retract,
      z: lerp(IDLE.z, v.z, tip) + v.z * 0.7 * sweep,
      tilt: angle - 0.3 * retract,
      scale: SCALE,
    };
  }
  rollingSound() {
    if (!this.playing) return null;
    let best = null,
      energy = 0;
    for (const c of this.world.contacts) {
      const b =
        c.bi.kind === "floor" ? c.bj : c.bj.kind === "floor" ? c.bi : null;
      if (
        b?.kind !== "dice" ||
        b.type !== Body.DYNAMIC ||
        b.sleepState === Body.SLEEPING
      )
        continue;
      const speed = Math.hypot(b.velocity.x, b.velocity.z),
        spin = b.angularVelocity.length();
      const movement = speed + b.side * 0.4 * spin;
      if (movement <= Math.max(0.15, energy)) continue;
      energy = movement;
      best = {
        material: this.options.material,
        surface: "felt",
        mass: b.mass,
        speed,
        spin,
        pan: clamp(b.position.x / 4.22, -1, 1),
      };
    }
    return best;
  }
  separateDice(ids) {
    const occupied = this.dice
      .filter((b, i) => !this.held[i] && !ids.includes(i))
      .map((b) => b.position);
    for (const id of this.active) {
      if (ids.includes(id)) continue;
      this.dice[id].type = Body.STATIC;
      this.dice[id].updateMassProperties();
    }
    this.settlePasses++;
    this.active = ids;
    this.engine.bodies = ids.map((id) => this.dice[id]);
    this.phase = "separating";
    this.separationTime = 0;
    this.separation = this.engine.bodies.map((b) => {
      const from = snapshot(b);
      const target = clearLanding(b, occupied);
      occupied.push(target);
      b.updateAABB();
      target.y = b.position.y - b.aabb.lowerBound.y + 0.002;
      let rotation = from.quaternion;
      if (this.settlePasses > 1) {
        // If still balanced after settling on empty felt, lay down the same
        // upward face, taking the shortest rotation from the observed pose.
        const normal = FACES.find((f) => f.value === topFace(b.quaternion).value).n;
        const upFace = b.quaternion.vmult(new Vec3(...normal));
        rotation = new Quaternion().setFromVectors(upFace, UP).mult(b.quaternion);
        target.y = b.side / 2 + 0.002;
      }
      return { b, from, target, rotation };
    });
  }
  advanceSeparation() {
    this.separationTime += DT;
    const u = smooth(this.separationTime / 0.32);
    for (const { b, from, target, rotation } of this.separation) {
      from.position.lerp(target, u, b.position);
      from.quaternion.slerp(rotation, u, b.quaternion);
      if (u === 1) {
        clearMotion(b);
        b.watch.stable = 0;
        b.allowSleep = true;
        b.wakeUp();
        if (this.settlePasses === 1 && topFace(b.quaternion).alignment < 0.99)
          b.angularVelocity.set(0.8, 0, -0.6);
      }
    }
    this.sync();
    if (u === 1) {
      this.separation = null;
      this.phase = "settling";
      this.engine.beginRoll();
    }
  }
  advance() {
    if (!this.playing) return null;
    if (this.separation) {
      this.advanceSeparation();
      return null;
    }
    this.time += DT;
    const t = this.time - this.loadTime;
    if (t < 0) this.loadDice();
    this.phase =
      t < 0
        ? "loading"
        : t < SHAKE_TIME
          ? "shaking"
          : this.cup && this.retractAt === null
            ? "pouring"
            : "settling";
    if (this.cup) {
      coverCup(this.vessel, this.phase === "shaking");
      const next = this.poseAt(t);
      driveCup(this.vessel, this.cup, next);
      this.cup = next;
    }
    // All active dice inside the cup and all exiting dice remain dynamic in this same world.
    this.engine.step(!this.cup);
    if (this.phase === "shaking") {
      for (const id of this.active) keepInShakingCup(this.vessel, this.dice[id], this.local);
    }
    if (this.cup && this.cup.tilt > Math.PI / 2) {
      // Once a die has completely crossed the mouth, the retreating cup must
      // not scoop it off the felt or sandwich it against a wall.
      for (const id of this.active) {
        const b = this.dice[id];
        this.vessel.pointToLocalFrame(b.position, this.local);
        if (this.local.y > b.boundingRadius || t > SHAKE_TIME + TIP_TIME + 2.2)
          b.collisionFilterMask &= ~this.vessel.collisionFilterGroup;
      }
    }
    if (this.cup && t > SHAKE_TIME + TIP_TIME + 0.18) {
      const clear = this.active.every(
        (i) => !this.contains(this.dice[i], this.dice[i].side * 0.6),
      );
      if (this.retractAt === null && clear) {
        this.retractAt = this.time;
        for (const id of this.active)
          this.dice[id].collisionFilterMask &= ~this.vessel.collisionFilterGroup;
      }
      if (
        this.retractAt !== null &&
        this.time - this.retractAt >= RETURN_TIME
      ) {
        remove(this.world, this.vessel);
        this.cup = null;
        for (const id of this.active) this.dice[id].allowSleep = true;
      }
    }
    this.sync();
    if (this.engine.rolling) return null;
    const invalidIds = [];
    for (const id of this.active) {
      const b = this.dice[id],
        face = topFace(b.quaternion);
      if (!readableOnFelt(b, face))
        invalidIds.push(id);
      else {
        this.resolved[id] = face.value;
        this.tablePoses[id] = snapshot(b);
      }
    }
    if (invalidIds.length) {
      this.separateDice(invalidIds);
      return null;
    }
    this.playing = false;
    this.phase = "ready";
    return { faces: this.resolved.slice(), reason: null };
  }
}
