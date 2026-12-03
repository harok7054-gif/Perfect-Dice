import test from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vec3 } from "cannon-es";
import { defaultHeight, dragThrow } from "../src/throw-input.js";
import { DiceTable, makeLaunch, topFace } from "../src/physics.js";
import {
  DEFAULTS,
  MATERIALS,
  SURFACES,
  EDGES,
  FACES,
  PIPS,
  TRAY,
  GRAVITY,
  DT,
  dieMass,
  dieSide,
  insideTray,
  MAX_LIFT,
  COLORS,
} from "../src/config.js";

function seeded(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
}
function finish(table, max = 18, inspect = () => {}) {
  let result;
  for (let n = 0; n < max / DT && table.rolling; n++) {
    result = table.step();
    inspect();
  }
  assert.equal(
    table.rolling,
    false,
    "round did not settle " + JSON.stringify(table.options),
  );
  return result;
}
test("six rendered pip layouts match vertical normals, including all opposites", () => {
  for (const { value, n } of FACES) {
    assert.equal(PIPS[value].length, value);
    const normal = new Vec3(...n);
    const q = new Quaternion().setFromVectors(normal, new Vec3(0, 1, 0));
    assert.equal(topFace(q).value, value);
    const opposite = FACES.find((f) => f.n.every((v, i) => v === -n[i]));
    assert.equal(value + opposite.value, 7);
  }
});
test("higher drag gives the expected free-flight apex in the actual integrator", () => {
  for (const h of [0.35, 1.5, MAX_LIFT]) {
    const t = new DiceTable({ ...DEFAULTS, count: 1 }, () => {}, seeded(32));
    assert.equal(makeLaunch(h, () => 0).vy, Math.sqrt(2 * GRAVITY * h));
    t.launch({ height: h });
    const b = t.bodies[0],
      start = b.position.y;
    let peak = start;
    while (b.velocity.y > 0) {
      t.step();
      peak = Math.max(peak, b.position.y);
    }
    assert.ok(
      Math.abs(peak - start - h) < DT * makeLaunch(h).vy * 0.65 + h * 0.015,
      "apex error exceeds integration tolerance",
    );
  }
});
function drop(surface, material) {
  const t = new DiceTable({ ...DEFAULTS, count: 1, surface, material });
  const b = t.bodies[0];
  const half = b.side / 2;
  b.position.set(0, half + 2, 0);
  b.quaternion.set(0, 0, 0, 1);
  b.wakeUp();
  t.rolling = true;
  let reachedFloor = false,
    peak = half;
  for (let i = 0; i < 240; i++) {
    t.step();
    if (b.position.y < half + 0.04) reachedFloor = true;
    if (reachedFloor) peak = Math.max(peak, b.position.y);
  }
  return peak - half;
}
test("steel and clear plastic rebound higher on hard granite than on felt", () => {
  for (const m of ["clear", "steel"])
    assert.ok(drop("granite", m) > drop("felt", m) + 0.14);
});
test("more resistive surfaces shorten a flat, non-tumbling slide", () => {
  function travel(surface) {
    const t = new DiceTable({ ...DEFAULTS, count: 1, surface });
    const b = t.bodies[0];
    b.position.set(-1, b.side / 2, 0);
    b.quaternion.set(0, 0, 0, 1);
    b.wakeUp();
    b.velocity.set(3.3, 0, 0);
    t.rolling = true;
    finish(t);
    return b.position.x + 1;
  }
  assert.ok(travel("neoprene") < travel("granite"));
});
test("rounded volume and material density set the rigid-body masses", () => {
  for (const m of Object.keys(MATERIALS))
    assert.ok(dieMass(m, "round") < dieMass(m, "crisp"));
  assert.ok(dieMass("steel", "soft") > 5 * dieMass("clear", "soft"));
  assert.ok(dieMass("wood", "soft") < dieMass("solid", "soft"));
});
test("180 physical configurations settle, score their actual faces or reject the entire round", () => {
  let seed = 100,
    cases = 0;
  const seen = new Set(),
    impacts = new Set();
  for (const material of Object.keys(MATERIALS))
    for (const surface of Object.keys(SURFACES))
      for (const shape of Object.keys(EDGES))
        for (const count of [1, 2, 3]) {
          const rng = seeded(++seed);
          const table = new DiceTable(
            { material, surface, shape, count, color: DEFAULTS.color },
            (e) => impacts.add(e.kind),
            rng,
          );
          table.launch({
            height: 0.65 + (MAX_LIFT - 0.65) * rng(),
            x: (rng() - 0.5) * 9,
            z: (rng() - 0.5) * 8,
          });
          const result = finish(table);
          cases++;
          if (table.invalidReason) {
            assert.equal(result, null);
            assert.ok(["out", "cocked"].includes(table.invalidReason));
            continue;
          }
          assert.equal(result.length, count);
          result.forEach((v, i) => {
            const face = topFace(table.bodies[i].quaternion);
            assert.equal(v, face.value);
            assert.ok(face.alignment >= 0.965);
            const p = table.bodies[i].position;
            assert.ok(insideTray(p.x, p.z));
            seen.add(v);
          });
          assert.ok(result.reduce((a, b) => a + b) >= count);
        }
  assert.equal(cases, 180);
  assert.equal(seen.size, 6);
  // An ordinary throw may stay in the tray. The outward-flick test exercises
  // the desk impact through the public launch path.
  for (const kind of ["dice", "floor", "wall"]) assert.ok(impacts.has(kind));
});
test("hard-surface multi-die regression, repeated throw and mid-roll reset", () => {
  const options = {
    ...DEFAULTS,
    surface: "granite",
    material: "steel",
    shape: "round",
    count: 3,
  };
  for (const seed of [1, 3, 4, 11, 22, 30, 43]) {
    const table = new DiceTable(options, () => {}, seeded(seed));
    table.launch({ height: 1.9 });
    finish(table);
    table.launch({ index: 1, height: 2.2, held: 0.3, x: 1, z: -1 });
    assert.equal(table.launch(), false);
    finish(table);
    table.launch();
    table.step();
    table.reset(DEFAULTS);
    assert.equal(table.rolling, false);
    assert.equal(table.bodies.length, 1);
    assert.deepEqual(
      table.bodies.map((b) => topFace(b.quaternion).value),
      [5],
    );
  }
});
test("clicking one die applies the initial impulse only to that die", () => {
  const t = new DiceTable({ ...DEFAULTS, count: 2 }, () => {}, seeded(12));
  t.launch({ index: 1, height: 0.9 });
  assert.ok(t.bodies[1].velocity.y > 0);
  assert.equal(t.bodies[0].velocity.length(), 0);
  assert.equal(t.bodies[0].angularVelocity.length(), 0);
});

test("a slow rail strike settles without a second launch impulse", () => {
  const t = new DiceTable({ ...DEFAULTS, surface: "granite" });
  const b = t.bodies[0];
  const half = b.side / 2;
  b.position.set(TRAY.x - half - 0.005, half + 0.001, 0);
  b.quaternion.set(0, 0, 0, 1);
  b.velocity.set(3, 0, 0);
  b.wakeUp();
  t.rolling = true;
  let hitRail = false,
    peak = b.position.y;
  const result = finish(t, 8, () => {
    hitRail ||= t.world.contacts.some(
      (c) => c.bi.kind === "wall" || c.bj.kind === "wall",
    );
    peak = Math.max(peak, b.position.y);
  });
  assert.ok(hitRail);
  assert.ok(peak < half + 0.08);
  assert.deepEqual(result, [1]);
});

test("a legal outward drag can clear the rim; the next throw respawns the full set", () => {
  const opts = { ...DEFAULTS, count: 2 };
  const contacts = new Set();
  const t = new DiceTable(opts, (e) => contacts.add(e.kind), seeded(1));
  const b = t.bodies[1];
  b.position.set(TRAY.x - b.side / 2 - 0.025, b.side / 2 + 0.001, 0);
  b.quaternion.set(0, 0, 0, 1);
  t.launch({
    index: 1,
    height: MAX_LIFT,
    held: (MAX_LIFT - 0.32) * 0.43,
    x: 6.5,
  });
  assert.equal(finish(t), null);
  assert.equal(t.invalidReason, "out");
  assert.ok(contacts.has("desk"));
  assert.ok(b.position.y < 0.4);
  t.launch({ index: 1, height: 1.15 });
  assert.equal(t.invalidReason, null);
  assert.deepEqual(t.options, opts);
  for (const die of t.bodies) {
    assert.ok(insideTray(die.position.x, die.position.z, -0.5));
    assert.ok(die.velocity.y > 0);
  }
  assert.ok(finish(t));
});

test("bounded throw energy and infrequent exits on repeated default button rolls", () => {
  assert.equal(DEFAULTS.count, 1);
  assert.equal(makeLaunch(99).height, MAX_LIFT);
  const rng = seeded(37077);
  let outs = 0,
    cocked = 0;
  for (let group = 0; group < 80; group++) {
    const t = new DiceTable(DEFAULTS, () => {}, rng);
    for (let attempt = 0; attempt < 5; attempt++) {
      t.launch();
      finish(t);
      if (t.invalidReason === "out") outs++;
      if (t.invalidReason === "cocked") cocked++;
    }
  }
  assert.ok(outs <= 4, "more than 1% exits on this fixed sequence");
  assert.ok(cocked < 20);
  console.log("Default button, 400 rolls:", {
    valid: 400 - outs - cocked,
    out: outs,
    cocked,
  });
});

test("each body color has distinct enamel with at least 6:1 nominal contrast", () => {
  function lum(hex) {
    const rgb = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  }
  for (const { hex, pip, rim } of COLORS) {
    const [a, b] = [lum(hex), lum(pip)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 6, hex);
    assert.ok(Math.abs(lum(pip) - lum(rim)) > 0.65);
  }
});

test("count changes the collision hull, mass, initial height and inertia together", () => {
  const one = new DiceTable(DEFAULTS);
  const base = one.bodies[0];
  for (const count of [1, 2, 3]) {
    const table = new DiceTable({ ...DEFAULTS, count });
    const side = dieSide(count);
    assert.ok(side >= 0.78 && side < 1);
    if (count > 1) assert.ok(side < dieSide(count - 1));
    for (const b of table.bodies) {
      assert.equal(b.side, side);
      assert.ok(Math.abs(b.position.y - side / 2) < 0.002);
      const farthest = Math.max(...b.shapes[0].vertices.map((p) => p.x));
      assert.ok(Math.abs(farthest - side / 2) < 1e-8);
      assert.ok(Math.abs(b.mass / base.mass - (side / base.side) ** 3) < 1e-8);
      assert.ok(
        Math.abs(b.inertia.x / base.inertia.x - (side / base.side) ** 5) < 1e-8,
      );
    }
  }
});
test("tap, button and swipe heights use the new range and stronger vertical response", () => {
  assert.equal(
    defaultHeight(() => 0),
    2.65,
  );
  assert.ok(Math.abs(defaultHeight(() => 1) - 3.6) < 1e-12);
  assert.ok(dragThrow(0, -45, 45).height > 2.25);
  assert.equal(dragThrow(62, -300, 45).height, MAX_LIFT);
  const swipe = dragThrow(21, -30, 45);
  assert.ok(swipe.x > 0.8 && swipe.z < 0 && swipe.held < swipe.height);
  const t = new DiceTable(DEFAULTS, () => {}, seeded(42));
  t.launch();
  assert.ok(t.bodies[0].velocity.y >= Math.sqrt(2 * GRAVITY * 2.65));
});
