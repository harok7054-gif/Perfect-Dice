// A shared ground projection for the WebGL and Canvas renderers.
import { Quaternion, Vector3 } from "three";
import { TRAY, insideTray } from "./config.js";

export const KEY_LIGHT = [-3.7, 9, 4.1];
export const MASK_SPAN = 3.9; // In die widths, including the penumbra.
export function shadowCenter(p, groundY, light = KEY_LIGHT) {
  const h = (p.y - groundY) / light[1];
  return { x: p.x - light[0] * h, z: p.z - light[2] * h };
}
export function shadowState(
  p,
  side,
  clear,
  scale = { x: 1, y: 1, z: 1 },
  receiverY,
) {
  const groundY =
    receiverY ??
    (insideTray(p.x / scale.x, p.z / scale.z, TRAY.outer)
      ? 0
      : TRAY.base * scale.y);
  const gap = Math.max(0, (p.y - groundY) / side - 0.5);
  return {
    groundY,
    gap,
    span: side * MASK_SPAN,
    opacity: (clear ? 0.8 : 0.93) / (1 + 0.125 * gap),
    contactSpan: side * (1.5 + Math.min(0.5, gap * 0.28)),
    contactOpacity: 0.82 * Math.exp(-2.7 * gap),
  };
}
const turn = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
export function projectedOutline(q, radius, light = KEY_LIGHT) {
  const points = [];
  const half = 0.5 - radius;
  for (const x of [-half, half])
    for (const y of [-half, half])
      for (const z of [-half, half]) {
        points.push(
          shadowCenter(new Vector3(x, y, z).applyQuaternion(q), 0, light),
        );
      }
  points.sort((a, b) => a.x - b.x || a.z - b.z);
  function chain(points) {
    const hull = [];
    for (const p of points) {
      while (
        hull.length >= 2 &&
        turn(hull[hull.length - 2], hull[hull.length - 1], p) <= 1e-9
      )
        hull.pop();
      hull.push(p);
    }
    hull.pop();
    return hull;
  }
  return [...chain(points), ...chain(points.reverse())];
}

export class ShadowMask {
  constructor(light = KEY_LIGHT, penumbra = 0.055) {
    this.light = light;
    this.penumbra = penumbra;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = 112;
    this.ctx = this.canvas.getContext("2d");
    this.lastQ = new Quaternion(0, 0, 0, 0);
  }
  update(q, radius, gap) {
    const blur = Math.min(
      0.65,
      this.penumbra + (Math.round(gap * 16) / 16) * 0.105,
    );
    if (
      Math.abs(this.lastQ.dot(q)) > 0.99998 &&
      this.blur === blur &&
      this.radius === radius
    )
      return false;
    this.lastQ.copy(q);
    this.blur = blur;
    this.radius = radius;
    const points = projectedOutline(q, radius, this.light);
    const ctx = this.ctx,
      n = this.canvas.width,
      k = n / MASK_SPAN;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, n, n);
    const path = new Path2D();
    // Offset the projected cube core with circular arcs for its rounded corners.
    const normals = points.map((p, i) => {
      const next = points[(i + 1) % points.length];
      return Math.atan2(p.x - next.x, next.z - p.z);
    });
    points.forEach((p, i) => {
      const before = normals[(i + points.length - 1) % points.length];
      path.arc(p.x, p.z, radius, before, normals[i]);
    });
    path.closePath();
    ctx.fillStyle = "rgb(10,23,24)";
    // Nested translucent silhouettes soften the edge as the die rises.
    for (let i = 9; i >= 0; i--) {
      const scale = k * (1 + blur * ((2 * i) / 9 - 1));
      ctx.setTransform(scale, 0, 0, scale, n / 2, n / 2);
      ctx.globalAlpha = 0.19;
      ctx.fill(path);
    }
    return true;
  }
}
