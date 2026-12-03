import { MAX_LIFT, clamp } from "./config.js";

export function defaultHeight(random = Math.random) {
  return 2.65 + random() * 0.95;
}

// Screen-space input is converted to world axes using the camera at release.
export function dragThrow(dx, dy, pixelsPerLift) {
  const height = clamp(
    0.32 + (Math.max(0, -dy) * 2.05) / Math.max(20, pixelsPerLift),
    0.32,
    MAX_LIFT,
  );
  return {
    height,
    held: (height - 0.32) * 0.43,
    x: clamp(dx / 21, -6.5, 6.5),
    z: 2.2 * Math.tanh(dy / 70),
  };
}
