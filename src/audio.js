// Original synthesized score and impact sounds. The browser generates every sample.
const DICE = {
  clear: {
    mass: 0.0048,
    modes: [
      [1100, 1, 0.052],
      [2290, 0.43, 0.039],
      [3420, 0.24, 0.026],
    ],
    edge: 3400,
  },
  solid: {
    mass: 0.0044,
    modes: [
      [810, 1, 0.04],
      [1710, 0.41, 0.03],
      [2840, 0.23, 0.022],
    ],
    edge: 2650,
  },
  wood: {
    mass: 0.0026,
    modes: [
      [485, 1, 0.045],
      [935, 0.52, 0.034],
      [1580, 0.22, 0.025],
    ],
    edge: 1830,
  },
  steel: {
    mass: 0.032,
    modes: [
      [1430, 1, 0.155],
      [2385, 0.55, 0.182],
      [3780, 0.34, 0.113],
      [5280, 0.18, 0.078],
    ],
    edge: 4650,
  },
};

// Mode triples are resonant frequency (Hz), relative amplitude, decay (seconds).
const SURFACES = {
  wood: {
    ring: 0.7,
    snap: 0.75,
    cutoff: 2200,
    contact: 0.026,
    modes: [
      [255, 1, 0.078],
      [516, 0.38, 0.048],
    ],
  },
  neoprene: {
    ring: 0.16,
    snap: 0.34,
    cutoff: 890,
    contact: 0.034,
    modes: [
      [127, 1, 0.057],
      [264, 0.24, 0.039],
    ],
  },
  felt: {
    ring: 0.09,
    snap: 0.29,
    cutoff: 740,
    contact: 0.04,
    modes: [
      [162, 0.82, 0.04],
      [316, 0.17, 0.029],
    ],
  },
  leather: {
    ring: 0.29,
    snap: 0.57,
    cutoff: 1550,
    contact: 0.032,
    modes: [
      [192, 1, 0.063],
      [413, 0.34, 0.039],
    ],
  },
  granite: {
    ring: 1.0,
    snap: 0.95,
    cutoff: 4050,
    contact: 0.016,
    modes: [
      [615, 0.63, 0.051],
      [1355, 0.32, 0.042],
    ],
  },
};
const DIE_CONTACT = {
  ring: 1.1,
  snap: 0.85,
  cutoff: 3450,
  contact: 0.014,
  modes: [],
};
// The lined cup has a short, hollow shell resonance behind the contact click.
const CONTACTS = {
  dice: DIE_CONTACT,
  cup: {
    ring: 0.48,
    snap: 0.73,
    cutoff: 2050,
    contact: 0.023,
    modes: [
      [332, 0.94, 0.058],
      [705, 0.39, 0.043],
      [1060, 0.16, 0.032],
    ],
  },
};
const EIGHTH = 0.39;
const FLOOR_GAIN = 0.0001;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Six eighth-notes per bar. Each right-hand event is [pulse, MIDI pitch, length in pulses].
const SCORE = [
  {
    chord: [50, 57, 62, 66],
    melody: [
      [0, 69, 2.8],
      [3, 66, 1.8],
      [5, 64, 0.9],
    ],
  },
  {
    chord: [47, 54, 59, 62],
    melody: [
      [0, 62, 2.7],
      [3, 66, 2.7],
    ],
  },
  {
    chord: [43, 55, 59, 62],
    melody: [
      [0, 67, 1.8],
      [2, 69, 0.9],
      [3, 71, 2.6],
    ],
  },
  {
    chord: [45, 52, 57, 61],
    melody: [
      [0, 69, 3.7],
      [4, 64, 1.7],
    ],
  },
  {
    chord: [54, 57, 61, 66],
    melody: [
      [0, 66, 2.6],
      [3, 69, 1.9],
      [5, 73, 0.85],
    ],
  },
  {
    chord: [43, 55, 59, 62],
    melody: [
      [0, 74, 2.8],
      [3, 71, 2.7],
    ],
  },
  {
    chord: [40, 55, 59, 64],
    melody: [
      [0, 67, 2.0],
      [2, 66, 0.95],
      [3, 64, 2.65],
    ],
  },
  { chord: [45, 52, 57, 61], melody: [[0, 61, 4.7]] },
  {
    chord: [50, 57, 62, 66],
    melody: [
      [0, 69, 1.9],
      [2, 71, 0.95],
      [3, 73, 2.75],
    ],
  },
  {
    chord: [47, 54, 59, 62],
    melody: [
      [0, 74, 2.8],
      [3, 69, 1.9],
      [5, 66, 0.9],
    ],
  },
  {
    chord: [43, 55, 59, 62],
    melody: [
      [0, 67, 3.7],
      [4, 71, 1.8],
    ],
  },
  {
    chord: [42, 54, 57, 61],
    melody: [
      [0, 69, 2.8],
      [3, 66, 2.8],
    ],
  },
  {
    chord: [40, 52, 55, 59],
    melody: [
      [0, 64, 2.7],
      [3, 67, 1.8],
      [5, 69, 0.85],
    ],
  },
  {
    chord: [45, 52, 57, 61],
    melody: [
      [0, 73, 1.95],
      [2, 71, 0.9],
      [3, 69, 2.75],
    ],
  },
  {
    chord: [43, 55, 59, 62],
    melody: [
      [0, 67, 2.8],
      [3, 66, 1.8],
      [5, 64, 0.9],
    ],
  },
  { chord: [50, 57, 62, 66], melody: [[0, 62, 4.8]] },
];
const LEFT_HAND = [
  { pulse: 0, note: 0, length: 2.7, loudness: 0.52 },
  { pulse: 1, note: 1, length: 1.8, loudness: 0.29 },
  { pulse: 2, note: 2, length: 1.7, loudness: 0.26 },
  { pulse: 3, note: 3, length: 2.4, loudness: 0.37 },
  { pulse: 4, note: 2, length: 1.6, loudness: 0.24 },
];

function noiseSample(context) {
  const buffer = context.createBuffer(
    1,
    Math.ceil(context.sampleRate * 0.4),
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  let state = 72;
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    data[i] = state / 2147483648 - 1;
  }
  return buffer;
}

function gainNode(context, value, target) {
  const node = context.createGain();
  node.gain.value = value;
  if (target) node.connect(target);
  return node;
}

function positionSound(context, target, pan) {
  const output = context.createStereoPanner
    ? context.createStereoPanner()
    : context.createGain();
  if (output.pan) output.pan.value = clamp(Number(pan) || 0, -1, 1) * 0.79;
  output.connect(target);
  return output;
}

function massWeight(mass, die) {
  const kg = Number.isFinite(mass) && mass > 0 ? mass : die.mass;
  return clamp((kg / DICE.solid.mass) ** 0.26, 0.58, 1.8);
}

function playMode(context, output, frequency, level, duration, start, onEnded) {
  const oscillator = context.createOscillator();
  const envelope = gainNode(context, 0, output);
  oscillator.frequency.setValueAtTime(frequency, start);
  envelope.gain.setValueAtTime(FLOOR_GAIN, start);
  envelope.gain.linearRampToValueAtTime(level, start + 0.0016);
  envelope.gain.exponentialRampToValueAtTime(FLOOR_GAIN, start + duration);
  oscillator.connect(envelope);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
    onEnded?.();
  };
  oscillator.start(start);
  oscillator.stop(start + duration + 0.002);
}

function playContact(
  context,
  output,
  buffer,
  cutoff,
  level,
  duration,
  start,
  onEnded,
) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = gainNode(context, 0, output);
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(
    Math.min(context.sampleRate * 0.46, cutoff),
    start,
  );
  filter.Q.value = 0.65;
  envelope.gain.setValueAtTime(FLOOR_GAIN, start);
  envelope.gain.linearRampToValueAtTime(level, start + 0.001);
  envelope.gain.exponentialRampToValueAtTime(FLOOR_GAIN, start + duration);
  source.connect(filter).connect(envelope);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    envelope.disconnect();
    onEnded?.();
  };
  source.start(start, Math.random() * 0.2, duration + 0.002);
}

function playPiano(context, target, wave, midi, length, loudness, start) {
  const key = context.createOscillator();
  const harmonic = context.createOscillator();
  const body = gainNode(context, 0, target);
  const attack = gainNode(context, 0, target);
  const frequency = hertz(midi);
  const level = 0.155 * loudness;
  const keyUp = start + Math.max(0.25, length);
  const tail = midi < 55 ? 0.78 : 0.52;
  const end = keyUp + tail;

  key.setPeriodicWave(wave);
  key.frequency.value = frequency;
  key.detune.value = 0.8 * Math.sin(midi);
  harmonic.frequency.value = frequency * 2.003;
  key.connect(body);
  harmonic.connect(attack);
  body.gain.setValueAtTime(FLOOR_GAIN, start);
  body.gain.exponentialRampToValueAtTime(level, start + 0.011);
  body.gain.exponentialRampToValueAtTime(level * 0.53, start + 0.16);
  body.gain.exponentialRampToValueAtTime(level * 0.23, keyUp);
  body.gain.exponentialRampToValueAtTime(FLOOR_GAIN, end);
  attack.gain.setValueAtTime(FLOOR_GAIN, start);
  attack.gain.linearRampToValueAtTime(level * 0.2, start + 0.004);
  attack.gain.exponentialRampToValueAtTime(FLOOR_GAIN, start + 0.23);

  key.onended = () => {
    key.disconnect();
    body.disconnect();
  };
  harmonic.onended = () => {
    harmonic.disconnect();
    attack.disconnect();
  };
  key.start(start);
  harmonic.start(start);
  key.stop(end + 0.01);
  harmonic.stop(start + 0.24);
}

export class DiceAudio {
  constructor() {
    this.context = null;
    this.musicEnabled = false;
    this.disposed = false;
    this.timer = null;
    this.recentImpacts = [];
    this.impactOutputs = new Set();
    this.rollVoice = null;
    this.lastBrush = -Infinity;
    this.lastRollEdge = -Infinity;
    this.tick = 0;
    this.nextNote = 0;
    this.onVisibility = () => {
      if (!this.context || this.disposed) return;
      if (document.hidden) {
        this.pauseEffects();
        this.stopClock();
        this.context.suspend().catch(() => {});
      } else {
        this.unlock();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibility);
    }
  }

  // Call from the first pointer or keyboard gesture, even when music is off.
  async unlock() {
    if (this.disposed || (typeof document !== "undefined" && document.hidden))
      return false;
    if (!this.context) {
      const AudioConstructor =
        globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioConstructor) return false;
      try {
        this.context = new AudioConstructor();
        this.buildGraph();
      } catch {
        if (this.context && this.context.state !== "closed")
          this.context.close().catch(() => {});
        this.context = null;
        return false;
      }
    }
    try {
      if (this.context.state !== "running") await this.context.resume();
      if (!this.disposed) this.startClock();
      return !this.disposed && this.context.state === "running";
    } catch {
      // A later gesture can retry a browser-interrupted audio session.
      return false;
    }
  }

  buildGraph() {
    const context = this.context;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -13;
    compressor.knee.value = 9;
    compressor.ratio.value = 3;
    compressor.connect(context.destination);
    const master = gainNode(context, 0.83, compressor);
    this.effects = gainNode(context, 0.91, master);
    this.musicOut = gainNode(context, 0.0, master);
    this.noise = noiseSample(context);
    const harmonics = new Float32Array([
      0, 1, 0.35, 0.14, 0.052, 0.026, 0.014, 0.009,
    ]);
    this.wave = context.createPeriodicWave(
      new Float32Array(harmonics.length),
      harmonics,
    );
  }

  // The header's sound control switches only the music. Impact effects stay interactive.
  setMusic(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicEnabled) return this.unlock();
    this.stopClock();
    return Promise.resolve(false);
  }

  startClock() {
    if (
      !this.musicEnabled ||
      this.timer !== null ||
      this.context.state !== "running"
    )
      return;
    const context = this.context;
    // Each play session gets its own bus so old notes cannot leak into a quick restart.
    this.piano = gainNode(context, 1, this.musicOut);
    this.room = context.createDelay(0.2);
    this.room.delayTime.value = 0.086;
    this.reflection = gainNode(context, 0.13, this.musicOut);
    this.piano.connect(this.room).connect(this.reflection);
    const now = context.currentTime;
    this.musicOut.gain.cancelScheduledValues(now);
    this.musicOut.gain.setTargetAtTime(0.72, now, 0.05);
    this.nextNote = now + 0.04;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 100);
  }

  schedule() {
    const context = this.context;
    if (!this.musicEnabled || !this.piano || context.state !== "running")
      return;
    const now = context.currentTime;
    if (this.nextNote < now - 0.15) this.nextNote = now + 0.02;
    while (this.nextNote < now + 0.28) {
      const barIndex = Math.floor(this.tick / 6) % SCORE.length;
      const pulse = this.tick % 6;
      const bar = SCORE[barIndex];
      const left = LEFT_HAND.find((event) => event.pulse === pulse);
      if (left) {
        playPiano(
          context,
          this.piano,
          this.wave,
          bar.chord[left.note],
          left.length * EIGHTH,
          left.loudness,
          this.nextNote,
        );
      }
      const right = bar.melody.find((event) => event[0] === pulse);
      if (right) {
        const phrase = 0.84 + 0.1 * Math.sin((Math.PI * barIndex) / 4);
        playPiano(
          context,
          this.piano,
          this.wave,
          right[1],
          right[2] * EIGHTH,
          phrase,
          this.nextNote + 0.013,
        );
      }
      // A small breath on each cadence gives the loop a played phrasing.
      this.nextNote += EIGHTH * (barIndex % 8 === 7 && pulse >= 4 ? 1.11 : 1);
      this.tick = (this.tick + 1) % (SCORE.length * 6);
    }
  }

  stopClock() {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
    const context = this.context;
    const piano = this.piano;
    const room = this.room;
    const reflection = this.reflection;
    const now = context.currentTime;
    piano.gain.setTargetAtTime(FLOOR_GAIN, now, 0.018);
    reflection.gain.setTargetAtTime(FLOOR_GAIN, now, 0.018);
    setTimeout(() => {
      piano.disconnect();
      room.disconnect();
      reflection.disconnect();
    }, 130);
    this.piano = null;
  }

  // speed: normal closing speed, mass: kilograms, pan: -1 (left) to +1 (right).
  impact({
    material = "clear",
    surface = "wood",
    speed = 0,
    mass,
    pan = 0,
    kind = "floor",
  } = {}) {
    const context = this.context;
    if (
      !context ||
      context.state !== "running" ||
      this.disposed ||
      !Number.isFinite(speed) ||
      speed < 0.24
    )
      return;
    const die = DICE[material] || DICE.clear;
    const base = CONTACTS[kind] || SURFACES[surface] || SURFACES.wood;
    const weight = massWeight(mass, die);
    const strength = Math.min(1.45, (1 - Math.exp(-0.22 * speed)) * weight);
    const now = context.currentTime;
    this.recentImpacts = this.recentImpacts.filter(
      (hit) => now - hit.time < 0.12,
    );
    if (
      this.recentImpacts.length >= 5 ||
      this.recentImpacts.some(
        (hit) =>
          hit.kind === kind &&
          now - hit.time < 0.02 &&
          strength < hit.strength * 1.3,
      )
    )
      return;
    this.recentImpacts.push({ time: now, strength, kind });

    const output = positionSound(context, this.effects, pan);
    this.impactOutputs.add(output);
    let voices = die.modes.length + base.modes.length + 1;
    const ended = () => {
      if (--voices === 0 && this.impactOutputs.delete(output))
        output.disconnect();
    };
    const pitch = 0.9 + Math.random() * 0.2;
    const amplitude = 0.22 * strength * (kind === "wall" ? 0.87 : 1);
    const edge = 0.7 + 0.35 * Math.min(1, speed / 7);
    for (const [frequency, relative, decay] of die.modes) {
      playMode(
        context,
        output,
        frequency * pitch,
        Math.max(0.0002, amplitude * base.ring * relative),
        decay * (0.45 + base.ring * 0.68),
        now,
        ended,
      );
    }
    for (const [frequency, relative, decay] of base.modes) {
      playMode(
        context,
        output,
        frequency * pitch,
        Math.max(0.0002, amplitude * relative * 0.77),
        decay,
        now,
        ended,
      );
    }
    const cutoff =
      edge *
      pitch *
      Math.sqrt(base.cutoff * (0.63 * base.cutoff + 0.37 * die.edge));
    playContact(
      context,
      output,
      this.noise,
      cutoff,
      amplitude * base.snap,
      base.contact,
      now,
      ended,
    );
  }

  // One sample from a die touching the floor. Angular travel sets the corner
  // cadence; lateral travel excites a much softer scrape in between contacts.
  roll(motion) {
    const {
      material = "solid",
      surface = "felt",
      mass,
      pan = 0,
    } = motion || {};
    const speed = Number.isFinite(motion?.speed)
      ? Math.max(0, motion.speed)
      : 0;
    const spin = Number.isFinite(motion?.spin) ? Math.abs(motion.spin) : 0;
    const context = this.context;
    if (
      !context ||
      context.state !== "running" ||
      this.disposed ||
      (speed < 0.18 && spin < 0.56)
    ) {
      this.stopRoll();
      return;
    }
    const now = context.currentTime;
    if (!this.rollVoice) {
      this.rollVoice = {
        output: positionSound(context, this.effects, pan),
        time: now,
        phase: 0,
        interval: 0.7,
      };
    }
    const voice = this.rollVoice;
    if (voice.output.pan)
      voice.output.pan.value = clamp(Number(pan) || 0, -1, 1) * 0.79;
    // Brief frame stalls must not emit a burst of missed edges on resumption.
    const dt = clamp(now - voice.time, 0, 0.07);
    voice.time = now;
    voice.phase += dt * Math.min(21, spin * (2 / Math.PI));
    const die = DICE[material] || DICE.solid;
    const base = SURFACES[surface] || SURFACES.felt;
    const strength = Math.min(
      1.28,
      (1 - Math.exp(-0.19 * (speed + 0.32 * spin))) * massWeight(mass, die),
    );
    const cutoff = Math.sqrt(base.cutoff * die.edge);
    if (
      speed >= 0.18 &&
      now - this.lastBrush >= clamp(0.14 - 0.009 * speed, 0.075, 0.14)
    ) {
      this.lastBrush = now;
      const slip = speed / (speed + 0.45 * spin);
      playContact(
        context,
        voice.output,
        this.noise,
        cutoff * (0.55 + 0.17 * Math.random()),
        Math.max(0.0002, strength * (0.035 + 0.056 * slip)),
        base.contact * 1.9,
        now,
      );
    }
    if (voice.phase < voice.interval || now - this.lastRollEdge < 0.045) return;
    this.lastRollEdge = now;
    voice.phase %= voice.interval;
    voice.interval = 0.83 + 0.34 * Math.random();
    const level = Math.max(0.0002, strength * (0.13 + 0.035 * Math.random()));
    const pitch = 0.84 + 0.2 * Math.random();
    const [dieHz, , dieDecay] = die.modes[0];
    const [floorHz, floorLevel, floorDecay] = base.modes[0];
    playContact(
      context,
      voice.output,
      this.noise,
      cutoff * pitch,
      level * (0.28 + 0.53 * base.snap),
      base.contact * 0.86,
      now,
    );
    playMode(
      context,
      voice.output,
      dieHz * pitch,
      level * (0.18 + 0.57 * base.ring),
      Math.min(0.085, dieDecay * (0.4 + 0.33 * base.ring)),
      now,
    );
    playMode(
      context,
      voice.output,
      floorHz * pitch,
      level * floorLevel * 0.51,
      floorDecay * 0.63,
      now,
    );
  }

  fanfare(kind) {
    if (!this.musicEnabled || !this.piano || this.context?.state !== "running") return;
    const notes = kind === "win" ? [67, 72, 76, 79, 83, 84] :
      kind === "draw" ? [67, 71, 74] : [72, 76, 79, 84];
    const now = this.context.currentTime;
    notes.forEach((note, i) => {
      playPiano(this.context, this.piano, this.wave, note,
        i === notes.length - 1 ? 0.67 : 0.18, 0.65, now + i * 0.11);
    });
  }
  stopRoll() {
    if (!this.rollVoice) return;
    this.rollVoice.output.disconnect();
    this.rollVoice = null;
  }

  pauseEffects() {
    this.stopRoll();
    for (const output of this.impactOutputs) output.disconnect();
    this.impactOutputs.clear();
    this.recentImpacts.length = 0;
    this.lastRollEdge = this.lastBrush = -Infinity;
  }

  dispose() {
    this.disposed = true;
    this.pauseEffects();
    this.stopClock();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibility);
    }
    if (this.context && this.context.state !== "closed")
      this.context.close().catch(() => {});
    this.context = null;
  }
}
