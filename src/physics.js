import {
  GSSolver,
  World,
  Body,
  Vec3,
  Quaternion,
  ConvexPolyhedron,
  Plane,
  Material,
  ContactMaterial,
} from "cannon-es";
import {
  EDGES,
  RIM_PROFILE,
  dieSide,
  TRAY,
  SURFACES,
  FACES,
  GRAVITY,
  DT,
  MAX_LIFT,
  SELF_CONTACT,
  clamp,
  footprint,
  insideTray,
  dieMass,
  contactPair,
} from "./config.js";

import { yachtFootprint, insideYacht } from "./yacht-geometry.js";
import { defaultHeight } from "./throw-input.js";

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
function roundedHull(shape, side) {
  const key = shape + "/" + side;
  if (hulls.has(key)) return hulls.get(key);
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
      vertices.push(new Vec3(...p).scale(side));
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
  hulls.set(key, hull);
  return hull;
}

// Center each static convex piece before orienting its faces. Neighbouring rim
// segments share their exact end plane, including the four diagonal corners.
function staticConvex(points, faces, material, kind) {
  const center = new Vec3();
  for (const p of points) center.vadd(p, center);
  center.scale(1 / points.length, center);
  const vertices = points.map((p) => p.vsub(center));
  for (const face of faces) {
    const [a, b, c] = face.map((i) => vertices[i]);
    if (b.vsub(a).cross(c.vsub(a)).dot(a) < 0) face.reverse();
  }
  const body = new Body({
    material,
    position: center,
    shape: new ConvexPolyhedron({ vertices, faces }),
  });
  body.kind = kind;
  return body;
}

function prism(pointsA, pointsB, material, kind) {
  const n = pointsA.length;
  const first = Array.from({ length: n }, (_, i) => i);
  const faces = [
    first.slice(),
    first.map((i) => n + i),
    ...first.map((i) => {
      const j = (i + 1) % n;
      return [i, j, j + n, i + n];
    }),
  ];
  return staticConvex([...pointsA, ...pointsB], faces, material, kind);
}

const yachtWalls = yachtFootprint().map(([x, z], i, outline) => {
  const [u, v] = outline[(i + 1) % outline.length];
  const outward = new Vec3(v - z, 0, x - u);
  outward.normalize();
  return { x, z, outward, limit: x * outward.x + z * outward.z };
});

function addYachtWell(world, floorMaterial, railMaterial) {
  const floor = new Body({ material: floorMaterial, shape: new Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floor.kind = "floor";
  world.addBody(floor);

  // Each edge of the visible well continues as an inward-facing collision
  // plane above the rail. A high throw can rebound but cannot land on the lip.
  for (const { x, z, outward } of yachtWalls) {
    const wall = new Body({
      material: railMaterial,
      shape: new Plane(),
      position: new Vec3(x, 0, z),
      collisionFilterMask: 1, // The animated cup can enter and leave the table.
    });
    wall.quaternion.setFromVectors(Vec3.UNIT_Z, outward.negate());
    wall.kind = "wall";
    world.addBody(wall);
  }
}

function containFastYachtDie(body, restitution) {
  // A discrete step can cross a wall before the solver sees a contact.
  // Move the entire die back inside all edges and reflect its outward speed.
  const p = body.position;
  const hit = yachtWalls.find(({ outward, limit }) => p.dot(outward) > limit);
  if (!hit) return;
  let scale = 1;
  for (const { outward, limit } of yachtWalls) {
    const distance = p.dot(outward);
    if (distance > 0)
      scale = Math.min(scale, (limit - body.boundingRadius) / distance);
  }
  p.x *= scale;
  p.z *= scale;
  const speed = body.velocity.dot(hit.outward);
  if (speed > 0)
    body.velocity.addScaledVector(
      -(1 + restitution) * speed,
      hit.outward,
      body.velocity,
    );
  body.aabbNeedsUpdate = true;
}

function addTray(world, floorMaterial, railMaterial) {
  const floor = footprint(0.001);
  const layer = (y) => floor.map(([x, z]) => new Vec3(x, y, z));
  world.addBody(prism(layer(TRAY.base), layer(0), floorMaterial, "floor"));
  const profile = [
    [0, TRAY.base],
    [0, 0.005],
    ...RIM_PROFILE.slice(2, 10),
    [TRAY.outer, TRAY.base],
  ];
  const rings = profile.map(([offset, y]) =>
    footprint(offset).map(([x, z]) => new Vec3(x, y, z)),
  );
  for (let i = 0; i < floor.length; i++) {
    world.addBody(
      prism(
        rings.map((r) => r[i]),
        rings.map((r) => r[(i + 1) % floor.length]),
        railMaterial,
        "wall",
      ),
    );
  }
  const desk = new Body({
    material: railMaterial,
    shape: new Plane(),
    position: new Vec3(0, TRAY.base - 0.005, 0),
  });
  desk.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  desk.kind = "desk";
  world.addBody(desk);
}

export function makeLaunch(lift, random = Math.random) {
  const height = clamp(lift, 0.18, MAX_LIFT);
  return {
    height,
    vy: Math.sqrt(2 * GRAVITY * height),
    spin: (11.5 + random() * 12.5) * (0.94 + height * 0.045),
  };
}

// Apply restitution to impacts. Persistent, low-speed contacts should support
// the die's weight without repeatedly injecting rebound energy.
class ImpactSolver extends GSSolver {
  solve(dt, world) {
    for (const contact of world.contacts) {
      const speed = Math.abs(contact.getImpactVelocityAlongNormal());
      if (speed < 1.15) {
        contact.restitution = 0;
        continue;
      }
      const die =
        contact.bi.kind === "floor"
          ? contact.bj
          : contact.bj.kind === "floor"
            ? contact.bi
            : null;
      // The face-on coefficient is retained for flat drops. A fast edge
      // contact dissipates more energy in this rigid-body approximation.
      if (die?.kind === "dice" && speed > 4) {
        const face = topFace(die.quaternion).alignment;
        const tilt = clamp((0.992 - face) / 0.13, 0, 1);
        contact.restitution *= 1 - 0.6 * tilt * clamp((speed - 4) / 7, 0, 1);
      }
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
    const buildTray = options.trayStyle === "yacht" ? addYachtWell : addTray;
    buildTray(this.world, this.floorMaterial, this.railMaterial);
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
    if (options.trayStyle === "yacht") {
      this.floorPair.restitution *= 0.45;
      this.dicePair.restitution *= 0.50;
      this.dicePair.friction *= 0.45;
      this.railPair.friction *= 0.28;
    } else this.railPair.restitution *= 0.65;
    this.bodies.forEach((body) => this.world.removeBody(body));
    this.rolling = false;
    this.invalidReason = null;
    this.elapsed = 0;
    this.quiet = 0;
    this.sampleClock = 0;
    const side = options.side ?? dieSide(count);
    const placements =
      count === 5
        ? [
            [-0.05, -0.88, 1, 0.13],
            [1.05, -1.03, 2, -0.22],
            [2.12, -0.68, 3, 0.18],
            [0.45, 0.52, 4, -0.26],
            [1.71, 0.57, 5, 0.16],
          ]
        : count === 1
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
        mass: dieMass(material, shape, side),
        material: this.dieMaterial,
        shape: roundedHull(shape, side),
        position: new Vec3(x, side / 2 + 0.001, z),
        allowSleep: true,
        sleepSpeedLimit: 0.17,
        sleepTimeLimit: 0.38,
        linearDamping: 0.025,
        angularDamping: 0.045,
      });
      body.kind = "dice";
      body.side = side;
      body.startX = x;
      body.startZ = z;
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
        if (evt.body.kind === "desk") {
          this.invalidReason = "out";
          body.leftTray = true;
        }
        const speed = Math.abs(evt.contact.getImpactVelocityAlongNormal());
        if (speed > 0.38)
          this.onImpact({
            material,
            surface:
              evt.body.kind === "cup"
                ? "leather"
                : ["wall", "desk"].includes(evt.body.kind)
                  ? "wood"
                  : surface,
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
  launch({ index = null, height, held = 0, x = 0, z = 0 } = {}) {
    if (this.rolling) return false;
    if (this.invalidReason) {
      this.reset(this.options);
      index = null;
      held = 0;
    }
    height = clamp(height ?? defaultHeight(this.random), 0.18, MAX_LIFT);
    held = clamp(held, 0, height - 0.18);
    this.beginRoll();
    this.bodies.forEach((body, i) => {
      if (index !== null && i !== index) return;
      body.position.y += held;
      this.toss(body, height - held, held, x, z);
    });
    return true;
  }
  beginRoll() {
    this.rolling = true;
    this.invalidReason = null;
    this.elapsed = 0;
    this.quiet = 0;
    this.sampleClock = 0;
  }
  toss(body, lift, held, x, z) {
    const r = this.random,
      a = r() * Math.PI * 2,
      { vy, spin } = makeLaunch(lift, r);
    const angle = r() * Math.PI * 2,
      yAxis = r() * 1.64 - 0.82,
      radius = Math.sqrt(1 - yAxis * yAxis);
    body.wakeUp();
    body.watch.stable = 0;
    body.position.y += 0.035;
    const inertia = clamp((0.0037 / body.mass) ** 0.17, 0.75, 1.08);
    const flight = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * held)) / GRAVITY;
    const swipe = Math.hypot(x, z);
    const spinRate =
      (spin * inertia) / (1 + 0.22 * held + 0.32 * this.floorPair.restitution);
    const wx = Math.cos(angle) * radius * spinRate;
    const wz = Math.sin(angle) * radius * spinRate;
    const wander = 0.24 + r() * 0.53;
    // A short swipe responds quickly. Long swipes approach a comfortable
    // landing distance; a deliberate flick at the lip can still escape.
    const travel = (1 - Math.exp(-0.8 * swipe)) * 1.38;
    const reach = swipe ? travel / swipe : 0;
    const outward = swipe
      ? Math.max(
          0,
          (x * body.position.x + z * body.position.z) /
            (swipe * (Math.hypot(body.position.x, body.position.z) || 1)),
        )
      : 0;
    const nearRim = Math.max(
      Math.abs(body.position.x) / TRAY.x,
      Math.abs(body.position.z) / TRAY.z,
    );
    const edgeFlick =
      clamp((nearRim - 0.65) / 0.2, 0, 1) *
      clamp((swipe - 4.0) / 2, 0, 1) *
      outward;
    const centerPull = 0.86 * (1 - edgeFlick);
    const tx =
      body.position.x +
      (body.startX * 0.84 - body.position.x) * centerPull +
      Math.cos(a) * wander +
      x * (reach + edgeFlick * 0.37);
    const tz =
      body.position.z +
      (body.startZ * 0.84 - body.position.z) * centerPull +
      Math.sin(a) * wander +
      z * (reach + edgeFlick * 0.37);
    const inset = 1.1 + 0.27 * body.side;
    const excess = Math.max(
      1,
      Math.abs(tx) / (TRAY.x - inset),
      Math.abs(tz) / (TRAY.z - inset),
      (Math.abs(tx) + Math.abs(tz)) /
        (TRAY.x + TRAY.z - TRAY.cut - Math.SQRT2 * inset),
    );
    const keep = 1 - (1 - 1 / excess) * 0.92 * (1 - edgeFlick);
    // Allow space for the roll after impact, with extra runway on hard floors.
    // Rotation at the lowest point can transfer to lateral motion on contact.
    const reboundTime = (0.15 + this.floorPair.restitution) * flight;
    const rollDrift = body.side * 0.2 * reboundTime * (1 - edgeFlick);
    const duration = flight + reboundTime * (1 - edgeFlick);
    const vx = (tx * keep - body.position.x + wz * rollDrift) / duration;
    const vz = (tz * keep - body.position.z - wx * rollDrift) / duration;
    const speedLimit = Math.min(1, 4.6 / (Math.hypot(vx, vz) || 1));
    body.velocity.set(vx * speedLimit, vy, vz * speedLimit);
    body.angularVelocity.set(wx, yAxis * spinRate, wz);
    body.aabbNeedsUpdate = true;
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
    if (w.stable >= 2 && body.sleepState !== Body.SLEEPING) body.sleep();
  }
  step(allowSettle = true) {
    if (!this.rolling) return null;
    this.world.step(DT);
    this.elapsed += DT;
    // Rolling resistance acts while touching the floor. Surface and radius both matter.
    for (const b of this.bodies) {
      if (b.sleepState === Body.SLEEPING) continue;
      if (this.options.trayStyle === "yacht" && b.world === this.world)
        containFastYachtDie(b, this.railPair.restitution);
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
    if (!allowSettle) return null;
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
    if (
      !this.invalidReason &&
      this.bodies.some(
        (body, i) =>
          tops[i].alignment < 0.965 ||
          !(this.options.trayStyle === "yacht" ? insideYacht : insideTray)(
            body.position.x,
            body.position.z,
          ),
      )
    ) {
      this.invalidReason = "cocked";
    }
    this.bodies.forEach((b) => b.sleep());
    this.rolling = false;
    return this.invalidReason ? null : tops.map((top) => top.value);
  }
}
