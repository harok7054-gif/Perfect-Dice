import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, dieSide, contactPair } from "../src/config.js";
import {
  CupThrow,
  yachtOptions,
  yachtLink,
  linkedDice,
} from "../src/yacht-throw.js";
import {
  CATEGORIES,
  YachtMatch,
  scoreHand,
  isYacht,
  totals,
  computerChoice,
} from "../src/yacht-rules.js";
import {
  insideYacht,
  rackSlot,
  YACHT_RAIL_HEIGHT,
  yachtFootprint,
} from "../src/yacht-geometry.js";
import { DiceTable, topFace } from "../src/physics.js";

const all = [0, 1, 2, 3, 4],
  sixes = [6, 6, 6, 6, 6];
function rng(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
function accept(m, hand) {
  assert.ok(m.startRoll());
  assert.ok(m.finishRoll(hand));
}
function finishCup(cup) {
  for (let i = 0; i < 4000; i++) {
    const r = cup.advance();
    if (r) return r;
  }
  assert.fail("cup sequence did not settle");
}
test("Yacht returns fast throws from every straight and rounded wall, even above the rim", () => {
  const table = new DiceTable({ ...yachtOptions(DEFAULTS), count: 1 });
  const [die] = table.bodies;
  const outline = yachtFootprint();
  for (const [i, [x, z]] of outline.entries()) {
    const [u, v] = outline[(i + 1) % outline.length];
    const length = Math.hypot(u - x, v - z);
    const nx = (v - z) / length;
    const nz = (x - u) / length;
    for (const [height, speed] of [
      [die.side, 22],
      [YACHT_RAIL_HEIGHT + 1.3, 22],
      [YACHT_RAIL_HEIGHT + 1.3, 190], // Cross the wall in one integration step.
    ]) {
      table.beginRoll();
      die.position.set((x + u) / 2 - nx * 1.2, height, (z + v) / 2 - nz * 1.2);
      die.quaternion.set(0, 0, 0, 1);
      die.aabbNeedsUpdate = true;
      die.wakeUp();
      die.velocity.set(speed * nx, 1, speed * nz);
      die.angularVelocity.set(1.5, 4, -1.3);
      let reflected = false;
      for (let step = 0; step < 36; step++) {
        table.step(false);
        assert.ok(insideYacht(die.position.x, die.position.z));
        if (die.velocity.x * nx + die.velocity.z * nz < -0.5)
          reflected = true;
      }
      assert.ok(reflected, `no inward rebound on edge ${i} at height ${height}, speed ${speed}`);
    }
  }
});
test("Yacht keeps the Studio die style and scales its five dice down by ten percent", () => {
  assert.deepEqual(DEFAULTS, {
    material: "solid",
    color: "#86ced2",
    shape: "soft",
    count: 1,
    surface: "neoprene",
  });
  const studio = {
    material: "steel",
    color: "#ff6f61",
    shape: "round",
    surface: "granite",
    count: 3,
  };
  assert.equal(yachtLink(DEFAULTS), "#yacht");
  assert.deepEqual(linkedDice(yachtLink(studio)), {
    material: "steel",
    color: "#ff6f61",
    shape: "round",
    count: 3,
  });
  assert.deepEqual(linkedDice("#yacht?material=X&count=4"), {});
  const options = yachtOptions(studio);
  studio.color = "#444548";
  assert.deepEqual(options, {
    material: "steel",
    color: "#ff6f61",
    shape: "round",
    side: dieSide(3) * 0.9,
    count: 5,
    surface: "felt",
    trayStyle: "yacht",
  });
  const t = new CupThrow(options);
  assert.equal(t.dice.length, 5);
  assert.ok(t.dice.every((d) => d.side === dieSide(3) * 0.9));
  assert.equal(
    t.engine.floorPair.friction,
    contactPair("steel", "felt").friction,
  );
});
test("2020 Yacht scoring on every ordered five-die hand, including five as a full house", () => {
  const hist = Array(12).fill(0),
    maxima = Array(12).fill(0);
  for (let x = 0; x < 6 ** 5; x++) {
    const hand = Array.from(
      { length: 5 },
      (_, i) => (Math.floor(x / 6 ** i) % 6) + 1,
    );
    const points = scoreHand(hand);
    points.forEach((n, i) => {
      if (n) hist[i]++;
      maxima[i] = Math.max(n, maxima[i]);
    });
  }
  assert.deepEqual(maxima, [5, 10, 15, 20, 25, 30, 30, 30, 30, 15, 30, 50]);
  assert.deepEqual(hist.slice(7), [156, 306, 1200, 240, 6]);
  assert.deepEqual(scoreHand(sixes), [0, 0, 0, 0, 0, 30, 30, 30, 30, 0, 0, 50]);
  assert.deepEqual(scoreHand([4, 4, 4, 5, 5]).slice(6), [22, 0, 22, 0, 0, 0]);
  assert.equal(totals([3, 6, 9, 12, 15, 18, ...Array(6).fill(null)]).bonus, 35);
  assert.equal(totals([2, 6, 9, 12, 15, 18, ...Array(6).fill(null)]).bonus, 0);
  assert.equal(totals(maxima).total, 325);
});
test("holds, release, invalid throw, early scoring, single-use zero and turn limits", () => {
  const m = new YachtMatch("local");
  assert.equal(m.record(0), false);
  accept(m, [1, 2, 3, 4, 5]);
  assert.ok(m.toggle(0));
  assert.ok(m.toggle(4));
  assert.ok(m.toggle(4));
  assert.deepEqual(m.startRoll(), [1, 2, 3, 4]);
  assert.equal(m.startRoll(), null);
  assert.equal(m.record(8), false);
  assert.equal(m.finishRoll(null), false);
  assert.equal(m.rolls, 1);
  assert.deepEqual(m.startRoll(), [1, 2, 3, 4]);
  m.finishRoll([null, 1, 1, 2, 3]);
  assert.deepEqual(m.values, [1, 1, 1, 2, 3]);
  for (const i of [1, 2, 3, 4]) m.toggle(i);
  assert.equal(m.canRoll(), false);
  m.toggle(3);
  accept(m, [null, null, null, 6, null]);
  assert.equal(m.rolls, 3);
  assert.equal(m.toggle(1), false);
  assert.equal(m.canRoll(), false);
  assert.ok(m.record(11));
  assert.equal(m.sheets[0][11], 0);
  assert.equal(m.player, 1);
  accept(m, sixes);
  assert.ok(m.record(11));
  accept(m, sixes);
  assert.equal(m.record(11), false);
});
test("both players complete 12 turns and get a joint score when tied", () => {
  const m = new YachtMatch("local");
  for (let i = 0; i < 12; i++)
    for (let p = 0; p < 2; p++) {
      assert.equal(m.round, i + 1);
      assert.equal(m.player, p);
      accept(m, Array(5).fill((i % 6) + 1));
      assert.ok(m.record(i));
    }
  assert.equal(m.phase, "finished");
  assert.equal(m.startRoll(), null);
  assert.equal(totals(m.sheets[0]).total, totals(m.sheets[1]).total);
});
test("computer uses only its hand and sheet and completes a game with legal choices", () => {
  const m = new YachtMatch(),
    r = rng(8001);
  let useChance = false;
  while (!m.done) {
    const selected = m.startRoll(useChance);
    useChance = false;
    assert.ok(selected);
    const faces = Array(5).fill(null);
    for (const i of selected) faces[i] = Math.floor(r() * 6) + 1;
    m.finishRoll(faces);
    const action = computerChoice(m);
    if (action.chance) useChance = true;
    else if (action.hold) {
      assert.ok(m.rolls < 3 && action.hold.some((v) => !v));
      m.held = action.hold;
    } else assert.ok(m.record(action.slot));
  }
  assert.ok(m.sheets.every((sheet) => sheet.every(Number.isInteger)));
});
test("the same five dice collide inside an open cup, leave its mouth and settle on felt", () => {
  for (const [material, count, seed] of [
    ["solid", 1, 81],
    ["clear", 2, 53],
    ["wood", 3, 171],
    ["steel", 1, 15],
  ]) {
    const audible = new Set();
    const s = new CupThrow(
      yachtOptions({ ...DEFAULTS, material, count }),
      (e) => audible.add(e.kind),
      rng(seed),
    );
    const game = new YachtMatch();
    const dice = s.dice.slice();
    const inside = (b) => s.contains(b);
    assert.ok(dice.every(inside));
    assert.ok(s.view.every((v) => v.inCup && !v.hidden));
    assert.ok(s.vessel.shapes.length > 8);
    s.begin(game.startRoll());
    const contacts = new Set();
    const crossed = new Set();
    let onFelt = false,
      tipped = false,
      first;
    for (let k = 0; k < 4000 && !first; k++) {
      const before = dice.map(inside);
      first = s.advance();
      assert.ok(dice.every((b) => insideYacht(b.position.x, b.position.z)));
      if (s.settlePasses === 0) {
        if (s.phase === "shaking") assert.ok(dice.every(inside));
        for (const [i, b] of dice.entries()) {
          assert.equal(b.world, s.world);
          assert.equal(s.dice[i], b);
          if (s.cup && before[i] && !inside(b)) {
            const local = s.vessel.pointToLocalFrame(b.position);
            if (local.y >= 0) crossed.add(i);
          }
        }
        if (s.phase === "shaking")
          for (const c of s.world.contacts) {
            if (c.bi.kind === "dice" && c.bj.kind === "dice")
              contacts.add("dice");
            if (
              (c.bi === s.vessel && c.si !== s.vessel.shapes[0]) ||
              (c.bj === s.vessel && c.sj !== s.vessel.shapes[0])
            )
              contacts.add("wall");
          }
        if (s.cup?.tilt > Math.PI / 2) tipped = true;
        if (s.rollingSound()) onFelt = true;
      }
    }
    assert.ok(first?.faces);
    assert.deepEqual([...contacts].sort(), ["dice", "wall"]);
    assert.equal(crossed.size, 5);
    assert.ok(tipped && onFelt);
    assert.ok(["cup", "dice", "floor"].every((k) => audible.has(k)));
    assert.equal(s.rollingSound(), null);
    game.finishRoll(first.faces);
    assert.deepEqual(
      first.faces,
      s.dice.map((b) => topFace(b.quaternion).value),
    );
    for (const i of [0, 1, 2, 4]) game.toggle(i);
    const original = snapshotDice(s.dice[1]);
    s.showHeld(game.held);
    const slot = rackSlot(1),
      parked = snapshotDice(s.dice[1]);
    assert.equal(s.view[1].position.x, slot.x);
    assert.equal(s.view[1].position.z, slot.z);
    assert.equal(s.view[1].position.y, slot.y + s.dice[1].side / 2);
    assert.ok(s.view[1].racked && !s.view[1].hidden);
    s.begin(game.startRoll());
    const second = finishCup(s);
    game.finishRoll(second.faces);
    assert.deepEqual(snapshotDice(s.dice[1]), parked);
    assert.equal(s.world.bodies.filter((b) => b.kind === "dice").length, 1);
    for (const i of [0, 1, 2, 4]) assert.equal(game.values[i], first.faces[i]);
    game.toggle(1);
    s.showHeld(game.held);
    assert.deepEqual(s.dice[1].quaternion.toArray(), original[1]);
    assert.ok(insideYacht(s.dice[1].position.x, s.dice[1].position.z, s.dice[1].side * .8));
    if (Math.hypot(original[0][0] - s.dice[3].position.x, original[0][2] - s.dice[3].position.z) >
        Math.SQRT2 * s.dice[1].side) assert.deepEqual(snapshotDice(s.dice[1]), original);
    s.newHand();
    assert.ok(s.view.every((v) => v.inCup && !v.racked));
    s.restoreHand(game.values, game.held);
    assert.deepEqual(
      s.dice.map((b) => topFace(b.quaternion).value),
      game.values,
    );
  }
});
function snapshotDice(b) {
  return [b.position.toArray(), b.quaternion.toArray()];
}

test("a full 24-turn physical cup game reaches the final totals with both score sheets filled", () => {
  const match = new YachtMatch(),
    cup = new CupThrow(yachtOptions(DEFAULTS), () => {}, rng(20261203));
  let throws = 0,
    corrections = 0;
  let useChance = false;
  while (!match.done) {
    const indices = match.startRoll(useChance);
    if (useChance) cup.showHeld(match.held);
    useChance = false;
    assert.ok(indices);
    assert.ok(cup.begin(indices));
    const hand = finishCup(cup);
    corrections += cup.settlePasses;
    assert.ok(++throws < 100);
    if (!match.finishRoll(hand.faces)) continue;
    const decision = computerChoice(match);
    if (decision.chance) useChance = true;
    else if (decision.hold) {
      match.held = decision.hold;
      cup.showHeld(decision.hold);
    } else {
      assert.ok(match.record(decision.slot));
      if (!match.done) cup.newHand();
    }
  }
  assert.equal(match.turn, 24);
  assert.ok(match.sheets.every((sheet) => sheet.every(Number.isInteger)));
  console.log("Physical Yacht match", {
    throws,
    corrections,
    totals: match.sheets.map((s) => totals(s).total),
  });
});

test("remaining normal throws, optional four-of-a-kind chance, retries and independent players", () => {
  const m = new YachtMatch();
  const four = [1, 4, 4, 4, 4];
  assert.equal(m.rollsLeft, 3);
  assert.equal(m.startRoll(true), null);
  assert.ok(m.startRoll());
  assert.equal(m.rollsLeft, 2);
  assert.equal(m.finishRoll(null), false);
  assert.equal(m.rollsLeft, 3);
  for (let roll = 1; roll <= 3; roll++) {
    accept(m, four);
    assert.equal(m.rollsLeft, 3 - roll);
    assert.equal(m.chanceDie, roll === 3 ? 0 : -1);
  }
  assert.equal(m.startRoll(), null);
  assert.ok(m.record(7)); // Decline and save it for a later turn.
  assert.deepEqual(m.chanceUsed, [false, false]);
  for (let i = 0; i < 3; i++) accept(m, four);
  assert.ok(m.computer);
  assert.deepEqual(computerChoice(m), { chance: true });
  assert.deepEqual(m.startRoll(true), [0]);
  assert.equal(m.rollsLeft, 0);
  assert.equal(m.finishRoll(null), false);
  assert.deepEqual(m.chanceUsed, [false, false]);
  assert.equal(m.rollsLeft, 0);
  assert.deepEqual(m.startRoll(), [0]);
  assert.ok(m.finishRoll([4, null, null, null, null]));
  assert.ok(isYacht(m.values));
  assert.deepEqual(m.chanceUsed, [false, true]);
  assert.equal(m.rollsLeft, 0);
  assert.equal(m.startRoll(true), null);
  assert.ok(m.record(11));
  assert.equal(m.rollsLeft, 3);
  for (let i = 0; i < 3; i++) accept(m, four);
  assert.deepEqual(m.startRoll(true), [0]);
  assert.ok(m.finishRoll([2, null, null, null, null]));
  assert.equal(isYacht(m.values), false);
  assert.equal(m.chanceDie, -1);
  assert.deepEqual(m.chanceUsed, [true, true]);
});

test("the extra die has one winning face out of six and is offered only for an open Yacht", () => {
  let wins = 0;
  for (let face = 1; face <= 6; face++) {
    const m = new YachtMatch("local");
    for (let i = 0; i < 3; i++) accept(m, [5, 5, 5, 5, 2]);
    assert.deepEqual(m.startRoll(true), [4]);
    assert.ok(m.finishRoll([null, null, null, null, face]));
    wins += Number(isYacht(m.values));
    assert.equal(m.canRoll(), false);
  }
  assert.equal(wins, 1);
  const m = new YachtMatch();
  for (let i = 0; i < 3; i++) accept(m, [2, 2, 2, 2, 3]);
  m.sheets[0][11] = 0;
  assert.equal(m.chanceDie, -1);
  m.sheets[0][11] = null;
  m.values = sixes;
  assert.equal(m.chanceDie, -1);
  m.values = [1, 1, 1, 2, 2];
  assert.equal(m.chanceDie, -1);
  assert.equal(isYacht([null, null, null, null, null]), false);
});

test("only Yacht dampens felt rebounds and reduces die and rail friction", () => {
  for (const material of ["solid", "clear", "wood", "steel"]) {
    const opts = { ...DEFAULTS, material, surface: "felt" };
    const studio = new DiceTable(opts);
    const yacht = new DiceTable(yachtOptions(opts));
    assert.equal(studio.floorPair.restitution, contactPair(material, "felt").restitution);
    assert.equal(yacht.floorPair.restitution, studio.floorPair.restitution * .45);
    assert.equal(yacht.dicePair.restitution, studio.dicePair.restitution * .50);
    assert.equal(yacht.dicePair.friction, studio.dicePair.friction * .45);
    assert.equal(yacht.railPair.friction, studio.railPair.friction * .28);
  }
});

test("stacked and edge-balanced dice clear the felt without reloading, and rack returns avoid an occupied spot", () => {
  const cup = new CupThrow(yachtOptions(DEFAULTS), () => {}, rng(1150));
  const faces = [1, 2, 3, 4, 5];
  cup.restoreHand(faces, [false, false, false, false, true]);
  const parked = snapshotDice(cup.dice[4]);
  const ids = [0, 1, 2, 3];
  cup.begin(ids);
  cup.world.removeBody(cup.vessel);
  cup.cup = null;
  cup.time = cup.loadTime + 5;
  const [base, stacked, edge, other] = cup.dice;
  const side = base.side;
  const positions = [[0, side / 2, 0], [0, side * 1.5, 0], [4.06, side / 2, 0], [-2, side / 2, -1]];
  for (const i of ids) {
    const b = cup.dice[i];
    cup.world.addBody(b);
    b.position.set(...positions[i]);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.allowSleep = true;
    b.sleep();
  }
  const landed = finishCup(cup);
  assert.ok(landed.faces);
  assert.ok(cup.settlePasses >= 1);
  assert.deepEqual(snapshotDice(cup.dice[4]), parked);
  assert.equal(landed.faces[0], faces[0]);
  assert.equal(landed.faces[3], faces[3]);
  assert.equal(other.position.x, -2);
  assert.ok([base, stacked, edge, other].every((b) =>
    insideYacht(b.position.x, b.position.z, side * .8) &&
    Math.abs(b.position.y - side / 2) < side * .045 &&
    topFace(b.quaternion).alignment >= .99));
  cup.showHeld([true, false, false, false, true]);
  other.position.copy(cup.tablePoses[0].position);
  cup.showHeld([false, false, false, false, true]);
  assert.ok(Math.hypot(base.position.x - other.position.x, base.position.z - other.position.z) > side);
  assert.equal(topFace(base.quaternion).value, faces[0]);
  assert.deepEqual(snapshotDice(cup.dice[4]), parked);
});
