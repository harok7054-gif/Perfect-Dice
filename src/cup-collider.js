// Open tapered cup: one bottom disk and a ring of convex wall sections.
// Both openings and wall normals are actual collision geometry in the dice world.
import { Body, Cylinder, ConvexPolyhedron, Material, Vec3 } from "cannon-es";
import { DT, contactPair } from "./config.js";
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
  // The handler moves this rigid body; interior contacts transfer its velocity to the dice.
  return body;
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
