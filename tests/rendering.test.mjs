import test from "node:test";
import assert from "node:assert/strict";
import {
  Box3,
  OrthographicCamera,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { Stage } from "../src/stage.js";
import { shadowCenter, shadowState, projectedOutline } from "../src/shadows.js";
import { rackSlot } from "../src/yacht-geometry.js";
import { createYachtTable } from "../src/yacht-table-model.js";
import { TRAY } from "../src/config.js";

test("the smallest dice keep a finger-sized target on a narrow screen", () => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 20);
  camera.position.z = 6;
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const host = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 320 }),
  };
  const stage = {
    host,
    camera,
    ray: new Raycaster(),
    box: new Box3(
      new Vector3(-0.51, -0.51, -0.51),
      new Vector3(0.51, 0.51, 0.51),
    ),
    bodies: [-1.4, 0, 1.4].map((x) => ({
      position: new Vector3(x, 0, 0),
      quaternion: new Quaternion(),
      side: 0.78,
    })),
  };
  const hit = (x, touch) => Stage.prototype.hit.call(stage, x, 160, touch);
  assert.equal(hit(160, false), 1);
  assert.equal(hit(180, false), null);
  assert.equal(hit(180, true), 1);
  assert.equal(hit(188, true), null);
  assert.equal(hit(197, true), 2);
});

test("a raised die casts down-light and loses contact shadow as it leaves the floor", () => {
  const side = 0.78,
    low = { x: 0, y: side / 2, z: 0 },
    high = { x: 0, y: 3.5, z: 0 };
  const rest = shadowState(low, side, true),
    air = shadowState(high, side, true);
  assert.equal(rest.gap, 0);
  assert.ok(air.contactOpacity < rest.contactOpacity * 0.05);
  assert.ok(air.opacity < rest.opacity && air.opacity > 0.35);
  const a = shadowCenter(low, 0),
    b = shadowCenter(high, 0);
  assert.ok(b.x > a.x && b.z < a.z);
  assert.equal(
    shadowState({ x: TRAY.x + 1, y: 0.2, z: 0 }, side, false).groundY,
    TRAY.base,
  );
});
test("directional shadow silhouette rotates with its die", () => {
  const base = projectedOutline(new Quaternion(), 0.115);
  const rotated = projectedOutline(
    new Quaternion().setFromAxisAngle(new Vector3(1, 1, 0).normalize(), 0.64),
    0.115,
  );
  assert.ok(base.length >= 4 && rotated.length >= 4);
  assert.notDeepEqual(rotated, base);
  assert.ok([...base, ...rotated].every((p) => Number.isFinite(p.x + p.z)));
});

test("the five selectable Yacht slots open onto their actual raised seats", () => {
  const table = createYachtTable(null);
  table.updateMatrixWorld(true);
  const topAt = (x, z) => {
    const ray = new Raycaster(new Vector3(x, 8, z), new Vector3(0, -1, 0));
    return ray.intersectObject(table, true)[0]?.point.y;
  };
  assert.ok(Math.abs(topAt(0, 0)) < 0.0001);
  for (let i = 0; i < 5; i++) {
    const { x, y, z } = rackSlot(i);
    assert.ok(Math.abs(topAt(x, z) - y) < 0.0001);
    if (i < 4) assert.ok(topAt((x + rackSlot(i + 1).x) / 2, z) > y);
  }
  table.traverse((m) => {
    m.geometry?.dispose();
    m.material?.dispose();
  });
});
