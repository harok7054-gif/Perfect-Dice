// World coordinates shared by the physical table, its meshes and accessible hit targets.
import { TRAY, YACHT_TRAY_SCALE } from "./config.js";

export const YACHT_CUP_SCALE = 2.1;
export const YACHT_RAIL_HEIGHT = 1.6;
export const YACHT_RACK = {
  spacing: 1.35,
  z: -3.58,
  floor: YACHT_RAIL_HEIGHT - 0.164,
  width: 1.21,
  depth: 1.21,
};
export function rackSlot(i) {
  return {
    x: (i - 2) * YACHT_RACK.spacing,
    y: YACHT_RACK.floor,
    z: YACHT_RACK.z,
  };
}

const halfX = TRAY.x * YACHT_TRAY_SCALE.x;
const halfZ = TRAY.z * YACHT_TRAY_SCALE.z;
const corner = 0.62;
export function yachtFootprint(offset = 0) {
  const points = [];
  for (const [x, z, start] of [
    [1, -1, -90],
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
  ]) {
    for (let i = 0; i <= 4; i++) {
      const a = ((start + (90 * i) / 4) * Math.PI) / 180;
      points.push([
        x * (halfX - corner) + Math.cos(a) * (corner + offset),
        z * (halfZ - corner) + Math.sin(a) * (corner + offset),
      ]);
    }
  }
  return points;
}

export function insideYacht(x, z, inset = 0) {
  const dx = Math.abs(x) - (halfX - corner);
  const dz = Math.abs(z) - (halfZ - corner);
  const distance = Math.hypot(Math.max(0, dx), Math.max(0, dz)) +
    Math.min(0, Math.max(dx, dz));
  return distance <= corner - inset;
}
