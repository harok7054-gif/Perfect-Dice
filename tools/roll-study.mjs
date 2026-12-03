// Run on this checkout, or pass the path to a separately installed v1.1 checkout.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
const root = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]) + "/")
  : new URL("../", import.meta.url);
const config = await import(new URL("src/config.js", root));
const { DiceTable, topFace } = await import(new URL("src/physics.js", root));
const { version } = JSON.parse(await readFile(new URL("package.json", root)));
const { DEFAULTS, DT, MATERIALS, SURFACES, EDGES, clamp } = config;
// Input bindings of the archived v1.1 app, which predated src/throw-input.js.
const inputs =
  version === "1.1.0"
    ? {
        defaultHeight: (r) => 1 + r() * 0.5,
        dragThrow(dx, dy, px) {
          const height = clamp(
            0.25 + (Math.max(0, -dy) / Math.max(20, px)) * 1.24,
            0.25,
            2.25,
          );
          return {
            height,
            held: (height - 0.25) * 0.48,
            x: clamp(dx / 30, -5, 5),
            z: clamp(dy / 62, -2.8, 2.8),
          };
        },
      }
    : await import(new URL("src/throw-input.js", root));
function seeded(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
const seed = process.argv[3] === undefined ? 0x71ca95 : Number(process.argv[3]);
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
  throw Error("Seed must be an unsigned 32-bit integer.");
function sample(label, n, choose) {
  const seeds = seeded(seed),
    faces = [0, 0, 0, 0, 0, 0];
  let out = 0,
    cocked = 0,
    changed = 0,
    valid = 0,
    turns = 0,
    peak = 0;
  for (let i = 0; i < n; i++) {
    const inputsRng = seeded(Math.floor(seeds() * 2 ** 32)),
      launchRng = seeded(Math.floor(seeds() * 2 ** 32));
    const { options, gesture } = choose(i, inputsRng);
    const table = new DiceTable(options, () => {}, launchRng),
      index = gesture.index ?? 0;
    const die = table.bodies[index],
      initial = topFace(die.quaternion).value,
      initialY = die.position.y;
    table.launch(gesture);
    let untilContact = true,
      rotation = 0,
      height = die.position.y,
      result;
    for (let step = 0; step < 18 / DT && table.rolling; step++) {
      const speed = Math.hypot(die.angularVelocity.x, die.angularVelocity.z);
      result = table.step();
      if (untilContact) {
        const contact = table.world.contacts.some(
          (c) => c.bi === die || c.bj === die,
        );
        height = Math.max(height, die.position.y);
        if (contact) untilContact = false;
        else rotation += speed * DT;
      }
    }
    if (table.rolling) throw Error("Unsettled roll " + i);
    turns += rotation / (2 * Math.PI);
    peak += (height - initialY) * 16;
    if (table.invalidReason === "out") out++;
    else if (table.invalidReason === "cocked") cocked++;
    else {
      const v = result[index];
      faces[v - 1]++;
      valid++;
      if (v !== initial) changed++;
    }
  }
  console.log(
    JSON.stringify({
      version,
      seed,
      scenario: label,
      throws: n,
      valid,
      out,
      cocked,
      faces,
      changedPct: +((100 * changed) / valid).toFixed(2),
      meanFreeTumbleTurns: +(turns / n).toFixed(3),
      meanRiseMm: +(peak / n).toFixed(2),
    }),
  );
}
sample("default", 400, (_, r) => ({
  options: { ...DEFAULTS, material: "clear", surface: "felt" },
  gesture: { height: inputs.defaultHeight(r) },
}));
sample("directional", 360, (i, r) => {
  const options = {
    ...DEFAULTS,
    material: Object.keys(MATERIALS)[Math.floor(i / 45) % 4],
    surface: Object.keys(SURFACES)[Math.floor(i / 9) % 5],
    shape: Object.keys(EDGES)[Math.floor(i / 3) % 3],
    count: (i % 3) + 1,
  };
  const index = Math.floor(r() * options.count);
  const swipe = inputs.dragThrow((r() * 2 - 1) * 190, -(15 + r() * 185), 45);
  // Screen-relative swipe at the app's default camera azimuth.
  const a = 0.27,
    x = swipe.x * Math.cos(a) + swipe.z * Math.sin(a),
    z = -swipe.x * Math.sin(a) + swipe.z * Math.cos(a);
  return { options, gesture: { ...swipe, index, x, z } };
});
