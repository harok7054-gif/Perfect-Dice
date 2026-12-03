// Orthographic software renderer used on devices where WebGL is unavailable.
// It projects the same rigid bodies, face frames and tray dimensions as the GPU renderer.
import { Vector3, Quaternion } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { frameAxes, trayVisualScale } from "./model.js";
import {
  FACES,
  PIPS,
  EDGES,
  TRAY,
  PIP_RADIUS,
  pipStyle,
  RIM_PROFILE,
  footprint,
  insideTray,
  clamp,
} from "./config.js";
import { textureTile } from "./textures.js";

import { KEY_LIGHT, ShadowMask, shadowState, shadowCenter } from "./shadows.js";
import { CanvasCup, cupDepth } from "./yacht-cup.js";

const geometryCache = new Map();
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (c) =>
  "rgb(" + c.map((v) => Math.round(clamp(v, 0, 255))).join(",") + ")";
const color = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function edgePatches(shape) {
  if (geometryCache.has(shape)) return geometryCache.get(shape);
  const geo = new RoundedBoxGeometry(1, 1, 1, 3, EDGES[shape].radius),
    p = geo.attributes.position,
    n = geo.attributes.normal;
  const triangles = [];
  for (let i = 0; i < p.count; i += 3) {
    const points = [0, 1, 2].map((j) =>
      new Vector3().fromBufferAttribute(p, i + j),
    );
    if (
      ["x", "y", "z"].some(
        (k) =>
          points.every((v) => Math.abs(v[k] - 0.5) < 0.00001) ||
          points.every((v) => Math.abs(v[k] + 0.5) < 0.00001),
      )
    )
      continue;
    const normal = new Vector3()
      .fromBufferAttribute(n, i)
      .add(new Vector3().fromBufferAttribute(n, i + 1))
      .add(new Vector3().fromBufferAttribute(n, i + 2))
      .normalize();
    triangles.push({ points, n: normal });
  }
  geo.dispose();
  geometryCache.set(shape, triangles);
  return triangles;
}
export class CanvasTable {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.patterns = new Map();
    this.backdrop = document.createElement("canvas");
    this.sprites = new WeakMap();
    this.shadowMasks = new WeakMap();
  }
  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.ratio = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.backdrop.width = this.canvas.width;
    this.backdrop.height = this.canvas.height;
    this.boardKey = "";
  }
  point(v) {
    const p = v.clone().project(this.camera);
    return [((1 + p.x) * this.w) / 2, ((1 - p.y) * this.h) / 2, p.z];
  }
  xyz(x, y, z) {
    return this.point(new Vector3(x, y, z));
  }
  path(points) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++)
      ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
  }
  poly(points, style, line = 0) {
    this.path(points);
    const ctx = this.ctx;
    ctx.fillStyle = style;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = style;
      ctx.lineWidth = line;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }
  texture(key, points, origin, x, y) {
    const ctx = this.ctx;
    if (!this.patterns.has(key))
      this.patterns.set(key, ctx.createPattern(textureTile(key), "repeat"));
    ctx.save();
    this.path(points);
    ctx.clip();
    ctx.transform(
      (x[0] - origin[0]) / 512,
      (x[1] - origin[1]) / 512,
      (y[0] - origin[0]) / 512,
      (y[1] - origin[1]) / 512,
      origin[0],
      origin[1],
    );
    ctx.fillStyle = this.patterns.get(key);
    ctx.fillRect(-9000, -9000, 18000, 18000);
    ctx.restore();
  }
  ring(offset, y) {
    const scale = this.trayScale;
    return footprint(offset).map(([x, z]) =>
      this.xyz(x * scale.x, y * scale.y, z * scale.z),
    );
  }
  // The taller game rail occludes the lower part of a die standing near its
  // front edge. This single closed strip joins the contiguous near-facing
  // edges of the convex board, so its corners also mask correctly.
  frontRailMask() {
    const scale = this.trayScale,
      cam = this.camera.position,
      base = footprint();
    const facing = base.map(([x, z], i) => {
      const [u, v] = base[(i + 1) % base.length];
      return (v - z) * scale.z * cam.x - (u - x) * scale.x * cam.z > 1e-8;
    });
    const first = facing.findIndex((near, i) => near && !facing[(i + 7) % 8]);
    if (first < 0) return null;
    const indices = [first];
    let index = first;
    while (facing[index]) {
      index = (index + 1) % 8;
      indices.push(index);
    }
    const lip = this.ring(0.08, TRAY.wall * 0.99),
      foot = this.ring(TRAY.outer, TRAY.base);
    const strip = [
      ...indices.map((i) => lip[i]),
      ...indices.reverse().map((i) => foot[i]),
    ];
    const mask = new Path2D();
    mask.rect(-1, -1, this.w + 2, this.h + 2);
    mask.moveTo(strip[0][0], strip[0][1]);
    for (const [x, y] of strip.slice(1)) mask.lineTo(x, y);
    mask.closePath();
    return mask;
  }
  band(offset0, y0, offset1, y1, base, grainKey = null) {
    const A = this.ring(offset0, y0),
      B = this.ring(offset1, y1);
    const faces = A.map((a, i) => {
      const j = (i + 1) % 8;
      return [a, A[j], B[j], B[i]];
    }).sort((a, b) => b[0][2] + b[1][2] - (a[0][2] + a[1][2]));
    faces.forEach((points) => {
      const [a, b, c] = points;
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0)
        return;
      this.poly(points, base, 0.4);
      if (grainKey) {
        const d = points[3],
          length = Math.max(
            0.01,
            Math.hypot(...[0, 1].map((k) => b[k] - a[k])),
          ),
          worldScale = this.w / (this.camera.right - this.camera.left);
        const grain = (2.65 * worldScale) / length,
          cross =
            1.15 / Math.max(0.025, Math.hypot(offset1 - offset0, y1 - y0));
        const px = [a[0] + (b[0] - a[0]) * grain, a[1] + (b[1] - a[1]) * grain];
        const py = [a[0] + (d[0] - a[0]) * cross, a[1] + (d[1] - a[1]) * cross];
        this.texture(grainKey, points, a, px, py);
        const shade =
          0.12 +
          0.22 *
            clamp(
              (a[0] - b[0]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1) + 0.5,
              0,
              1,
            );
        const tone = grainKey === "black-ash" ? "13,17,22" : "48,24,15";
        this.poly(points, "rgba(" + tone + "," + shade + ")");
      }
    });
  }
  paintBoard(camera, options, top) {
    const ctx = this.ctx,
      w = this.w,
      h = this.h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, -top * this.ratio);
    const yacht = options.trayStyle === "yacht";
    const wood = yacht ? "black-ash" : "wood";
    const shadow = this.ring(0.24, -0.25),
      scale = w / (camera.right - camera.left);
    ctx.save();
    ctx.shadowColor = yacht ? "rgba(33,20,23,.34)" : "rgba(35,52,40,.30)";
    ctx.shadowBlur = scale * 0.31;
    ctx.shadowOffsetY = scale * 0.1;
    ctx.shadowOffsetX = scale * 0.08;
    this.poly(shadow, yacht ? "#4b4143" : "#88988a");
    ctx.restore();
    if (!yacht) {
      this.band(0.247, -0.18, 0.23, -0.23, "#51382b");
      this.band(TRAY.outer, RIM_PROFILE[9][1], 0.247, -0.18, "#7e4e30", wood);
    }
    const trayFloor = this.ring(0.006, 0.001);
    this.texture(
      yacht ? "yacht-felt" : options.surface,
      trayFloor,
      this.xyz(0, 0, 0),
      this.xyz(2.57 * this.trayScale.x, 0, 0),
      this.xyz(0, 0, 2.57 * this.trayScale.z),
    );
    const grad = ctx.createLinearGradient(
      w * 0.25,
      h * 0.09,
      w * 0.8,
      h * 0.86,
    );
    grad.addColorStop(0, yacht ? "rgba(65,9,25,.21)" : "rgba(7,34,28,.19)");
    grad.addColorStop(0.54, "rgba(255,255,236,.065)");
    grad.addColorStop(1, yacht ? "rgba(53,9,19,.12)" : "rgba(12,25,20,.07)");
    this.poly(trayFloor, grad);
    if (["felt", "leather"].includes(options.surface)) {
      ctx.save();
      this.path(this.ring(-0.108, 0.008));
      ctx.setLineDash([scale * 0.039, scale * 0.045]);
      ctx.strokeStyle = yacht
        ? "rgba(237,161,141,.55)"
        : "rgba(219,207,166,.55)";
      ctx.lineWidth = Math.max(0.6, scale * 0.012);
      ctx.stroke();
      ctx.restore();
    }
    const bandColors = yacht
      ? [
          "#202025",
          "#232326",
          "#414045",
          "#505055",
          "#4c4b4d",
          "#787479",
          "#414043",
          "#353337",
          "#29282c",
          "#37363a",
          "#302f33",
          "#29282d",
          "#222125",
        ]
      : [
          "#75533a",
          "#75533a",
          "#94704c",
          "#aa7e52",
          "#ab825a",
          "#be9f6a",
          "#a07850",
          "#9c6c45",
          "#916741",
        ];
    for (let k = 1; k <= bandColors.length; k++) {
      const [inner, y0] = RIM_PROFILE[k - 1],
        [outer, y1] = RIM_PROFILE[k];
      this.band(
        inner,
        y0,
        outer,
        y1,
        bandColors[k - 1],
        k !== 6 && k < 12 ? wood : null,
      );
    }
  }
  drawShadow(body, p, options) {
    const ctx = this.ctx;
    let mask = this.shadowMasks.get(body);
    if (!mask) {
      mask = new ShadowMask();
      this.shadowMasks.set(body, mask);
    }
    const state = shadowState(
      p,
      body.side,
      options.material === "clear",
      this.trayScale,
    );
    mask.update(body.quaternion, EDGES[options.shape].radius, state.gap);
    const clip = (desk) => {
      this.path(desk ? this.trayOutside : this.trayFloor);
      if (desk) ctx.rect(0, 0, this.w, this.h);
      ctx.clip(desk ? "evenodd" : "nonzero");
      if (!desk && this.frontMask) ctx.clip(this.frontMask, "evenodd");
    };
    const plane = (x, y, z, span) => {
      const p0 = this.xyz(x - span / 2, y, z - span / 2);
      const u = this.xyz(x + span / 2, y, z - span / 2),
        v = this.xyz(x - span / 2, y, z + span / 2);
      ctx.transform(
        u[0] - p0[0],
        u[1] - p0[1],
        v[0] - p0[0],
        v[1] - p0[1],
        p0[0],
        p0[1],
      );
    };
    for (const y of [TRAY.base * this.trayScale.y, 0]) {
      const c = shadowCenter(p, y);
      ctx.save();
      clip(y !== 0);
      plane(c.x, y, c.z, state.span);
      ctx.globalAlpha = state.opacity;
      ctx.drawImage(mask.canvas, 0, 0, 1, 1);
      ctx.restore();
    }
    if (state.contactOpacity < 0.01) return;
    ctx.save();
    clip(state.groundY !== 0);
    plane(p.x, state.groundY, p.z, state.contactSpan);
    const g = ctx.createRadialGradient(0.5, 0.5, 0.01, 0.5, 0.5, 0.5);
    g.addColorStop(0, "rgba(13,26,22,.76)");
    g.addColorStop(0.42, "rgba(16,30,26,.48)");
    g.addColorStop(1, "rgba(24,35,28,0)");
    ctx.globalAlpha = state.contactOpacity;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  }
  draw(camera, options, bodies, held, cupPose) {
    this.camera = camera;
    this.trayScale = trayVisualScale(options.trayStyle);
    const ctx = this.ctx;
    const key = [
      options.surface,
      options.trayStyle,
      this.w,
      this.h,
      camera.left,
      camera.position.x,
      camera.position.y,
      camera.position.z,
    ].join("/");
    const scale = this.w / (camera.right - camera.left);
    const frameShift = (camera.top + camera.bottom) * 0.5 * scale;
    if (this.boardKey !== key) {
      // Cache the entire tray. Following a high throw just translates this
      // image, including parts that are outside the initial viewport at 2×.
      const bounds = [
        ...this.ring(TRAY.outer, TRAY.wall),
        ...this.ring(TRAY.outer, TRAY.base),
      ].map((p) => p[1]);
      const top = Math.floor(Math.min(...bounds) - scale * 0.65);
      const bottom = Math.ceil(Math.max(...bounds) + scale * 0.65);
      this.backdrop.height = Math.ceil((bottom - top) * this.ratio);
      this.ctx = this.backdrop.getContext("2d");
      try {
        this.paintBoard(camera, options, top);
      } finally {
        this.ctx = ctx;
      }
      this.boardKey = key;
      this.boardTop = top - frameShift;
    }
    this.trayFloor = this.ring(0.001, 0);
    this.trayOutside = this.ring(TRAY.outer, TRAY.base);
    this.frontMask =
      options.trayStyle === "yacht" ? this.frontRailMask() : null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.backdrop, 0, (this.boardTop + frameShift) * this.ratio);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    const ordered = [];
    bodies.forEach((b, i) => {
      if (b.hidden) return;
      const p = new Vector3().copy(b.position);
      if (held?.index === i) p.y += held.height;
      this.drawShadow(b, p, options);
      ordered.push({ body: b, p, depth: this.point(p)[2] });
    });
    if (cupPose) {
      this.cup ??= new CanvasCup();
      this.cup.shadow(this, cupPose);
      ordered.push({ cup: true, depth: cupDepth(this, cupPose) });
    }
    ordered.sort((a, b) => b.depth - a.depth);
    const appearance = [
      key,
      options.color,
      options.material,
      options.shape,
    ].join("/");
    ordered.forEach(({ body, p, cup }) => {
      if (cup) {
        ctx.save();
        if (
          this.frontMask &&
          insideTray(cupPose.x / this.trayScale.x, cupPose.z / this.trayScale.z)
        )
          ctx.clip(this.frontMask, "evenodd");
        this.cup.draw(this, cupPose);
        ctx.restore();
        return;
      }
      let sprite = this.sprites.get(body);
      if (!sprite) {
        sprite = {
          canvas: document.createElement("canvas"),
          q: new Quaternion(),
        };
        this.sprites.set(body, sprite);
      }
      const q = body.quaternion,
        pos = this.point(p),
        size = Math.ceil(scale * body.side * 1.95 + 4),
        pixels = Math.ceil(size * this.ratio);
      if (
        sprite.appearance !== appearance ||
        sprite.canvas.width !== pixels ||
        Math.abs(
          sprite.q.x * q.x +
            sprite.q.y * q.y +
            sprite.q.z * q.z +
            sprite.q.w * q.w,
        ) < 0.9999995
      ) {
        if (sprite.canvas.width !== pixels || sprite.canvas.height !== pixels)
          sprite.canvas.width = sprite.canvas.height = pixels;
        const layer = sprite.canvas.getContext("2d");
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.clearRect(0, 0, pixels, pixels);
        layer.setTransform(
          this.ratio,
          0,
          0,
          this.ratio,
          pixels / 2 - pos[0] * this.ratio,
          pixels / 2 - pos[1] * this.ratio,
        );
        this.ctx = layer;
        try {
          this.die(options, p, new Quaternion().copy(q), body.side);
        } finally {
          this.ctx = ctx;
        }
        sprite.q.copy(q);
        sprite.appearance = appearance;
      }
      ctx.save();
      if (
        this.frontMask &&
        insideTray(p.x / this.trayScale.x, p.z / this.trayScale.z)
      )
        ctx.clip(this.frontMask, "evenodd");
      ctx.drawImage(
        sprite.canvas,
        pos[0] - pixels / (2 * this.ratio),
        pos[1] - pixels / (2 * this.ratio),
        pixels / this.ratio,
        pixels / this.ratio,
      );
      ctx.restore();
    });
  }
  die(options, center, q, side) {
    const ctx = this.ctx,
      camDir = this.camera.getWorldDirection(new Vector3()).negate(),
      base = color(options.color);
    const light = new Vector3(...KEY_LIGHT).normalize(),
      shine = light.clone().add(camDir).normalize();
    const project = (local) =>
      this.point(
        local.clone().multiplyScalar(side).applyQuaternion(q).add(center),
      );
    const type = options.material,
      a = 0.5 - EDGES[options.shape].radius;
    const shade = (normal) => {
      const n = normal.clone().applyQuaternion(q),
        l = n.dot(light),
        edge = 1 - Math.abs(n.dot(camDir));
      const spec = Math.pow(
        Math.max(0, n.dot(shine)),
        type === "steel" ? 12 : 21,
      );
      let c = mix([15, 25, 25], base, clamp(0.57 + l * 0.35, 0.26, 1));
      if (type === "clear")
        c = mix(
          c,
          [200, 255, 243],
          0.08 + Math.max(0, l) * 0.17 + edge ** 4 * 0.25,
        );
      if (type === "steel")
        c = mix(
          c,
          [230, 239, 236],
          0.07 +
            0.68 * Math.max(0, 0.5 + 0.5 * Math.sin(n.y * 12 + n.x * 3)) ** 2,
        );
      return rgb(
        mix(c, [255, 255, 245], spec * (type === "wood" ? 0.15 : 0.86)),
      );
    };
    const faces = [];
    edgePatches(options.shape).forEach((t) => {
      if (t.n.clone().applyQuaternion(q).dot(camDir) <= 0) return;
      const points = t.points.map(project);
      faces.push({
        points,
        depth: points.reduce((s, p) => s + p[2], 0) / 3,
        style: shade(t.n),
      });
    });
    faces
      .sort((a, b) => b.depth - a.depth)
      .forEach((f) => this.poly(f.points, f.style, 0.65));
    FACES.forEach((face, i) => {
      const n = new Vector3(...face.n),
        wn = n.clone().applyQuaternion(q);
      if (wn.dot(camDir) < 0.001) return;
      const u = new Vector3(...frameAxes[i][0]),
        v = new Vector3(...frameAxes[i][1]);
      const origin = n.clone().multiplyScalar(0.5),
        at = (x, y) =>
          project(origin.clone().addScaledVector(u, x).addScaledVector(v, y));
      const pts = [at(-a, -a), at(a, -a), at(a, a), at(-a, a)];
      const gradient = ctx.createLinearGradient(
        pts[3][0],
        pts[3][1],
        pts[1][0],
        pts[1][1],
      );
      gradient.addColorStop(0, shade(n));
      gradient.addColorStop(0.58, shade(n));
      gradient.addColorStop(
        1,
        rgb(
          mix(
            colorFromRgb(shade(n)),
            [220, 247, 237],
            type === "clear" ? 0.21 : 0.08,
          ),
        ),
      );
      if (type === "clear") {
        ctx.save();
        ctx.globalAlpha = 0.84;
        this.poly(pts, gradient, 0.5);
        ctx.restore();
        const secondary = ctx.createLinearGradient(
          pts[3][0],
          pts[3][1],
          pts[0][0],
          pts[0][1],
        );
        secondary.addColorStop(0, "rgba(239,255,243,.21)");
        secondary.addColorStop(0.16, "rgba(210,255,239,0)");
        secondary.addColorStop(0.78, "rgba(7,96,94,.035)");
        secondary.addColorStop(1, "rgba(11,78,78,.18)");
        this.poly(pts, secondary);
      } else this.poly(pts, gradient, 0.5);
      if (type === "wood") {
        this.texture("wood", pts, pts[3], pts[2], pts[0]);
        this.poly(pts, "rgba(" + base.join(",") + ",.25)");
      }
      const palette = pipStyle(options.color);
      for (const [col, row] of PIPS[face.value]) {
        const x = col * 0.204,
          y = row * 0.204,
          c = at(x, y),
          px = at(x + PIP_RADIUS, y),
          py = at(x, y + PIP_RADIUS);
        ctx.save();
        ctx.transform(
          px[0] - c[0],
          px[1] - c[1],
          py[0] - c[0],
          py[1] - c[1],
          c[0],
          c[1],
        );
        ctx.fillStyle = palette.rim;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.pip;
        ctx.beginPath();
        ctx.arc(0, 0, 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
  }
}
function colorFromRgb(css) {
  return css.slice(4, -1).split(",").map(Number);
}
