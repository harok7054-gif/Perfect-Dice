import assert from "node:assert/strict";
import test from "node:test";
import { DiceAudio } from "../src/audio.js";

function studio() {
  const audio = new DiceAudio();
  const oscillators = [];
  const noise = [];
  const panners = [];
  const param = () => ({
    setValueAtTime(value) {
      this.value = value;
    },
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const node = () => ({
    connect(target) {
      return target;
    },
    disconnect() {
      this.disconnected = true;
    },
    start() {},
    stop() {},
  });
  const context = {
    currentTime: 0,
    sampleRate: 48000,
    state: "running",
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createStereoPanner() {
      const output = { ...node(), pan: param() };
      panners.push(output);
      return output;
    },
    createOscillator() {
      const oscillator = { ...node(), frequency: param() };
      oscillators.push(oscillator);
      return oscillator;
    },
    createBufferSource() {
      const source = node();
      noise.push(source);
      return source;
    },
  };
  audio.context = context;
  audio.effects = node();
  return { audio, context, noise, oscillators, panners };
}

test("cup walls, felt landings and die clicks have distinct resonances at the same instant", () => {
  const { audio, oscillators, panners } = studio();
  function notes(kind) {
    const first = oscillators.length;
    audio.impact({
      kind,
      surface: "felt",
      material: "solid",
      speed: 5,
      pan: 0.8,
    });
    return oscillators.slice(first).map((node) => node.frequency.value);
  }
  assert.ok(notes("cup").some((hz) => hz >= 297 && hz <= 366));
  assert.equal(notes("cup").length, 0); // Duplicate manifold contacts are one knock.
  assert.ok(notes("floor").some((hz) => hz >= 145 && hz <= 179));
  assert.equal(notes("dice").length, 3);
  assert.ok(panners.every((output) => output.pan.value > 0.6));
  audio.pauseEffects();
  assert.ok(panners.every((output) => output.disconnected));
});

test("rolling produces edges from angular travel, scraping from translation, and silence at rest", () => {
  function sample(speed, spin) {
    const s = studio();
    for (let i = 0; i <= 120; i++) {
      s.context.currentTime = i / 120;
      s.audio.roll({
        material: "wood",
        surface: "felt",
        speed,
        spin,
        pan: -0.5,
      });
    }
    return s;
  }
  const still = sample(0, 0);
  assert.equal(still.noise.length + still.oscillators.length, 0);
  const sliding = sample(4, 0);
  assert.equal(sliding.oscillators.length, 0);
  assert.ok(sliding.noise.length >= 7 && sliding.noise.length <= 13);
  const slow = sample(2, 3);
  const fast = sample(4, 12);
  assert.ok(slow.oscillators.length > 0);
  assert.ok(fast.oscillators.length >= 2 * slow.oscillators.length);
  assert.equal(fast.panners.length, 1);
  assert.ok(fast.panners[0].pan.value < 0);
  fast.audio.roll(null);
  assert.ok(fast.panners[0].disconnected);
  assert.equal(fast.audio.rollVoice, null);
  const before = [fast.noise.length, fast.oscillators.length];
  fast.audio.stopRoll();
  fast.context.state = "suspended";
  fast.audio.roll({ speed: 4, spin: 10 });
  assert.deepEqual([fast.noise.length, fast.oscillators.length], before);
});
