import { midiToFrequency, playBass, playNoise, playPad, playPluck, type Mixer } from "./synth";

export const STEPS_PER_BAR = 8;
export const STEP_SECONDS = 60 / 96 / 2;

type Bar = { bass: number; chord: [number, number, number]; melody: Array<number | null> };

const _ = null;

// Eight bars in C major. Sound effects use C pentatonic, so they always fit on top.
const BARS: Bar[] = [
  { bass: 48, chord: [60, 64, 67], melody: [76, _, 79, _, 84, _, 83, 79] },
  { bass: 43, chord: [59, 62, 67], melody: [83, _, 79, _, 74, _, 79, _] },
  { bass: 45, chord: [60, 64, 69], melody: [81, _, 84, 83, 81, _, 76, _] },
  { bass: 40, chord: [59, 64, 67], melody: [79, _, 76, _, 71, _, 76, _] },
  { bass: 41, chord: [60, 65, 69], melody: [77, _, 81, _, 84, _, 81, 77] },
  { bass: 48, chord: [60, 64, 67], melody: [79, _, 76, _, 72, _, 76, _] },
  { bass: 38, chord: [62, 65, 69], melody: [74, 76, 77, _, 81, _, 77, _] },
  { bass: 43, chord: [59, 62, 67], melody: [79, _, _, 77, 74, _, _, _] }
];
const ARPEGGIO = [0, 2, 1, 2, 0, 2, 1, 2];

/** The tune plays on the first pass and rests on the second, so the loop is less tiring. */
export const MUSIC_LOOP_STEPS = BARS.length * STEPS_PER_BAR * 2;

export type MusicStep = {
  melody: number | null;
  arpeggio: number;
  bass: number | null;
  pad: number[] | null;
};

export function musicStepAt(step: number): MusicStep {
  const position = ((step % MUSIC_LOOP_STEPS) + MUSIC_LOOP_STEPS) % MUSIC_LOOP_STEPS;
  const barIndex = Math.floor(position / STEPS_PER_BAR);
  const beat = position % STEPS_PER_BAR;
  const bar = BARS[barIndex % BARS.length];
  const resting = barIndex >= BARS.length;

  return {
    melody: resting && beat !== 0 ? null : bar.melody[beat],
    arpeggio: bar.chord[ARPEGGIO[beat]],
    bass: beat === 0 || beat === 4 ? bar.bass : null,
    pad: beat === 0 ? bar.chord : null
  };
}

export function scheduleMusicStep(mixer: Mixer, step: number, at: number) {
  const { melody, arpeggio, bass, pad } = musicStepAt(step);
  const strong = step % 4 === 0;

  if (melody !== null) {
    playPluck(mixer, mixer.music, { frequency: midiToFrequency(melody), at, duration: 0.95, gain: strong ? 0.17 : 0.14, pan: 0.12 });
  }
  playPluck(mixer, mixer.music, { frequency: midiToFrequency(arpeggio), at, duration: 0.5, gain: strong ? 0.075 : 0.055, pan: -0.25 });
  if (bass !== null) {
    playBass(mixer, mixer.music, { frequency: midiToFrequency(bass), at, duration: STEP_SECONDS * 3.6, gain: 0.2 });
  }
  pad?.forEach((midi, index) => {
    playPad(mixer, mixer.music, {
      frequency: midiToFrequency(midi),
      at,
      duration: STEP_SECONDS * STEPS_PER_BAR * 1.15,
      gain: 0.035,
      pan: (index - 1) * 0.4
    });
  });
  if (step % 2 === 1) {
    playNoise(mixer, mixer.music, { at, duration: 0.05, gain: 0.018, type: "highpass", from: 6500, pan: 0.3 });
  }
}
