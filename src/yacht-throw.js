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
    this.pending = null;
    this.invalid = null;
    this.recoveries = 0;
    this.playing = false;
    this.loaded = true;
    this.phase = "ready";
    this.cup = { ...IDLE };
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
    this.recoveries = 0;
    if (!this.pending) this.resolved = Array(5).fill(null);
    this.startPass(this.pending ?? indices);
    this.pending = null;
    return true;
  }
  startPass(indices) {
    this.active = indices.slice();
    this.settlingTaps = 0;
    this.origins = this.dice.map((b) => b.position.clone());
    this.time = 0;
    this.phase = this.loaded ? "shaking" : "loading";
    this.loadTime = this.loaded ? 0 : 0.94;
    this.retractAt = null;
    this.invalid = null;
    this.playing = true;
    this.cup = { ...IDLE };
    this.variation = {
      phase: this.random() * Math.PI * 2,
      frequency: 2.6 + this.random() * 0.55,
      amplitude: 0.24 + this.random() * 0.092,
      z: (this.random() - 0.5) * 1.6,
      landingX: -0.85 + (this.random() - 0.5) * 1.2,
    };
    const onFelt = this.dice.filter(
      (b, i) => !indices.includes(i) && !this.held[i],
    );
    if (onFelt.length) {
      // When retrieving a cocked die, pour toward an open part of the felt.
      let clearance = -1;
      for (const x of [-2.0, -0.4, 1.1])
        for (const z of [-1.45, 0, 1.45]) {
          const room = Math.min(
            ...onFelt.map(
              (b) => (b.position.x - x) ** 2 + (b.position.z - z) ** 2,
            ),
          );
          if (room > clearance) {
            clearance = room;
            this.variation.landingX = x;
            this.variation.z = z / 1.7;
          }
        }
    }
    if (this.loadTime) this.cup = this.poseAt(-this.loadTime);
    placeCup(this.vessel, this.cup);
    enroll(this.world, this.vessel);
    this.dice.forEach((b, i) => {
      if (!indices.includes(i)) {
        // A recovered valid die on the felt still blocks the moving dice.
        if (!this.held[i]) {
          b.type = Body.STATIC;
          b.updateMassProperties();
        }
        return;
      }
      b.type = Body.DYNAMIC;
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
        y: IDLE.y + envelope * (0.17 + 0.105 * Math.sin(phase * 1.12)),
        z: IDLE.z + 0.225 * envelope * Math.cos(phase * 1.11),
        tilt: 0.12 * envelope * Math.sin(phase + 0.7),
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
  settleLeaningDice(indices) {
    // Keep readable faces fixed. A short hop toward clear felt frees the
    // leaning dice; gravity and contact still determine their final faces.
    for (const id of this.active) {
      const b = this.dice[id];
      if (!indices.includes(id)) {
        b.type = Body.STATIC;
        b.updateMassProperties();
        continue;
      }
      const { x, z } = b.position;
      const center = Math.atan2(-z, -x);
      const others = this.dice.filter(
        (other) => other !== b && other.world === this.world,
      );
      let direction = center;
      let bestGap = -1;
      for (let k = 0; k < 8; k++) {
        const angle = center + (k * Math.PI) / 4;
        const tx = x + Math.cos(angle) * b.side * 1.6;
        const tz = z + Math.sin(angle) * b.side * 1.6;
        if (!insideYacht(tx, tz)) continue;
        const gap = Math.min(
          4 * b.side ** 2,
          ...others.map(
            (other) =>
              (other.position.x - tx) ** 2 + (other.position.z - tz) ** 2,
          ),
        );
        if (gap > bestGap) {
          bestGap = gap;
          direction = angle;
        }
      }
      b.wakeUp();
      b.watch.stable = 0;
      b.velocity.set(3.6 * Math.cos(direction), 2.8, 3.6 * Math.sin(direction));
    }
    this.active = indices;
    this.engine.bodies = indices.map((id) => this.dice[id]);
    this.engine.beginRoll();
    this.settlingTaps++;
  }
  advance() {
    if (!this.playing) return null;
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
      const next = this.poseAt(t);
      driveCup(this.vessel, this.cup, next);
      this.cup = next;
    }
    // All active dice inside the cup and all exiting dice remain dynamic in this same world.
    this.engine.step(!this.cup);
    if (this.cup && t > SHAKE_TIME + TIP_TIME + 0.18) {
      const clear = this.active.every(
        (i) => !this.contains(this.dice[i], this.dice[i].side * 0.6),
      );
      if (this.retractAt === null && clear) this.retractAt = this.time;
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
      if (
        b.leftTray ||
        face.alignment < 0.965 ||
        !insideYacht(b.position.x, b.position.z)
      )
        invalidIds.push(id);
      else {
        this.resolved[id] = face.value;
        this.tablePoses[id] = snapshot(b);
      }
    }
    if (invalidIds.length && this.settlingTaps < 2) {
      this.settleLeaningDice(invalidIds);
      return null;
    }
    this.playing = false;
    this.phase = "ready";
    if (invalidIds.length) {
      this.invalid = this.engine.invalidReason ?? "cocked";
      if (this.recoveries < 2) {
        this.recoveries++;
        this.startPass(invalidIds);
        return null;
      }
      this.pending = invalidIds;
      return { faces: null, reason: this.invalid };
    }
    this.pending = null;
    this.invalid = null;
    return { faces: this.resolved.slice(), reason: null };
  }
}
