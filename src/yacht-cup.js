// Rotational cross-section in scene units. The origin is the center of the
// open mouth; the inner lining and the sole meet below the rolled leather lip.
import {
  BufferGeometry,
  Group,
  LatheGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Vector2,
  Vector3,
} from "three";
import { surfaceTexture } from "./model.js";
import { shadowCenter } from "./shadows.js";
import { YACHT_KEY_LIGHT } from "./yacht-table-model.js";

const parts = [
  {
    finish: "heel",
    rings: [
      [0, -1.45],
      [0.52, -1.45],
      [0.596, -1.438],
      [0.63, -1.412],
      [0.648, -1.345],
    ],
  },
  {
    finish: "leather",
    rings: [
      [0.648, -1.345],
      [0.67, -1.23],
      [0.723, -0.9],
      [0.777, -0.54],
      [0.84, -0.17],
    ],
  },
  {
    finish: "collar",
    rings: [
      [0.84, -0.17],
      [0.853, -0.159],
      [0.857, -0.14],
      [0.866, -0.085],
    ],
  },
  {
    finish: "welt",
    rings: [
      [0.866, -0.085],
      [0.881, -0.061],
      [0.888, -0.031],
      [0.879, -0.007],
      [0.857, 0.009],
      [0.816, 0.013],
      [0.793, -0.002],
      [0.786, -0.027],
    ],
  },
  {
    finish: "lining",
    rings: [
      [0.786, -0.027],
      [0.764, -0.13],
      [0.714, -0.48],
      [0.609, -1.18],
    ],
  },
  {
    finish: "footbed",
    rings: [
      [0.609, -1.18],
      [0.592, -1.257],
      [0.54, -1.289],
      [0, -1.29],
    ],
  },
];
const finishes = {
  heel: { color: "#242426", roughness: 0.53, rgb: [40, 39, 42] },
  leather: { color: "#515053", roughness: 0.62, rgb: [54, 53, 56] },
  collar: { color: "#393639", roughness: 0.5, rgb: [57, 53, 56] },
  welt: { color: "#4b4848", roughness: 0.47, rgb: [70, 66, 65] },
  lining: { color: "#d53b3b", roughness: 0.95, rgb: [200, 47, 48] },
  footbed: { color: "#af2a32", roughness: 1, rgb: [163, 38, 46] },
};
const segments = 42;
const circle = Math.PI * 2;
function localPoint(radius, y, phi) {
  return new Vector3(radius * Math.sin(phi), y, radius * Math.cos(phi));
}

// Each stitch is a short piece of thread on the sloped wrap, with a small
// diagonal rise so it remains legible in both graphics paths.
const thread = [];
for (const [radius, y, count] of [
  [0.842, -0.194, 54],
  [0.655, -1.329, 45],
]) {
  for (let i = 0; i < count; i++) {
    const a = (circle * i) / count;
    thread.push([
      localPoint(radius, y, a),
      localPoint(radius + 0.0014, y + 0.008, a + (circle * 0.5) / count),
    ]);
  }
}

export function createYachtCup() {
  const group = new Group();
  for (const { finish, rings } of parts) {
    const { color, roughness } = finishes[finish];
    const material = new MeshStandardMaterial({
      color,
      roughness,
      envMapIntensity: 0.47,
    });
    if (finish === "leather") {
      material.map = material.bumpMap = surfaceTexture("cup-hide");
      material.map.repeat.set(3, 1.25);
      material.bumpScale = 0.018;
    } else if (finish === "lining" || finish === "footbed") {
      material.bumpMap = surfaceTexture("yacht-felt");
      material.bumpScale = 0.008;
    }
    const geometry = new LatheGeometry(
      rings.map(([r, y]) => new Vector2(r, y)),
      segments,
    );
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const stitching = new LineSegments(
    new BufferGeometry().setFromPoints(thread.flat()),
    new LineBasicMaterial({
      color: "#9e544d",
      transparent: true,
      opacity: 0.79,
    }),
  );
  group.add(stitching);
  return group;
}

function worldPoint(local, pose, c, s) {
  const k = pose.scale ?? 1;
  return new Vector3(
    pose.x + k * (local.x * c - local.y * s),
    pose.y + k * (local.x * s + local.y * c),
    pose.z + k * local.z,
  );
}

export function cupDepth(table, pose) {
  const mid = worldPoint(
    new Vector3(0, -0.72, 0),
    pose,
    Math.cos(pose.tilt),
    Math.sin(pose.tilt),
  );
  return table.point(mid)[2];
}

let panels;
function cupPanels() {
  if (panels) return panels;
  panels = [];
  for (const { finish, rings } of parts) {
    for (let j = 0; j < rings.length - 1; j++) {
      const [r0, y0] = rings[j],
        [r1, y1] = rings[j + 1];
      for (let i = 0; i < segments; i++) {
        const a = (i * circle) / segments,
          b = ((i + 1) * circle) / segments;
        const normal = localPoint(y1 - y0, r0 - r1, (a + b) / 2).normalize();
        panels.push({
          finish,
          normal,
          points: [
            localPoint(r0, y0, a),
            localPoint(r0, y0, b),
            localPoint(r1, y1, b),
            localPoint(r1, y1, a),
          ],
        });
      }
    }
  }
  return panels;
}

const litFrom = new Vector3(...YACHT_KEY_LIGHT).normalize();
const zAxis = new Vector3(0, 0, 1);
// Intersections with the cone sections of the lining and the flat padded sole.
const innerSections = parts
  .filter((p) => p.finish === "lining" || p.finish === "footbed")
  .flatMap(({ rings }) =>
    rings.slice(1).map(([r1, y1], i) => {
      const [r0, y0] = rings[i];
      return { r: r0, y: y0, lo: y1, slope: (r1 - r0) / (y1 - y0) };
    }),
  )
  .filter((section) => section.y - section.lo > 0.008);
function innerHit(p, d) {
  let nearest = Infinity;
  if (d.y < 0) {
    const t = (-1.29 - p.y) / d.y;
    if (t >= 0 && Math.hypot(p.x + t * d.x, p.z + t * d.z) < 0.543) nearest = t;
  }
  for (const { r, y, lo, slope } of innerSections) {
    const R = r + slope * (p.y - y),
      v = slope * d.y;
    const a = d.x * d.x + d.z * d.z - v * v;
    const b = 2 * (p.x * d.x + p.z * d.z - R * v);
    const c = p.x * p.x + p.z * p.z - R * R;
    const det = b * b - 4 * a * c;
    if (det < 0) continue;
    const roots =
      Math.abs(a) < 1e-10
        ? [-c / b]
        : [(-b - Math.sqrt(det)) / (2 * a), (-b + Math.sqrt(det)) / (2 * a)];
    for (const t of roots) {
      const h = p.y + t * d.y;
      if (t >= 0 && t < nearest && h >= lo - 0.0001 && h <= y + 0.0001)
        nearest = t;
    }
  }
  return Number.isFinite(nearest)
    ? p.clone().addScaledVector(d, nearest)
    : null;
}
// Both support rings project a convex shadow on a horizontal receiver.
function hull(points) {
  const sorted = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function chain(sequence) {
    const result = [];
    for (const c of sequence) {
      while (result.length > 1) {
        const a = result[result.length - 2],
          b = result[result.length - 1];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0)
          break;
        result.pop();
      }
      result.push(c);
    }
    result.pop();
    return result;
  }
  return [...chain(sorted), ...chain(sorted.reverse())];
}

export class CanvasCup {
  constructor() {
    this.sprite = document.createElement("canvas");
  }
  // An enclosed die can only be seen along rays through the open mouth.
  // Clip its actual moving mesh sprite to the projected opening after painting
  // the felt lining; the outer wrap and rolled lip stay in front of the dice.
  clipOpening(table, pose) {
    const c = Math.cos(pose.tilt),
      s = Math.sin(pose.tilt);
    const dir = table.camera.getWorldDirection(new Vector3()).negate();
    if (dir.y * c - dir.x * s < 0.002) return false;
    const lip = Array.from({ length: segments }, (_, i) =>
      table.point(
        worldPoint(
          localPoint(0.784, -0.018, (circle * i) / segments),
          pose,
          c,
          s,
        ),
      ),
    );
    table.path(lip);
    table.ctx.clip();
    return true;
  }
  contentsShadow(table, pose, item, clear) {
    const { body, p } = item,
      ctx = table.ctx;
    const c = Math.cos(pose.tilt),
      s = Math.sin(pose.tilt);
    const dir = litFrom.clone().negate().applyAxisAngle(zAxis, -pose.tilt);
    const scale = pose.scale ?? 1;
    const mid = new Vector3(p.x - pose.x, p.y - pose.y, p.z - pose.z)
      .applyAxisAngle(zAxis, -pose.tilt)
      .divideScalar(scale);
    const half = (body.side * 0.46) / scale;
    const points = [];
    for (const x of [-half, half])
      for (const y of [-half, half])
        for (const z of [-half, half]) {
          const v = new Vector3(x, y, z)
            .applyQuaternion(body.quaternion)
            .applyAxisAngle(zAxis, -pose.tilt)
            .add(mid);
          const hit = innerHit(v, dir);
          if (hit) points.push(table.point(worldPoint(hit, pose, c, s)));
        }
    if (points.length < 3) return;
    ctx.save();
    ctx.shadowColor = "rgba(38,9,13,.25)";
    ctx.shadowBlur =
      (0.05 * table.w) / (table.camera.right - table.camera.left);
    table.poly(hull(points), clear ? "rgba(50,9,16,.17)" : "rgba(41,6,12,.31)");
    ctx.restore();
  }
  // The painter's ordering places the cup between the near and far dice.
  // Rotation changes the picture. A translation of the orthographic view or
  // of the cup can reuse the same raster.
  draw(table, pose) {
    const dir = table.camera.getWorldDirection(new Vector3()).negate();
    const k = pose.scale ?? 1;
    const scale = table.w / (table.camera.right - table.camera.left);
    const key = [dir.x, dir.y, dir.z, pose.tilt, k, scale, table.ratio].join(
      "/",
    );
    const origin = table.xyz(pose.x, pose.y, pose.z);
    if (key !== this.key) {
      this.key = key;
      const reach = Math.ceil(1.9 * k * scale) + 3;
      const px = Math.ceil(reach * 2 * table.ratio);
      if (this.sprite.width !== px) this.sprite.width = this.sprite.height = px;
      const ctx = this.sprite.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      ctx.setTransform(table.ratio, 0, 0, table.ratio, px / 2, px / 2);
      const c = Math.cos(pose.tilt),
        s = Math.sin(pose.tilt);
      const project = (local) => {
        const [x, y, z] = table.point(worldPoint(local, pose, c, s));
        return [x - origin[0], y - origin[1], z];
      };
      const half = litFrom.clone().add(dir).normalize();
      const patches = [];
      for (const { finish, normal, points } of cupPanels()) {
        const n = normal.clone().applyAxisAngle(zAxis, pose.tilt);
        if (n.dot(dir) <= 0) continue;
        const pts = points.map(project);
        const light = Math.max(0, n.dot(litFrom)),
          shine = Math.max(0, n.dot(half));
        const spec = finish === "welt" ? 33 * shine ** 12 : 11 * shine ** 9;
        const lining = finish === "lining" || finish === "footbed";
        const fill = finishes[finish].rgb.map((channel) =>
          Math.round(channel * (0.62 + light * 0.53) + (lining ? 0 : spec)),
        );
        const depth = pts.reduce((sum, p) => sum + p[2], 0) / pts.length;
        patches.push({ pts, color: "rgb(" + fill.join(",") + ")", depth });
      }
      for (const pair of thread) {
        const n = new Vector3(pair[0].x, 0, pair[0].z)
          .normalize()
          .applyAxisAngle(zAxis, pose.tilt);
        if (n.dot(dir) < 0.06) continue;
        const pts = pair.map(project);
        patches.push({
          pts,
          color: "#92594f",
          depth: (pts[0][2] + pts[1][2]) / 2 - 0.00012,
        });
      }
      patches.sort((a, b) => b.depth - a.depth);
      ctx.lineJoin = "round";
      for (const { pts, color } of patches) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        if (pts.length > 2) {
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = 0.48;
        } else {
          ctx.lineWidth = Math.max(0.7, k * scale * 0.011);
          ctx.lineCap = "round";
        }
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      if (dir.y * c - dir.x * s > 0.025) {
        // Ambient darkening at the rolled lip gives the deep lining a clean edge.
        const o = project(localPoint(0, -0.018, 0));
        const u = project(localPoint(0.784, -0.018, Math.PI / 2));
        const v = project(localPoint(0.784, -0.018, 0));
        ctx.save();
        ctx.transform(
          u[0] - o[0],
          u[1] - o[1],
          v[0] - o[0],
          v[1] - o[1],
          o[0],
          o[1],
        );
        const shade = ctx.createRadialGradient(0.1, -0.04, 0.32, 0, 0, 1);
        shade.addColorStop(0, "rgba(49,5,10,0)");
        shade.addColorStop(0.76, "rgba(52,6,9,.07)");
        shade.addColorStop(1, "rgba(39,6,10,.38)");
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, circle);
        ctx.fill();
        ctx.restore();
      }
    }
    const span = this.sprite.width / table.ratio;
    table.ctx.drawImage(
      this.sprite,
      origin[0] - span / 2,
      origin[1] - span / 2,
      span,
      span,
    );
  }
  shadow(table, pose) {
    const ctx = table.ctx;
    const c = Math.cos(pose.tilt),
      s = Math.sin(pose.tilt);
    const silhouette = [];
    for (const [radius, y] of [
      [0.884, -0.026],
      [0.63, -1.407],
    ]) {
      for (let i = 0; i < 32; i++) {
        silhouette.push(
          worldPoint(localPoint(radius, y, (i * circle) / 32), pose, c, s),
        );
      }
    }
    const scale = table.w / (table.camera.right - table.camera.left);
    for (const [receiver, y, opacity] of [
      ["desk", -0.475, 0.32],
      ["lip", 0.703, 0.27],
      ["felt", 0, 0.37],
    ]) {
      const outline = hull(
        silhouette.map((p) => {
          const hit = shadowCenter(p, y, YACHT_KEY_LIGHT);
          const [x, z] = table.xyz(hit.x, y, hit.z);
          return [x, z, Math.max(0, p.y - y)];
        }),
      );
      ctx.save();
      if (receiver === "desk") {
        table.path(table.trayOutside);
        ctx.rect(-1, -1, table.w + 2, table.h + 2);
        ctx.clip("evenodd");
      } else if (receiver === "lip") {
        table.path(table.trayOutside);
        for (const [i, xy] of table.trayFloor.entries()) {
          if (i === 0) ctx.moveTo(xy[0], xy[1]);
          else ctx.lineTo(xy[0], xy[1]);
        }
        ctx.closePath();
        ctx.clip("evenodd");
      } else {
        table.path(table.trayFloor);
        ctx.clip();
      }
      const center = outline.reduce(
        (mean, p) => [
          mean[0] + p[0] / outline.length,
          mean[1] + p[1] / outline.length,
        ],
        [0, 0],
      );
      const layers = 6;
      const ink = "rgba(47,18,22," + (1 - (1 - opacity) ** (1 / layers)) + ")";
      for (let i = 0; i < layers; i++) {
        const spread = 1 - (2 * i) / (layers - 1);
        table.poly(
          outline.map(([x, z, height]) => {
            const dx = x - center[0],
              dz = z - center[1];
            const offset =
              (spread * scale * (0.026 + height * 0.038)) /
              (Math.hypot(dx, dz) || 1);
            return [x + dx * offset, z + dz * offset];
          }),
          ink,
        );
      }
      ctx.restore();
    }
  }
}
