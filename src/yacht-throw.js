import { Quaternion, Vec3 } from "cannon-es";
import {
  DT,
  dieSide,
  clamp,
  insideTray,
  YACHT_TRAY_SCALE,
  FACES,
  MATERIALS,
  EDGES,
  COLORS,
  DEFAULTS,
} from "./config.js";
import { DiceTable, topFace } from "./physics.js";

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
    side: dieSide(studio.count),
    count: 5,
    surface: "felt",
    trayStyle: "yacht",
  };
}
const SCALE = 1.3;
const IDLE = { x: -1.84, y: 1.91, z: 0.25, tilt: 0, scale: SCALE };
const POUR = { x: -1.22, y: 1.55, z: 0.02, tilt: -1.7, scale: SCALE };
const GATHER = 0.52,
  SHAKE = 0.91,
  FIRST = 1.15,
  SPACING = 0.23;
const smooth = (t) => {
  const n = clamp(t, 0, 1);
  return n * n * (3 - 2 * n);
};
function between(a, b, t) {
  return a + (b - a) * t;
}
function poseBetween(a, b, t) {
  return {
    x: between(a.x, b.x, t),
    y: between(a.y, b.y, t),
    z: between(a.z, b.z, t),
    tilt: between(a.tilt, b.tilt, t),
    scale: SCALE,
  };
}
function cupPose(t, last) {
  if (t < GATHER) return { ...IDLE };
  if (t < SHAKE) {
    const u = (t - GATHER) / (SHAKE - GATHER);
    const shake = Math.sin(4 * Math.PI * u) * Math.sin(Math.PI * u);
    return {
      ...IDLE,
      x: IDLE.x + 0.16 * shake,
      y: IDLE.y + 0.43 * Math.sin(Math.PI * u),
      tilt: 0.17 * shake,
    };
  }
  if (t < FIRST)
    return poseBetween(IDLE, POUR, smooth((t - SHAKE) / (FIRST - SHAKE)));
  if (t < last + 0.11) return { ...POUR };
  const u = smooth((t - last - 0.11) / 0.38);
  return u >= 1
    ? null
    : poseBetween(POUR, { ...POUR, x: -5.4, y: 2.85, tilt: -1.15 }, u);
}

export class CupThrow {
  constructor(options, onImpact = () => {}, random = Math.random) {
    this.options = options;
    this.onImpact = onImpact;
    this.random = random;
    this.engine = new DiceTable(options, onImpact, random);
    this.resetView();
  }
  resetView() {
    this.dice = this.engine.bodies.slice();
    this.view = this.dice.map((b) => ({
      position: b.position.clone(),
      quaternion: b.quaternion.clone(),
      side: b.side,
      hidden: false,
    }));
    this.cup = { ...IDLE };
    this.playing = false;
    this.invalid = null;
    this.pending = null;
    this.recoveries = 0;
    this.resolved = Array(5).fill(null);
  }
  newHand() {
    // Some dice can be parked off-world in the upper holding rack.
    this.engine.bodies = this.dice.filter((b) => b.world === this.engine.world);
    this.engine.reset(this.options);
    this.resetView();
  }
  restoreHand(values, held) {
    const up = new Vec3(0, 1, 0);
    this.dice.forEach((b, i) => {
      if (!values[i]) return;
      const normal = new Vec3(...FACES.find((f) => f.value === values[i]).n);
      const faceUp = new Quaternion().setFromVectors(normal, up);
      new Quaternion()
        .setFromAxisAngle(up, 0.12 * (i - 2))
        .mult(faceUp, b.quaternion);
      this.view[i].quaternion.copy(b.quaternion);
    });
    this.showHeld(held);
    if (values.some(Boolean)) this.cup = null;
  }
  showHeld(held) {
    this.view.forEach((v, i) => {
      v.hidden = held[i];
    });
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
    this.origins = this.view.map((v) => v.position.clone());
    for (const b of this.dice)
      if (b.world === this.engine.world) this.engine.world.removeBody(b);
    this.engine.bodies = [];
    this.time = 0;
    this.released = 0;
    this.rattles = 0;
    this.invalid = null;
    this.playing = true;
    this.cup = { ...IDLE };
    this.view.forEach((v, i) => {
      v.hidden = !this.active.includes(i);
    });
    this.engine.beginRoll();
  }
  release(slot) {
    const id = this.active[slot],
      b = this.dice[id],
      r = this.random;
    // The lip is shared by all dice. Lane, release time, orientation and impulse
    // vary; every die subsequently uses the same colliders and solver as Studio.
    const lane = [-0.43, 0.43, 0, -0.52, 0.49][slot] + (r() - 0.5) * 0.17;
    b.position.set(
      POUR.x + 0.33,
      POUR.y - 0.02 + (r() - 0.5) * 0.12,
      POUR.z + lane,
    );
    const u = r(),
      a = 2 * Math.PI * r(),
      d = 2 * Math.PI * r();
    b.quaternion.set(
      Math.sqrt(1 - u) * Math.sin(a),
      Math.sqrt(1 - u) * Math.cos(a),
      Math.sqrt(u) * Math.sin(d),
      Math.sqrt(u) * Math.cos(d),
    );
    b.force.setZero();
    b.torque.setZero();
    b.leftTray = false;
    const weight = clamp((0.0037 / b.mass) ** 0.13, 0.78, 1.12);
    b.velocity.set(
      [3.95, 3.4, 3.9, 2.25, 1.7][slot] + (r() - 0.5) * 1.1,
      1.05 + 1.15 * r(),
      lane * 3.1 + (r() - 0.5) * 1.4,
    );
    const axis = new Vec3(r() * 2 - 1, r() * 1.3 - 0.65, r() * 2 - 1);
    if (axis.lengthSquared() < 0.0001) axis.set(0.9, 0, 0.3);
    axis.normalize();
    axis.scale((7.5 + 7 * r()) * weight, b.angularVelocity);
    b.watch.stable = 0;
    b.watch.p.copy(b.position);
    b.watch.q.copy(b.quaternion);
    b.updateInertiaWorld(true);
    b.aabbNeedsUpdate = true;
    this.engine.world.addBody(b);
    this.engine.bodies.push(b);
    b.wakeUp();
    this.view[id].hidden = false;
  }
  advance() {
    if (!this.playing) return null;
    this.time += DT;
    const t = this.time,
      last = FIRST + (this.active.length - 1) * SPACING;
    this.cup = cupPose(t, last);
    if (t < GATHER) {
      this.active.forEach((id, j) => {
        const u = smooth((t - 0.016 * j) / (GATHER - 0.016 * j));
        const v = this.view[id],
          p = this.origins[id];
        const entry = smooth(u / 0.79),
          sink = smooth((u - 0.72) / 0.28);
        v.position.set(
          between(p.x, IDLE.x, entry),
          between(p.y, IDLE.y + 0.7, entry) +
            Math.sin(Math.PI * entry) * 0.58 -
            sink * 1.1,
          between(p.z, IDLE.z, entry),
        );
        v.hidden = sink > 0.63;
      });
    } else if (this.released === 0) {
      for (const id of this.active) this.view[id].hidden = true;
    }
    if (
      this.active.length > 1 &&
      this.rattles < 2 &&
      t > GATHER + 0.08 + this.rattles * 0.19
    ) {
      this.rattles++;
      this.onImpact({
        material: this.options.material,
        surface: "felt",
        kind: "dice",
        speed: 1.45,
        mass: this.dice[0].mass,
        pan: -0.4,
      });
    }
    while (
      this.released < this.active.length &&
      t >= FIRST + this.released * SPACING
    ) {
      this.release(this.released++);
    }
    if (!this.released) return null;
    this.engine.step();
    for (let j = 0; j < this.released; j++) {
      const i = this.active[j],
        b = this.dice[i],
        v = this.view[i];
      v.position.copy(b.position);
      v.quaternion.copy(b.quaternion);
    }
    if (this.engine.rolling) return null;
    this.playing = false;
    this.invalid = this.engine.invalidReason;
    this.cup = null;
    const invalidIds = [];
    for (const id of this.active) {
      const b = this.dice[id],
        face = topFace(b.quaternion);
      if (
        b.leftTray ||
        face.alignment < 0.965 ||
        !insideTray(
          b.position.x / YACHT_TRAY_SCALE.x,
          b.position.z / YACHT_TRAY_SCALE.z,
        )
      )
        invalidIds.push(id);
      else this.resolved[id] = face.value;
    }
    if (invalidIds.length) {
      if (this.recoveries < 2) {
        this.recoveries++;
        this.startPass(invalidIds);
        return null;
      }
      this.pending = invalidIds;
      return { faces: null, reason: this.invalid ?? "cocked" };
    }
    this.pending = null;
    this.invalid = null;
    // Returned dice stay on the upper rail; restore the table counterparts as
    // soon as all five values are known and hand selection becomes available.
    return { faces: this.resolved.slice(), reason: null };
  }
}
