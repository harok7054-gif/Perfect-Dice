// The tapered cup has a solid bottom and a mouth guard used only during shaking.
import { Body, Cylinder, ConvexPolyhedron, Material, Vec3 } from "cannon-es";
import { DT, clamp, contactPair } from "./config.js";
import { YACHT_CUP_SCALE as S } from "./yacht-geometry.js";

const axis = new Vec3(0, 0, 1);
const segments = 16;
export const cupFloor = -1.29 * S;
export const cupMouth = 0.792 * S;
const bottomRadius = 0.595 * S;

function wallPiece(a, b) {
  const points = [];
  for (const [radius, y] of [
    [bottomRadius, cupFloor - 0.03],
    [cupMouth, 0],
    [cupMouth + 0.095 * S, 0],
    [bottomRadius + 0.095 * S, cupFloor - 0.03],
  ]) {
    for (const angle of [a, b])
      points.push(
        new Vec3(radius * Math.cos(angle), y, radius * Math.sin(angle)),
      );
  }
  const offset = new Vec3();
  for (const p of points) offset.vadd(p, offset);
  offset.scale(1 / points.length, offset);
  const vertices = points.map((p) => p.vsub(offset));
  const faces = [
    [0, 1, 3, 2],
    [2, 3, 5, 4],
    [4, 5, 7, 6],
    [6, 7, 1, 0],
    [0, 2, 4, 6],
    [1, 7, 5, 3],
  ];
  for (const f of faces) {
    const [p, q, r] = f.map((i) => vertices[i]);
    if (q.vsub(p).cross(r.vsub(p)).dot(p) < 0) f.reverse();
  }
  return { shape: new ConvexPolyhedron({ vertices, faces }), offset };
}

export function makeCupBody(table) {
  const material = new Material("cup lining");
  const pair = table.addPair(table.dieMaterial, material);
  const lining = contactPair(table.options.material, "leather");
  pair.friction = lining.friction * 0.66;
  pair.restitution = lining.restitution * 0.62;
  const body = new Body({
    type: Body.KINEMATIC,
    material,
    collisionFilterGroup: 2,
    collisionFilterMask: 1,
    allowSleep: false,
  });
  body.kind = "cup";
  const thickness = 0.16 * S;
  const r = bottomRadius + 0.09 * S;
  body.addShape(
    new Cylinder(r, r, thickness, segments),
    new Vec3(0, cupFloor - thickness / 2, 0),
  );
  for (let i = 0; i < segments; i++) {
    const piece = wallPiece(
      (2 * Math.PI * i) / segments,
      (2 * Math.PI * (i + 1)) / segments,
    );
    body.addShape(piece.shape, piece.offset);
  }
  body.mouthGuard = new Cylinder(cupMouth + 0.12, cupMouth + 0.12, 0.16, segments);
  // The handler moves this rigid body; interior contacts transfer its velocity to the dice.
  return body;
}

export function coverCup(body, covered) {
  if (body.shapes.includes(body.mouthGuard) === covered) return;
  if (covered) body.addShape(body.mouthGuard, new Vec3(0, 0.08, 0));
  else body.removeShape(body.mouthGuard);
}

export function keepInShakingCup(cup, die, local) {
  cup.pointToLocalFrame(die.position, local);
  const height = clamp((local.y - cupFloor) / -cupFloor, 0, 1);
  const radius = bottomRadius + (cupMouth - bottomRadius) * height;
  const radial = Math.hypot(local.x, local.z);
  if (local.y <= -die.boundingRadius && local.y >= cupFloor && radial < radius)
    return;
  // Only a high-speed step reaching the mouth or crossing the lining needs
  // correction. Preserve the die's spin and its motion relative to the cup.
  local.y = clamp(local.y, cupFloor + die.side / 2, -die.boundingRadius);
  if (radial >= radius) {
    const scale = (radius - die.boundingRadius) / radial;
    local.x *= scale;
    local.z *= scale;
  }
  const target = cup.pointToWorldFrame(local);
  const outward = die.position.vsub(target);
  if (outward.normalize() === 0) return;
  const cupVelocity = new Vec3();
  cup.getVelocityAtWorldPoint(target, cupVelocity);
  const speed = die.velocity.vsub(cupVelocity).dot(outward);
  if (speed > 0) die.velocity.addScaledVector(-speed, outward, die.velocity);
  die.position.copy(target);
  die.aabbNeedsUpdate = true;
}

export function placeCup(body, pose) {
  body.position.set(pose.x, pose.y, pose.z);
  body.quaternion.setFromAxisAngle(axis, pose.tilt);
  body.velocity.setZero();
  body.angularVelocity.setZero();
  body.aabbNeedsUpdate = true;
}
export function driveCup(body, from, to) {
  placeCup(body, from);
  body.velocity.set(
    (to.x - from.x) / DT,
    (to.y - from.y) / DT,
    (to.z - from.z) / DT,
  );
  body.angularVelocity.z = (to.tilt - from.tilt) / DT;
}
