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
import { KEY_LIGHT, shadowCenter } from "./shadows.js";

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
  heel: { color: "#322a29", roughness: 0.4, rgb: [48, 39, 37] },
  leather: { color: "#62483e", roughness: 0.5, rgb: [76, 56, 49] },
  collar: { color: "#4c3731", roughness: 0.42, rgb: [66, 47, 40] },
  welt: { color: "#725143", roughness: 0.34, rgb: [96, 67, 53] },
  lining: { color: "#4c272a", roughness: 0.95, rgb: [65, 32, 38] },
  footbed: { color: "#2e1b20", roughness: 1, rgb: [43, 24, 30] },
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
    if (finish === "leather") material.map = surfaceTexture("cup-hide");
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
      color: "#b39477",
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

// Height in the orthographic camera's screen-up direction. Include the rim
// width after tilting so a close mobile view also frames a full cup.
export function cupScreenTop(pose, angle, pitch) {
  const x = -Math.sin(angle) * Math.sin(pitch),
    y = Math.cos(pitch),
    z = -Math.cos(angle) * Math.sin(pitch);
  const c = Math.cos(pose.tilt),
    s = Math.sin(pose.tilt);
  const radial = Math.hypot(x * c + y * s, z);
  const axis = y * c - x * s;
  return (
    x * pose.x +
    y * (pose.y - 0.09) +
    z * pose.z +
    (pose.scale ?? 1) *
      Math.max(0.89 * radial + 0.013 * axis, 0.65 * radial - 1.45 * axis)
  );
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

const litFrom = new Vector3(...KEY_LIGHT).normalize();
const zAxis = new Vector3(0, 0, 1);

export class CanvasCup {
  constructor() {
    this.sprite = document.createElement("canvas");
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
          color: "#b39477",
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
    const center = worldPoint(
      new Vector3(0, -0.75, 0),
      pose,
      Math.cos(pose.tilt),
      Math.sin(pose.tilt),
    );
    const p = shadowCenter(center, 0);
    const radius = (pose.scale ?? 1) * 1.38;
    const org = table.xyz(p.x - radius, 0, p.z - radius);
    const u = table.xyz(p.x + radius, 0, p.z - radius),
      v = table.xyz(p.x - radius, 0, p.z + radius);
    const ctx = table.ctx;
    ctx.save();
    table.path(table.trayFloor);
    ctx.clip();
    if (table.frontMask) ctx.clip(table.frontMask, "evenodd");
    ctx.transform(
      u[0] - org[0],
      u[1] - org[1],
      v[0] - org[0],
      v[1] - org[1],
      org[0],
      org[1],
    );
    const grad = ctx.createRadialGradient(0.5, 0.5, 0.015, 0.5, 0.5, 0.5);
    grad.addColorStop(0, "rgba(34,12,18,.54)");
    grad.addColorStop(0.46, "rgba(34,12,18,.34)");
    grad.addColorStop(1, "rgba(34,12,18,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  }
}
