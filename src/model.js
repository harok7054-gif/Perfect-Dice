import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  FACES,
  PIPS,
  EDGES,
  RIM_PROFILE,
  YACHT_TRAY_SCALE,
  PIP_RADIUS,
  pipStyle,
  footprint,
} from "./config.js";
import { textureTile } from "./textures.js";

const shapes = new Map(),
  tiles = new Map();
export const frameAxes = [
  [
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [0, 0, 1],
    [0, 1, 0],
  ],
];
const vector = (a) => new THREE.Vector3(...a);
export function surfaceTexture(key) {
  if (!tiles.has(key)) {
    const map = new THREE.CanvasTexture(textureTile(key));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    tiles.set(key, map);
  }
  return tiles.get(key);
}
function geometry(positions, uvs, normals) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (normals)
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  else g.computeVertexNormals();
  return g;
}
function diceGeometry(shape) {
  if (shapes.has(shape)) return shapes.get(shape);
  const r = EDGES[shape].radius,
    a = 0.5 - r;
  const rounded = new RoundedBoxGeometry(1, 1, 1, 5, r);
  const attr = rounded.attributes,
    pos = [],
    norm = [],
    uv = [];
  for (let i = 0; i < attr.position.count; i += 3) {
    const p = [0, 1, 2].map((j) =>
      new THREE.Vector3().fromBufferAttribute(attr.position, i + j),
    );
    if (
      ["x", "y", "z"].some(
        (k) =>
          p.every((v) => Math.abs(v[k] - 0.5) < 0.00001) ||
          p.every((v) => Math.abs(v[k] + 0.5) < 0.00001),
      )
    )
      continue;
    for (let j = i; j < i + 3; j++) {
      pos.push(
        attr.position.getX(j),
        attr.position.getY(j),
        attr.position.getZ(j),
      );
      norm.push(attr.normal.getX(j), attr.normal.getY(j), attr.normal.getZ(j));
      uv.push(attr.uv.getX(j), attr.uv.getY(j));
    }
  }
  const shell = [geometry(pos, uv, norm)],
    bowls = [],
    outlines = [];
  const pipRadius = PIP_RADIUS,
    spread = 0.204;
  FACES.forEach((face, f) => {
    const n = vector(face.n);
    const m = new THREE.Matrix4().makeBasis(
      vector(frameAxes[f][0]),
      vector(frameAxes[f][1]),
      n,
    );
    m.setPosition(n.multiplyScalar(0.5));
    const outline = new THREE.Shape();
    outline.moveTo(-a, -a);
    outline.lineTo(a, -a);
    outline.lineTo(a, a);
    outline.lineTo(-a, a);
    outline.closePath();
    for (const [col, row] of PIPS[face.value]) {
      const cx = col * spread,
        cy = row * spread,
        hole = new THREE.Path();
      hole.absarc(cx, cy, pipRadius, 0, Math.PI * 2, true);
      outline.holes.push(hole);
      const p = [],
        u = [],
        nn = [],
        steps = 32;
      const rings = [
        [1, 0, -0.55],
        [0.87, -0.013, -0.62],
        [0.56, -0.027, -0.32],
        [0.005, -0.033, 0],
        [0, -0.033, 0],
      ];
      function push(ring, j) {
        const [radius, depth, slope] = rings[ring],
          ang = (2 * Math.PI * j) / steps;
        const x = Math.cos(ang),
          y = Math.sin(ang),
          s = Math.hypot(slope, 1);
        p.push(cx + pipRadius * radius * x, cy + pipRadius * radius * y, depth);
        u.push(0.5 + x * radius * 0.5, 0.5 + y * radius * 0.5);
        nn.push((slope * x) / s, (slope * y) / s, 1 / s);
      }
      for (let k = 0; k < rings.length - 1; k++)
        for (let j = 0; j < steps; j++) {
          push(k, j);
          push(k, j + 1);
          push(k + 1, j + 1);
          push(k, j);
          push(k + 1, j + 1);
          push(k + 1, j);
        }
      bowls.push(geometry(p, u, nn).applyMatrix4(m));
      outlines.push(
        new THREE.RingGeometry(pipRadius * 0.85, pipRadius, steps)
          .translate(cx, cy, 0.0004)
          .applyMatrix4(m),
      );
    }
    const flat = new THREE.ShapeGeometry(outline, 16).toNonIndexed();
    const faceUv = flat.attributes.uv;
    for (let k = 0; k < faceUv.count; k++)
      faceUv.setXY(k, faceUv.getX(k) + 0.5, faceUv.getY(k) + 0.5);
    shell.push(flat.applyMatrix4(m));
  });
  const result = {
    shell: mergeGeometries(shell),
    pips: mergeGeometries(bowls),
    rims: mergeGeometries(outlines),
  };
  rounded.dispose();
  shell.forEach((g) => g.dispose());
  bowls.forEach((g) => g.dispose());
  outlines.forEach((g) => g.dispose());
  shapes.set(shape, result);
  return result;
}
export function buildDice(options) {
  const { material: id, color, shape } = options,
    g = diceGeometry(shape);
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.28,
    metalness: 0,
    envMapIntensity: 0.85,
  });
  if (id === "clear") {
    mat.transmission = 0.68;
    mat.color.multiplyScalar(0.78);
    mat.envMapIntensity = 0.7;
    mat.ior = 1.49;
    mat.thickness = 0.94;
    mat.attenuationColor.set(color);
    mat.attenuationDistance = 0.89;
    mat.clearcoat = 1;
    mat.clearcoatRoughness = 0.11;
    mat.roughness = 0.115;
  } else if (id === "solid") {
    mat.clearcoat = 0.32;
    mat.clearcoatRoughness = 0.24;
  } else if (id === "steel") {
    mat.metalness = 0.94;
    mat.roughness = 0.235;
    mat.envMapIntensity = 1.55;
  } else {
    mat.map = surfaceTexture("wood");
    mat.color.lerp(new THREE.Color("#f6ebd6"), 0.32);
    mat.roughness = 0.6;
    mat.clearcoat = 0.12;
  }
  const palette = pipStyle(color);
  const ink = new THREE.MeshStandardMaterial({
    color: palette.pip,
    emissive: palette.pip,
    emissiveIntensity: 0.22,
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.1,
  });
  const keyline = new THREE.MeshBasicMaterial({
    color: palette.rim,
    toneMapped: false,
  });
  const group = new THREE.Group(),
    body = new THREE.Mesh(g.shell, mat),
    pips = new THREE.Mesh(g.pips, ink),
    rims = new THREE.Mesh(g.rims, keyline);
  body.castShadow = id !== "clear";
  body.receiveShadow = true;
  pips.castShadow = id !== "clear";
  group.add(body, pips, rims);
  return group;
}
function band(inner, outer, y0, y1, mat) {
  const A = footprint(inner),
    B = footprint(outer),
    p = [],
    u = [];
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length,
      len = Math.hypot(A[j][0] - A[i][0], A[j][1] - A[i][1]);
    const points = [
      [...A[i], y0, 0, 0],
      [...A[j], y0, len, 0],
      [...B[j], y1, len, 1],
      [...B[i], y1, 0, 1],
    ];
    for (const id of [0, 1, 2, 0, 2, 3]) {
      const [x, z, y, s, t] = points[id];
      p.push(x, y, z);
      u.push(
        s / 2.9,
        (t * Math.max(0.09, Math.hypot(outer - inner, y1 - y0))) / 0.85 +
          i * 0.107,
      );
    }
  }
  const mesh = new THREE.Mesh(geometry(p, u), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function surfaceGeometry() {
  const ring = footprint(0.005),
    p = [],
    u = [];
  for (let i = 0; i < ring.length; i++) {
    for (const [x, z] of [[0, 0], ring[(i + 1) % ring.length], ring[i]]) {
      p.push(x, 0, z);
      u.push(x / 2.57, z / 2.57);
    }
  }
  return geometry(p, u);
}
const studioScale = { x: 1, y: 1, z: 1 };
export const trayVisualScale = (style) =>
  style === "yacht" ? YACHT_TRAY_SCALE : studioScale;

export function createTray() {
  const group = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({
    color: "#b99877",
    envMapIntensity: 0.28,
    map: surfaceTexture("wood"),
    roughness: 0.43,
  });
  const polished = new THREE.MeshStandardMaterial({
    color: "#d2b18d",
    envMapIntensity: 0.32,
    map: surfaceTexture("wood"),
    roughness: 0.36,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: "#ccb47b",
    metalness: 0.68,
    roughness: 0.32,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: "#52362b",
    roughness: 0.51,
  });
  const mats = [
    timber,
    timber,
    polished,
    polished,
    polished,
    gold,
    polished,
    polished,
    polished,
    timber,
    timber,
    dark,
    dark,
  ];
  for (let k = 1; k < RIM_PROFILE.length; k++)
    group.add(
      band(
        RIM_PROFILE[k - 1][0],
        RIM_PROFILE[k][0],
        RIM_PROFILE[k - 1][1],
        RIM_PROFILE[k][1],
        mats[k - 1],
      ),
    );
  const floor = new THREE.Mesh(
    surfaceGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.93, envMapIntensity: 0.27 }),
  );
  floor.receiveShadow = true;
  group.add(floor);
  const borderShade = band(
    -0.18,
    0.002,
    0,
    0.002,
    new THREE.MeshBasicMaterial({
      color: "#1b352c",
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  const gradient = [];
  for (let side = 0; side < 8; side++) {
    for (const alpha of [0, 0, 0.32, 0, 0.32, 0.32])
      gradient.push(1, 1, 1, alpha);
  }
  borderShade.geometry.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(gradient, 4),
  );
  borderShade.castShadow = false;
  borderShade.receiveShadow = false;
  group.add(borderShade);
  const stitching = new THREE.Group();
  const stitchMat = new THREE.LineDashedMaterial({
    color: "#c4c1a2",
    transparent: true,
    opacity: 0.49,
    dashSize: 0.042,
    gapSize: 0.038,
  });
  const border = footprint(-0.106);
  for (let i = 0; i < 8; i++) {
    const [x, z] = border[i],
      [xx, zz] = border[(i + 1) % 8];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0.006, z),
        new THREE.Vector3(xx, 0.006, zz),
      ]),
      stitchMat,
    );
    line.computeLineDistances();
    stitching.add(line);
  }
  group.add(stitching);
  return {
    group,
    setSurface(key, trayStyle) {
      const yacht = trayStyle === "yacht";
      const grain = surfaceTexture(yacht ? "black-ash" : "wood");
      timber.map = polished.map = grain;
      timber.color.set(yacht ? "#aba8a6" : "#b99877");
      polished.color.set(yacht ? "#dbd2c9" : "#d2b18d");
      polished.roughness = yacht ? 0.28 : 0.36;
      gold.color.set(yacht ? "#757171" : "#ccb47b");
      dark.color.set(yacht ? "#212127" : "#52362b");
      borderShade.material.color.set(yacht ? "#37121b" : "#1b352c");
      stitchMat.color.set(yacht ? "#d99d8e" : "#c4c1a2");
      floor.material.map = surfaceTexture(yacht ? "yacht-felt" : key);
      floor.material.color.set(
        yacht ? "#efdbd7" : key === "felt" ? "#c1c9bd" : "#e3e4db",
      );
      floor.material.roughness = {
        wood: 0.42,
        granite: 0.36,
        leather: 0.65,
        felt: 1,
        neoprene: 0.87,
      }[key];
      floor.material.needsUpdate = true;
      stitching.visible = key === "felt" || key === "leather";
    },
  };
}
export function shadowStamp() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d"),
    grad = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  grad.addColorStop(0, "rgba(13,26,22,.76)");
  grad.addColorStop(0.42, "rgba(16,30,26,.48)");
  grad.addColorStop(1, "rgba(24,35,28,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// A softly lit contact shadow follows the octagonal tray, including between corners.
export function trayShadowStamp() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(29,49,36,.34)";
  ctx.shadowBlur = 15;
  ctx.shadowColor = "rgba(27,43,33,.77)";
  const points = footprint(0.235);
  ctx.beginPath();
  points.forEach(([x, z], i) => {
    const u = (0.5 + x / 8.8) * c.width,
      v = (0.5 + z / 6.6) * c.height;
    if (i === 0) ctx.moveTo(u, v);
    else ctx.lineTo(u, v);
  });
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}
