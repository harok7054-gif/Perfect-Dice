import {
  GSSolver,
  World,
  Body,
  Vec3,
  Quaternion,
  ConvexPolyhedron,
  Box,
  Material,
  ContactMaterial,
} from "cannon-es";
import {
  EDGES,
  TRAY,
  SURFACES,
  FACES,
  GRAVITY,
  DT,
  MAX_LIFT,
  SELF_CONTACT,
  clamp,
  footprint,
  dieMass,
  contactPair,
} from "./config.js";

const directions = FACES.map((face) => new Vec3(...face.n));
const up = new Vec3(0, 1, 0);
const hulls = new Map();

export function topFace(q) {
  const v = new Vec3();
  let best = { value: 0, alignment: -1 };
  for (let i = 0; i < directions.length; i++) {
    q.vmult(directions[i], v);
    if (v.y > best.alignment) best = { value: FACES[i].value, alignment: v.y };
  }
  return best;
}

// A rounded cube is a smaller cube swept by a sphere. Generate six flat faces,
// twelve cylindrical edges and eight spherical octants for contact detection.
function roundedHull(shape) {
  if (hulls.has(shape)) return hulls.get(shape);
  const r = EDGES[shape].radius,
    a = 0.5 - r,
    steps = 2;
  const vertices = [],
    faces = [],
    ids = new Map();
  function vertex(signs, direction) {
    const norm = Math.hypot(...direction);
    const p = direction.map((d, i) => signs[i] * (a + (r * d) / norm));
    const key = p.map((v) => Math.round(v * 1e7)).join(",");
    if (!ids.has(key)) {
      ids.set(key, vertices.length);
      vertices.push(new Vec3(...p));
    }
    return ids.get(key);
  }
  function face(indices) {
    const [p, q, s] = indices.map((i) => vertices[i]);
    if (q.vsub(p).cross(s.vsub(p)).dot(p) < 0) indices.reverse();
    faces.push(indices);
  }
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const signs = [sx, sy, sz];
        const node = (i, j) => vertex(signs, [i, j, steps - i - j]);
        for (let i = 0; i < steps; i++)
          for (let j = 0; j < steps - i; j++) {
            face([node(i, j), node(i + 1, j), node(i, j + 1)]);
            if (i + j < steps - 1)
              face([node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)]);
          }
      }
  for (let axis = 0; axis < 3; axis++) {
    const b = (axis + 1) % 3,
      c = (axis + 2) % 3;
    for (const sb of [-1, 1])
      for (const sc of [-1, 1]) {
        function edge(sa, k) {
          const d = [0, 0, 0],
            s = [1, 1, 1];
          d[b] = k;
          d[c] = steps - k;
          s[axis] = sa;
          s[b] = sb;
          s[c] = sc;
          return vertex(s, d);
        }
        for (let k = 0; k < steps; k++)
          face([edge(-1, k), edge(1, k), edge(1, k + 1), edge(-1, k + 1)]);
      }
    for (const sign of [-1, 1]) {
      const normal = [0, 0, 0];
      normal[axis] = 1;
      face(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sb, sc]) => {
          const signs = [1, 1, 1];
          signs[axis] = sign;
          signs[b] = sb;
          signs[c] = sc;
          return vertex(signs, normal);
        }),
      );
    }
  }
  const hull = new ConvexPolyhedron({ vertices, faces });
  hulls.set(shape, hull);
  return hull;
}

export function makeLaunch(lift, random = Math.random) {
  const height = clamp(lift, 0.18, MAX_LIFT);
  return {
    height,
    vy: Math.sqrt(2 * GRAVITY * height),
    spin: (9 + random() * 8) * (0.8 + height * 0.17),
  };
}

// Apply restitution to impacts. Persistent, low-speed contacts should support
// the die's weight without repeatedly injecting rebound energy.
class ImpactSolver extends GSSolver {
  solve(dt, world) {
    for (const contact of world.contacts) {
      if (Math.abs(contact.getImpactVelocityAlongNormal()) < 1.15)
        contact.restitution = 0;
    }
    return super.solve(dt, world);
  }
}

export class DiceTable {
  constructor(options, onImpact = () => {}, random = Math.random) {
    this.random = random;
    this.onImpact = onImpact;
    this.world = new World({
      gravity: new Vec3(0, -GRAVITY, 0),
      allowSleep: true,
      solver: new ImpactSolver(),
    });
    this.world.solver.iterations = 18;
    this.world.solver.tolerance = 1e-7;
    this.dieMaterial = new Material("die");
    this.floorMaterial = new Material("floor");
    this.railMaterial = new Material("walnut");
    this.floorPair = this.addPair(this.dieMaterial, this.floorMaterial);
    this.railPair = this.addPair(this.dieMaterial, this.railMaterial);
    this.dicePair = this.addPair(this.dieMaterial, this.dieMaterial);
    const floor = new Body({
      mass: 0,
      material: this.floorMaterial,
      shape: new Box(new Vec3(TRAY.x + 0.4, 0.1, TRAY.z + 0.4)),
      position: new Vec3(0, -0.1, 0),
    });
    floor.kind = "floor";
    this.world.addBody(floor);
    const outline = footprint();
    outline.forEach(([x, z], i) => {
      const [ex, ez] = outline[(i + 1) % outline.length],
        dx = ex - x,
        dz = ez - z,
        len = Math.hypot(dx, dz),
        thick = 0.22;
      const rail = new Body({
        mass: 0,
        material: this.railMaterial,
        shape: new Box(new Vec3(len / 2 + 0.13, 5, thick / 2)),
      });
      rail.kind = "wall";
      rail.position.set(
        (x + ex) / 2 + ((dz / len) * thick) / 2,
        4.9,
        (z + ez) / 2 - ((dx / len) * thick) / 2,
      );
      rail.quaternion.setFromAxisAngle(up, -Math.atan2(dz, dx));
      this.world.addBody(rail);
    });
    this.bodies = [];
    this.reset(options);
  }
  addPair(a, b) {
    const pair = new ContactMaterial(a, b, {
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    });
    this.world.addContactMaterial(pair);
    return pair;
  }
  reset(options) {
    this.options = { ...options };
    const { material, surface, count, shape } = options;
    Object.assign(this.floorPair, contactPair(material, surface));
    Object.assign(this.railPair, contactPair(material, "wood"));
    [this.dicePair.restitution, this.dicePair.friction] =
      SELF_CONTACT[material];
    this.bodies.forEach((body) => this.world.removeBody(body));
    this.rolling = false;
    this.elapsed = 0;
    this.quiet = 0;
    this.sampleClock = 0;
    const placements =
      count === 1
        ? [[0, 0, 5, 0.3]]
        : count === 2
          ? [
              [-0.91, 0.35, 5, -0.43],
              [0.96, -0.34, 3, 0.48],
            ]
          : [
              [-1.4, 0.27, 5, -0.41],
              [0.04, -0.69, 3, 0.35],
              [1.3, 0.49, 2, -0.27],
            ];
    this.bodies = placements.map(([x, z, value, yaw]) => {
      const body = new Body({
        mass: dieMass(material, shape),
        material: this.dieMaterial,
        shape: roundedHull(shape),
        position: new Vec3(x, 0.501, z),
        allowSleep: true,
        sleepSpeedLimit: 0.17,
        sleepTimeLimit: 0.38,
        linearDamping: 0.025,
        angularDamping: 0.045,
      });
      body.kind = "dice";
      const n = new Vec3(...FACES.find((f) => f.value === value).n),
        faceUp = new Quaternion();
      faceUp.setFromVectors(n, up);
      new Quaternion().setFromAxisAngle(up, yaw).mult(faceUp, body.quaternion);
      body.addEventListener("collide", (evt) => {
        if (
          !this.rolling ||
          (evt.body.kind === "dice" && body.id > evt.body.id)
        )
          return;
        const speed = Math.abs(evt.contact.getImpactVelocityAlongNormal());
        if (speed > 0.38)
          this.onImpact({
            material,
            surface: evt.body.kind === "wall" ? "wood" : surface,
            kind: evt.body.kind,
            speed: speed * 0.72,
            mass: body.mass,
            pan: clamp(body.position.x / TRAY.x, -1, 1),
          });
      });
      body.watch = {
        p: body.position.clone(),
        q: body.quaternion.clone(),
        stable: 0,
      };
      this.world.addBody(body);
      body.sleep();
      return body;
    });
  }
  launch({ index = null, height = 1.9, held = 0, x = 0, z = 0 } = {}) {
    if (this.rolling) return false;
    this.rolling = true;
    this.elapsed = 0;
    this.quiet = 0;
    this.sampleClock = 0;
    this.bodies.forEach((body, i) => {
      if (index !== null && i !== index) return;
      body.position.y += held;
      this.toss(body, Math.max(0.18, height - held), x, z);
    });
    return true;
  }
  toss(body, lift, x, z) {
    const r = this.random,
      a = r() * Math.PI * 2,
      { vy, spin } = makeLaunch(lift, r);
    const angle = r() * Math.PI * 2,
      yAxis = r() * 1.64 - 0.82,
      radius = Math.sqrt(1 - yAxis * yAxis);
    body.wakeUp();
    body.watch.stable = 0;
    body.position.y += 0.035;
    body.velocity.set(
      clamp(
        x + Math.cos(a) * (1.25 + r() * 2.0) - body.position.x * 0.4,
        -6,
        6,
      ),
      vy,
      clamp(
        z + Math.sin(a) * (1.25 + r() * 2.0) - body.position.z * 0.4,
        -6,
        6,
      ),
    );
    body.angularVelocity.set(
      Math.cos(angle) * radius * spin,
      yAxis * spin,
      Math.sin(angle) * radius * spin,
    );
    body.aabbNeedsUpdate = true;
  }
  releaseCocked(body) {
    // Choose a clear landing patch. Only the launch impulse changes, never the faces.
    const others = this.bodies.filter((b) => b !== body),
      patches = [];
    for (const x of [-1.8, 0, 1.8])
      for (const z of [-0.85, 0.85]) {
        const clearance = Math.min(
          4,
          ...others.map((b) => Math.hypot(b.position.x - x, b.position.z - z)),
        );
        const travel = Math.hypot(body.position.x - x, body.position.z - z);
        patches.push({
          x,
          z,
          score: clearance - 0.15 * travel + this.random() * 0.18,
        });
      }
    const target = patches.sort((a, b) => b.score - a.score)[0];
    this.toss(body, 0.77, 0, 0);
    const flight = (2 * body.velocity.y) / GRAVITY;
    body.velocity.x = clamp((target.x - body.position.x) / flight, -6, 6);
    body.velocity.z = clamp((target.z - body.position.z) / flight, -6, 6);
  }
  checkRest(body) {
    const w = body.watch,
      q = body.quaternion;
    const dot = Math.abs(q.x * w.q.x + q.y * w.q.y + q.z * w.q.z + q.w * w.q.w);
    const moved = body.position.distanceSquared(w.p) > 0.00055 || dot < 0.99978;
    const supported = this.world.contacts.some(
      (c) => c.bi === body || c.bj === body,
    );
    w.stable = !moved && supported ? w.stable + 1 : 0;
    w.p.copy(body.position);
    w.q.copy(q);
    if (body.sleepState !== Body.SLEEPING && w.stable < 2) return;
    if (topFace(q).alignment < 0.965) this.releaseCocked(body);
    else body.sleep();
  }
  step() {
    if (!this.rolling) return null;
    this.world.step(DT);
    this.elapsed += DT;
    // Rolling resistance acts while touching the floor. Surface and radius both matter.
    for (const b of this.bodies) {
      if (b.sleepState === Body.SLEEPING) continue;
      const grounded = this.world.contacts.some(
        (c) =>
          (c.bi === b && c.bj.kind === "floor") ||
          (c.bj === b && c.bi.kind === "floor"),
      );
      if (grounded) {
        const drag =
          SURFACES[this.options.surface].loss *
          (1.18 - EDGES[this.options.shape].radius * 2.3);
        b.angularVelocity.scale(Math.exp(-drag * DT * 4), b.angularVelocity);
      }
    }
    this.sampleClock += DT;
    if (this.sampleClock >= 0.22) {
      this.sampleClock = 0;
      this.bodies.forEach((b) => this.checkRest(b));
    }
    const calm = this.bodies.every(
      (b) =>
        b.sleepState === Body.SLEEPING ||
        (b.velocity.lengthSquared() < 0.028 &&
          b.angularVelocity.lengthSquared() < 0.04),
    );
    this.quiet = calm ? this.quiet + DT : 0;
    if (this.quiet < 0.28 || this.elapsed < 0.4) return null;
    const tops = this.bodies.map((b) => topFace(b.quaternion));
    const cocked = this.bodies.filter((b, i) => tops[i].alignment < 0.965);
    if (cocked.length) {
      cocked.forEach((b) => this.releaseCocked(b));
      this.quiet = 0;
      return null;
    }
    this.bodies.forEach((b) => b.sleep());
    this.rolling = false;
    return tops.map((top) => top.value);
  }
}
