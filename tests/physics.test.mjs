import test from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vec3 } from "cannon-es";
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
  footprint,
} from "../src/config.js";

function seeded(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
}
function finish(table, max = 18, inspect = () => {}) {
  let result;
  for (let n = 0; n < max / DT && !result; n++) {
    result = table.step();
    inspect();
  }
  assert.ok(
    result,
    "Dice should physically settle in " + JSON.stringify(table.options),
  );
  return result;
}
function inside(b) {
  for (const [i, [x, z]] of footprint().entries()) {
    const [u, v] = outline[(i + 1) % 8],
      length = Math.hypot(u - x, v - z);
    assert.ok(
      ((u - x) * (b.position.z - z) - (v - z) * (b.position.x - x)) / length >
        -0.012,
      "center escaped",
    );
  }
  assert.ok(b.position.y > 0.35, "die fell through tray");
}
const outline = footprint();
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
  for (const h of [0.35, 1.5, 3.25]) {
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
      Math.abs(peak - start - h) < 0.095,
      "apex error exceeds integration tolerance",
    );
  }
});
function drop(surface, material) {
  const t = new DiceTable({ ...DEFAULTS, count: 1, surface, material });
  const b = t.bodies[0];
  b.position.set(0, 2.5, 0);
  b.quaternion.set(0, 0, 0, 1);
  b.wakeUp();
  t.rolling = true;
  let reachedFloor = false,
    peak = 0.5;
  for (let i = 0; i < 240; i++) {
    t.step();
    if (b.position.y < 0.54) reachedFloor = true;
    if (reachedFloor) peak = Math.max(peak, b.position.y);
  }
  return peak - 0.5;
}
test("steel and clear plastic rebound higher on hard granite than on felt", () => {
  for (const m of ["clear", "steel"])
    assert.ok(drop("granite", m) > drop("felt", m) + 0.14);
});
test("more resistive surfaces shorten a flat, non-tumbling slide", () => {
  function travel(surface) {
    const t = new DiceTable({ ...DEFAULTS, count: 1, surface });
    const b = t.bodies[0];
    b.position.set(-1, 0.5, 0);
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
test("180 physical configurations stay in the octagon and report their own final top faces", () => {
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
            height: 0.65 + 2.6 * rng(),
            x: (rng() - 0.5) * 9,
            z: (rng() - 0.5) * 8,
          });
          let steps = 0;
          const result = finish(table, 18, () => {
            if (++steps % 8 === 0) table.bodies.forEach(inside);
          });
          assert.equal(result.length, count);
          result.forEach((v, i) => {
            const face = topFace(table.bodies[i].quaternion);
            assert.equal(v, face.value);
            assert.ok(face.alignment >= 0.965);
            seen.add(v);
          });
          assert.ok(result.reduce((a, b) => a + b) >= count);
          cases++;
        }
  assert.equal(cases, 180);
  assert.equal(seen.size, 6);
  assert.deepEqual([...impacts].sort(), ["dice", "floor", "wall"]);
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
    assert.equal(table.bodies.length, 2);
    assert.deepEqual(
      table.bodies.map((b) => topFace(b.quaternion).value),
      [5, 3],
    );
  }
});
test("clicking one die applies the initial impulse only to that die", () => {
  const t = new DiceTable(DEFAULTS, () => {}, seeded(12));
  t.launch({ index: 1, height: 0.9 });
  assert.ok(t.bodies[1].velocity.y > 0);
  assert.equal(t.bodies[0].velocity.length(), 0);
  assert.equal(t.bodies[0].angularVelocity.length(), 0);
});
