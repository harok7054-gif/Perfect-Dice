// The GPU and software renderers share one shell, playing well and holding rack.
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShapeUtils,
  Vector2,
} from "three";
import {
  rackSlot,
  YACHT_RACK,
  YACHT_RAIL_HEIGHT,
  yachtFootprint,
} from "./yacht-geometry.js";

export const YACHT_KEY_LIGHT = [5.2, 8.2, -3.0];
export const YACHT_FINISHES = {
  felt: { color: "#f7ded3", rgb: [164, 44, 47], rough: 1 },
  throat: { color: "#352b2f", rgb: [50, 39, 42], rough: 0.74 },
  rubber: { color: "#313335", rgb: [48, 49, 52], rough: 0.61 },
  edge: { color: "#5a5d5d", rgb: [87, 91, 91], rough: 0.43 },
  molding: { color: "#434748", rgb: [65, 70, 70], rough: 0.51 },
  groove: { color: "#26292b", rgb: [35, 39, 40], rough: 0.7 },
  pewter: { color: "#b5b5ab", rgb: [171, 174, 167], rough: 0.35, metal: 0.55 },
  pocket: { color: "#26292a", rgb: [36, 39, 40], rough: 0.87 },
  seat: { color: "#3b3e3e", rgb: [56, 59, 59], rough: 0.85 },
};

// Only the back half is extended. This makes room for the rack within a single
// molded surround while the playing area follows the physical tray exactly.
function surround(offset, extension) {
  const points = yachtFootprint(offset);
  const back = -Math.min(...points.map((p) => p[1]));
  return points.map(([x, z]) => [x, z < 0 ? z * (1 + extension / back) : z]);
}
function slotLoop(x, z, width, depth, radius) {
  const dx = width / 2 - radius,
    dz = depth / 2 - radius;
  const corners = [
    [dx, -dz],
    [dx, dz],
    [-dx, dz],
    [-dx, -dz],
  ];
  return corners.flatMap(([cx, cz], corner) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = ((corner - 1 + i / 5) * Math.PI) / 2;
      return [x + cx + radius * Math.cos(a), z + cz + radius * Math.sin(a)];
    }),
  );
}
const flat = (loop, y) => loop.map(([x, z]) => [x, y, z]);
let table;
export function yachtTableSurfaces() {
  if (table) return table;
  const bands = [],
    caps = [];
  function band(a, y, b, h, finish) {
    const A = flat(a, y),
      B = flat(b, h);
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      bands.push({ finish, points: [A[i], A[j], B[j], B[i]] });
    }
  }
  function cap(loop, holes, y, finish) {
    caps.push({ loop, holes, y, finish });
  }
  const playing = yachtFootprint(0.009);
  const throat = yachtFootprint(0.035);
  const lip = YACHT_RAIL_HEIGHT;
  const liner = yachtFootprint(0.012);
  const bevel = yachtFootprint(0.026);
  cap(playing, [], 0, "felt");
  band(playing, -0.003, liner, lip - 0.24, "throat");
  band(liner, lip - 0.24, bevel, lip - 0.054, "rubber");
  band(bevel, lip - 0.054, throat, lip, "molding");

  const seatLoops = [],
    mouths = [];
  for (let i = 0; i < 5; i++) {
    const { x, y, z } = rackSlot(i);
    const seat = slotLoop(x, z, YACHT_RACK.width - 0.15, 0.92, 0.095);
    const seam = slotLoop(x, z, YACHT_RACK.width - 0.12, 0.936, 0.105);
    const mouth = slotLoop(x, z, YACHT_RACK.width, 1.0, 0.126);
    cap(seat, [], y, "seat");
    band(seat, y, seam, y + 0.027, "pocket");
    band(seam, y + 0.027, mouth, lip, "rubber");
    mouths.push(mouth);
    seatLoops.push(seat);
  }
  const plate = surround(0.115, 1.08);
  cap(plate, [throat, ...mouths], lip, "molding");
  // Alternating shallow bevels catch a thin highlight inside each molded ridge.
  let previous = [plate, lip];
  for (const [offset, extension, y, finish] of [
    [0.15, 1.064, lip + 0.014, "edge"],
    [0.19, 1.045, lip - 0.028, "groove"],
    [0.226, 1.027, lip - 0.022, "rubber"],
    [0.254, 1.013, lip + 0.010, "molding"],
    [0.284, 1.0, lip + 0.018, "edge"],
    [0.326, 0.985, lip - 0.022, "groove"],
    [0.35, 0.979, lip - 0.015, "rubber"],
    [0.393, 0.965, lip + 0.016, "molding"],
    [0.447, 0.95, lip + 0.029, "edge"],
    [0.486, 0.934, lip + 0.020, "pewter"],
    [0.512, 0.923, lip - 0.039, "pewter"],
    [0.524, 0.921, lip - 0.111, "molding"],
    [0.529, 0.918, -0.22, "rubber"],
    [0.497, 0.92, -0.39, "groove"],
    [0.437, 0.92, -0.47, "rubber"],
  ]) {
    const loop = surround(offset, extension);
    band(previous[0], previous[1], loop, y, finish);
    previous = [loop, y];
  }
  table = {
    bands,
    caps,
    seats: seatLoops,
    floor: playing,
    outer: surround(0.529, 0.918),
  };
  return table;
}
export function createYachtTable(feltTexture) {
  const group = new Group();
  const surfaces = yachtTableSurfaces();
  const buffers = Object.fromEntries(
    Object.keys(YACHT_FINISHES).map((k) => [k, { p: [], uv: [] }]),
  );
  function tri(finish, a, b, c) {
    const buffer = buffers[finish];
    for (const p of [a, b, c]) {
      buffer.p.push(...p);
      buffer.uv.push(p[0] / 2.6, p[2] / 2.6);
    }
  }
  for (const {
    finish,
    points: [a, b, c, d],
  } of surfaces.bands) {
    tri(finish, a, b, c);
    tri(finish, a, c, d);
  }
  for (const { loop, holes, y, finish } of surfaces.caps) {
    const vectors = (a) => a.map(([x, z]) => new Vector2(x, z));
    const vertices = flat([loop, ...holes].flat(), y);
    for (const [a, b, c] of ShapeUtils.triangulateShape(
      vectors(loop),
      holes.map(vectors),
    )) {
      // Earcut uses the XY plane; mapping Y to world Z reverses upward winding.
      tri(finish, vertices[a], vertices[c], vertices[b]);
    }
  }
  for (const [name, buffer] of Object.entries(buffers)) {
    const f = YACHT_FINISHES[name];
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(buffer.p, 3));
    g.setAttribute("uv", new Float32BufferAttribute(buffer.uv, 2));
    g.computeVertexNormals();
    const m = new MeshStandardMaterial({
      color: f.color,
      roughness: f.rough,
      metalness: f.metal ?? 0,
      envMapIntensity: f.metal ? 0.85 : 0.3,
      map: name === "felt" ? feltTexture : null,
    });
    const mesh = new Mesh(g, m);
    mesh.castShadow = name !== "felt";
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
