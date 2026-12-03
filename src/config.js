export const MATERIALS = {
  clear: { label: "반투명 플라스틱", short: "반투명", density: 1180 },
  solid: { label: "불투명 플라스틱", short: "불투명", density: 1050 },
  wood: { label: "나무", short: "나무", density: 650 },
  steel: { label: "철", short: "철", density: 7850 },
};
export const SURFACES = {
  wood: { label: "나무 트레이", full: "나무 다이스 트레이", loss: 0.15 },
  neoprene: { label: "네오프렌", full: "네오프렌 장패드", loss: 0.46 },
  felt: { label: "펠트", full: "펠트 소재 깔개", loss: 0.36 },
  leather: { label: "천연 가죽", full: "천연 가죽", loss: 0.24 },
  granite: { label: "화강암", full: "화강암 타일", loss: 0.07 },
};
export const COLORS = [
  { hex: "#444548", label: "차콜", pip: "#fffbef", rim: "#192128" },
  { hex: "#f1f0ec", label: "아이보리", pip: "#17212a", rim: "#fffdf5" },
  { hex: "#ff6f61", label: "코럴", pip: "#281018", rim: "#fff3e4" },
  { hex: "#f5df4d", label: "레몬", pip: "#25192c", rim: "#fffbe4" },
  { hex: "#86ced2", label: "아쿠아", pip: "#102332", rim: "#edfffa" },
];
export const PIP_RADIUS = 0.088;
export const pipStyle = (color) => COLORS.find((c) => c.hex === color);
export const EDGES = {
  crisp: { label: "각진", radius: 0.035 },
  soft: { label: "중간", radius: 0.115 },
  round: { label: "둥근", radius: 0.205 },
};
export const DEFAULTS = {
  material: "solid",
  color: "#86ced2",
  shape: "soft",
  count: 1,
  surface: "neoprene",
};
export const TRAY = {
  x: 3.43,
  z: 2.39,
  cut: 0.87,
  wall: 0.325,
  outer: 0.273,
  base: -0.226,
};
export const YACHT_TRAY_SCALE = { x: 1.23, y: 2.1, z: 1.27 };
// The renderers share this rim cross section with the collider.
export const RIM_PROFILE = [
  [0, -0.008],
  [0.014, TRAY.wall * 0.07],
  [0.035, TRAY.wall * 0.75],
  [0.054, TRAY.wall * 0.916],
  [0.08, TRAY.wall * 0.99],
  [0.155, TRAY.wall],
  [0.168, TRAY.wall],
  [0.23, TRAY.wall * 0.99],
  [0.26, TRAY.wall * 0.92],
  [TRAY.outer, TRAY.wall * 0.8],
  [TRAY.outer, -0.145],
  [0.258, -0.172],
  [0.255, -0.199],
  [0.23, TRAY.base],
];
// Scene units per side. One scene unit is 16 mm.
export const dieSide = (count) => [0.9, 0.84, 0.78][count - 1];
export const SIDE_METERS = 0.016;
export const GRAVITY = (9.81 / SIDE_METERS) * 0.25 ** 2;
export const DT = 1 / 120;
export const MAX_LIFT = 4.5;

// Each measured quantity would depend on the exact finish and pad thickness.
// These pairs are tunable representative coefficients [restitution, friction].
const PAIRS = {
  clear: {
    wood: [0.44, 0.32],
    neoprene: [0.2, 0.8],
    felt: [0.18, 0.58],
    leather: [0.3, 0.47],
    granite: [0.64, 0.26],
  },
  solid: {
    wood: [0.4, 0.35],
    neoprene: [0.17, 0.84],
    felt: [0.15, 0.62],
    leather: [0.26, 0.5],
    granite: [0.56, 0.3],
  },
  wood: {
    wood: [0.34, 0.43],
    neoprene: [0.14, 0.78],
    felt: [0.13, 0.65],
    leather: [0.23, 0.53],
    granite: [0.42, 0.4],
  },
  steel: {
    wood: [0.32, 0.28],
    neoprene: [0.16, 0.75],
    felt: [0.12, 0.48],
    leather: [0.21, 0.4],
    granite: [0.69, 0.22],
  },
};
export const SELF_CONTACT = {
  clear: [0.46, 0.3],
  solid: [0.41, 0.34],
  wood: [0.33, 0.43],
  steel: [0.59, 0.23],
};
export function contactPair(material, surface) {
  const [restitution, friction] = PAIRS[material][surface];
  return { restitution, friction };
}
export function dieMass(material, shape, side = dieSide(1)) {
  const r = EDGES[shape].radius,
    core = 1 - 2 * r;
  const volume =
    core ** 3 +
    6 * core ** 2 * r +
    3 * Math.PI * core * r * r +
    (4 * Math.PI * r ** 3) / 3;
  return volume * (side * SIDE_METERS) ** 3 * MATERIALS[material].density;
}
// World is Y-up. Opposite faces always sum to seven.
export const FACES = [
  { value: 1, n: [0, 1, 0] },
  { value: 6, n: [0, -1, 0] },
  { value: 2, n: [0, 0, 1] },
  { value: 5, n: [0, 0, -1] },
  { value: 3, n: [1, 0, 0] },
  { value: 4, n: [-1, 0, 0] },
];
export const PIPS = {
  1: [[0, 0]],
  2: [
    [-1, 1],
    [1, -1],
  ],
  3: [
    [-1, 1],
    [0, 0],
    [1, -1],
  ],
  4: [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ],
  5: [
    [-1, 1],
    [1, 1],
    [0, 0],
    [-1, -1],
    [1, -1],
  ],
  6: [
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [-1, -1],
    [1, -1],
  ],
};
export function footprint(offset = 0) {
  const x = TRAY.x + offset,
    z = TRAY.z + offset,
    c = TRAY.cut + (2 - Math.SQRT2) * offset;
  return [
    [-x + c, -z],
    [x - c, -z],
    [x, -z + c],
    [x, z - c],
    [x - c, z],
    [-x + c, z],
    [-x, z - c],
    [-x, -z + c],
  ];
}
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function insideTray(x, z, offset = 0) {
  return (
    Math.abs(x) <= TRAY.x + offset &&
    Math.abs(z) <= TRAY.z + offset &&
    Math.abs(x) + Math.abs(z) <=
      TRAY.x + TRAY.z - TRAY.cut + Math.SQRT2 * offset
  );
}
