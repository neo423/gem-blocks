import { midiToFrequency, playGlass, playNoise, playPluck, playSweep, type Mixer } from "./synth";
import type { CoverKind, HeroKey } from "./types";

/** Every effect is written relative to `at`, on C pentatonic notes that sit on top of the music. */

function run(midis: number[], spacing: number, play: (frequency: number, offset: number, index: number) => void) {
  midis.forEach((midi, index) => play(midiToFrequency(midi), index * spacing, index));
}

export function selectSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.025, gain: 0.05, type: "bandpass", from: 3200, q: 1.4 });
  playGlass(mixer, mixer.sfx, { frequency: midiToFrequency(84), at, duration: 0.28, gain: 0.13 });
}

export function swapSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.17, gain: 0.1, type: "bandpass", from: 700, to: 2600, q: 1.1, attack: 0.06 });
  playPluck(mixer, mixer.sfx, { frequency: midiToFrequency(67), at, duration: 0.2, gain: 0.12 });
  playPluck(mixer, mixer.sfx, { frequency: midiToFrequency(72), at: at + 0.07, duration: 0.24, gain: 0.12 });
}

export function invalidSfx(mixer: Mixer, at: number) {
  [0, 0.11].forEach((offset, index) => {
    playSweep(mixer, mixer.sfx, {
      type: "triangle", from: index ? 196 : 233, to: index ? 130 : 165, at: at + offset, duration: 0.14, gain: 0.22, cutoff: 1100
    });
  });
}

export function hintSfx(mixer: Mixer, at: number) {
  run([79, 84, 88], 0.08, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.5, gain: 0.1, pan: (index - 1) * 0.3 });
  });
}

export function shuffleSfx(mixer: Mixer, at: number) {
  for (let index = 0; index < 9; index += 1) {
    playNoise(mixer, mixer.sfx, {
      at: at + index * 0.034, duration: 0.05, gain: 0.07 + index * 0.006, type: "bandpass",
      from: 1500 + index * 260, q: 1.8, pan: index % 2 ? 0.35 : -0.35
    });
  }
  run([60, 64, 67, 72, 76], 0.055, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + 0.06 + offset, duration: 0.3, gain: 0.1 });
  });
}

/** Gems shatter: a body thump, a crackle of splinters, then chimes that climb with the combo. */
export function clearSfx(mixer: Mixer, at: number, notes: number[], combo: number) {
  const power = Math.min(1, (Math.max(1, combo) - 1) / 4);
  playSweep(mixer, mixer.sfx, { type: "sine", from: 210, to: 75, at, duration: 0.16, gain: 0.2 + power * 0.12 });
  playNoise(mixer, mixer.sfx, { at, duration: 0.1, gain: 0.08 + power * 0.04, type: "highpass", from: 3600 });
  for (let index = 0; index < 4; index += 1) {
    playNoise(mixer, mixer.sfx, {
      at: at + 0.03 + index * 0.032 + Math.random() * 0.012, duration: 0.035, gain: 0.07, type: "bandpass",
      from: 4200 + Math.random() * 3200, q: 5, pan: Math.random() * 1.2 - 0.6
    });
  }
  notes.forEach((frequency, index) => {
    playGlass(mixer, mixer.sfx, {
      frequency, at: at + 0.02 + index * 0.055, duration: 0.55 + index * 0.05, gain: 0.15,
      pan: notes.length > 1 ? (index / (notes.length - 1) - 0.5) * 0.7 : 0
    });
  });
}

/** A new special gem charges up. */
export function specialSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.42, gain: 0.05, type: "bandpass", from: 1200, to: 7000, q: 2, attack: 0.3 });
  run([72, 76, 79, 84, 88, 91], 0.05, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.08 + offset, duration: 0.7, gain: 0.09, pan: index % 2 ? 0.4 : -0.4 });
  });
}

/** Lightning from a detonated special gem. */
export function blastSfx(mixer: Mixer, at: number) {
  playSweep(mixer, mixer.sfx, { type: "sawtooth", from: 1700, to: 95, at, duration: 0.3, gain: 0.11, cutoff: 3200 });
  playSweep(mixer, mixer.sfx, { type: "sine", from: 150, to: 42, at: at + 0.02, duration: 0.45, gain: 0.34 });
  playNoise(mixer, mixer.sfx, { at, duration: 0.4, gain: 0.17, type: "bandpass", from: 5200, to: 700, q: 0.7 });
}

/** Ice cracks: one dry snap, then small bright splinters. */
function iceSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.05, gain: 0.16, type: "highpass", from: 2400 });
  for (let index = 0; index < 5; index += 1) {
    playNoise(mixer, mixer.sfx, {
      at: at + 0.04 + index * 0.03 + Math.random() * 0.015, duration: 0.04, gain: 0.09, type: "bandpass",
      from: 5200 + Math.random() * 3600, q: 7, pan: Math.random() - 0.5
    });
  }
  run([96, 91, 98], 0.05, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.02 + offset, duration: 0.26, gain: 0.07, pan: (index - 1) * 0.4 });
  });
}

/** A lock springs open: two metal clicks, then links rattling away. */
function chainSfx(mixer: Mixer, at: number) {
  [0, 0.06].forEach((offset, index) => {
    playNoise(mixer, mixer.sfx, { at: at + offset, duration: 0.03, gain: 0.2, type: "bandpass", from: index ? 4200 : 2600, q: 4 });
  });
  run([89, 85, 92, 87], 0.045, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.07 + offset, duration: 0.16, gain: 0.06, pan: (index - 1.5) * 0.3 });
  });
}

/** Splintering planks: a low knock under a few dry cracks. */
function crateSfx(mixer: Mixer, at: number) {
  playSweep(mixer, mixer.sfx, { type: "triangle", from: 210, to: 85, at, duration: 0.14, gain: 0.3 });
  [0, 0.04, 0.09].forEach((offset, index) => {
    playNoise(mixer, mixer.sfx, { at: at + offset, duration: 0.05, gain: 0.17 - index * 0.03, type: "bandpass", from: 1500 - index * 260, q: 2 });
  });
}

/** Leaves torn off: a soft downward rustle and one plucked stem. */
function vineSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.2, gain: 0.12, type: "bandpass", from: 5200, to: 1800, q: 1.2 });
  playPluck(mixer, mixer.sfx, { frequency: midiToFrequency(62), at: at + 0.03, duration: 0.18, gain: 0.14 });
}

export const COVER_SFX: Record<CoverKind, (mixer: Mixer, at: number) => void> = {
  ice: iceSfx, chain: chainSfx, crate: crateSfx, vine: vineSfx
};

/** A vine creeps on: a rising rustle and a low, slightly uneasy step. */
export function vineGrowSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.34, gain: 0.08, type: "bandpass", from: 900, to: 3600, q: 1.5, attack: 0.2 });
  run([55, 58], 0.11, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.24, gain: 0.13 });
  });
}

/** One dry wood-block knock per second at the end of a timed game. */
export function tickSfx(mixer: Mixer, at: number) {
  playPluck(mixer, mixer.sfx, { frequency: midiToFrequency(84), at, duration: 0.09, gain: 0.2 });
}

/** Two quick rising notes: more time on the clock. */
export function timeBonusSfx(mixer: Mixer, at: number) {
  run([79, 86], 0.09, (frequency, offset) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.12 + offset, duration: 0.45, gain: 0.13 });
  });
}

/** A bright two-step call: the hero is charged. */
export function skillReadySfx(mixer: Mixer, at: number) {
  run([76, 83, 88], 0.07, (frequency, offset) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.15 + offset, duration: 0.6, gain: 0.12 });
    playPluck(mixer, mixer.sfx, { frequency: frequency / 2, at: at + 0.15 + offset, duration: 0.25, gain: 0.1 });
  });
}

/** Two short barks, then the pitter-patter of the run. */
function dogSfx(mixer: Mixer, at: number) {
  [0, 0.15].forEach((offset) => {
    playSweep(mixer, mixer.sfx, { type: "sawtooth", from: 620, to: 230, at: at + offset, duration: 0.09, gain: 0.16, cutoff: 1700 });
    playNoise(mixer, mixer.sfx, { at: at + offset, duration: 0.07, gain: 0.08, type: "bandpass", from: 1300, to: 700, q: 1.2 });
  });
  run([72, 74, 76, 79, 81, 84], 0.085, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + 0.12 + offset, duration: 0.12, gain: 0.12 });
  });
}

/** A roar of flame that sweeps from left to right. */
function dragonSfx(mixer: Mixer, at: number) {
  playSweep(mixer, mixer.sfx, { type: "sawtooth", from: 90, to: 190, at, duration: 0.4, gain: 0.13, cutoff: 700 });
  [-0.6, 0, 0.6].forEach((pan, index) => {
    playNoise(mixer, mixer.sfx, {
      at: at + index * 0.13, duration: 0.42, gain: 0.17, type: "bandpass", from: 500, to: 2300, q: 0.7, attack: 0.09, pan
    });
  });
}

function wizardSfx(mixer: Mixer, at: number) {
  playNoise(mixer, mixer.sfx, { at, duration: 0.5, gain: 0.05, type: "bandpass", from: 6500, to: 1800, q: 2.4, attack: 0.2 });
  run([96, 91, 93, 88, 91, 100], 0.06, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.6, gain: 0.08, pan: Math.sin(index * 2) * 0.6 });
  });
}

/** Three throws, each landing with a soft thud. */
function penguinSfx(mixer: Mixer, at: number) {
  [0, 0.12, 0.24].forEach((offset, index) => {
    playSweep(mixer, mixer.sfx, { type: "sine", from: 420 + index * 90, to: 980 + index * 90, at: at + offset, duration: 0.16, gain: 0.1 });
    playSweep(mixer, mixer.sfx, { type: "sine", from: 190, to: 70, at: at + 0.34 + offset, duration: 0.14, gain: 0.24 });
  });
}

export const HERO_SFX: Record<HeroKey, (mixer: Mixer, at: number) => void> = {
  dog: dogSfx, dragon: dragonSfx, wizard: wizardSfx, penguin: penguinSfx
};

export function levelStartSfx(mixer: Mixer, at: number) {
  run([67, 72, 76, 79], 0.085, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.45, gain: 0.13 });
  });
  playGlass(mixer, mixer.sfx, { frequency: midiToFrequency(84), at: at + 0.34, duration: 0.9, gain: 0.12 });
}

export function levelClearSfx(mixer: Mixer, at: number) {
  run([72, 76, 79, 84], 0.1, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.4, gain: 0.15 });
  });
  run([60, 67, 72, 76, 79, 84], 0, (frequency, _offset, index) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + 0.44, duration: 1.5, gain: 0.09, pan: (index - 2.5) * 0.18 });
  });
  run([88, 91, 96], 0.09, (frequency, offset, index) => {
    playGlass(mixer, mixer.sfx, { frequency, at: at + 0.56 + offset, duration: 1, gain: 0.06, pan: (index - 1) * 0.5 });
  });
}

export function gameOverSfx(mixer: Mixer, at: number) {
  run([76, 74, 69, 67], 0.19, (frequency, offset) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + offset, duration: 0.6, gain: 0.1 });
  });
  run([48, 60, 64], 0, (frequency) => {
    playPluck(mixer, mixer.sfx, { frequency, at: at + 0.78, duration: 1.5, gain: 0.07 });
  });
}
