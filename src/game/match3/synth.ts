/** Small Web Audio instrument set. Works with live and offline contexts so output can be measured. */

export type Mixer = {
  context: BaseAudioContext;
  output: GainNode;
  sfx: GainNode;
  music: GainNode;
  noise: AudioBuffer;
};

type NoteOptions = {
  frequency: number;
  at: number;
  duration: number;
  gain: number;
  pan?: number;
};

type NoiseOptions = {
  at: number;
  duration: number;
  gain: number;
  type: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  attack?: number;
  pan?: number;
};

const SILENCE = 0.0001;
export const MUSIC_LEVEL = 0.34;

export function midiToFrequency(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function createMixer(context: BaseAudioContext): Mixer {
  const output = context.createGain();
  output.gain.value = 1.05;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 10;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.18;
  output.connect(limiter);
  limiter.connect(context.destination);

  const reverb = context.createConvolver();
  reverb.buffer = createImpulse(context, 1.7);
  reverb.connect(output);

  const createBus = (level: number, sendLevel: number) => {
    const bus = context.createGain();
    bus.gain.value = level;
    const send = context.createGain();
    send.gain.value = sendLevel;
    bus.connect(output);
    bus.connect(send);
    send.connect(reverb);
    return bus;
  };

  return {
    context,
    output,
    sfx: createBus(1, 0.3),
    music: createBus(MUSIC_LEVEL, 0.38),
    noise: createNoise(context, 1)
  };
}

/** Struck glass: a clear fundamental with quickly fading inharmonic partials. */
export function playGlass(mixer: Mixer, bus: AudioNode, note: NoteOptions) {
  const partials = [
    { ratio: 1, level: 1, decay: 1 },
    { ratio: 2, level: 0.28, decay: 0.6 },
    { ratio: 2.76, level: 0.2, decay: 0.34 },
    { ratio: 5.4, level: 0.09, decay: 0.16 }
  ];
  const target = panned(mixer, bus, note.pan);
  partials.forEach((partial) => {
    const frequency = note.frequency * partial.ratio;
    if (frequency < 11000) {
      tone(mixer, target, "sine", frequency, note.at, note.duration * partial.decay, note.gain * partial.level, 0.003);
    }
  });
}

/** Kalimba-like pluck with a rounded body, used where glass would be too bright. */
export function playPluck(mixer: Mixer, bus: AudioNode, note: NoteOptions) {
  const target = panned(mixer, bus, note.pan);
  tone(mixer, target, "sine", note.frequency, note.at, note.duration, note.gain, 0.005);
  tone(mixer, target, "triangle", note.frequency, note.at, note.duration * 0.5, note.gain * 0.35, 0.005);
  tone(mixer, target, "sine", note.frequency * 4, note.at, note.duration * 0.12, note.gain * 0.16, 0.002);
}

export function playBass(mixer: Mixer, bus: AudioNode, note: NoteOptions) {
  tone(mixer, bus, "sine", note.frequency, note.at, note.duration, note.gain, 0.014);
  tone(mixer, bus, "triangle", note.frequency * 2, note.at, note.duration * 0.6, note.gain * 0.22, 0.014);
}

/** Soft sustained chord voice; detuned pair behind a low-pass filter. */
export function playPad(mixer: Mixer, bus: AudioNode, note: NoteOptions) {
  const { context } = mixer;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  filter.Q.value = 0.3;
  const gain = context.createGain();
  const end = note.at + note.duration;
  gain.gain.setValueAtTime(0, note.at);
  gain.gain.linearRampToValueAtTime(note.gain, note.at + note.duration * 0.3);
  gain.gain.setValueAtTime(note.gain, note.at + note.duration * 0.65);
  gain.gain.linearRampToValueAtTime(0, end);
  filter.connect(gain);
  gain.connect(panned(mixer, bus, note.pan));
  [-6, 6].forEach((detune) => {
    const oscillator = context.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.value = note.frequency;
    oscillator.detune.value = detune;
    oscillator.connect(filter);
    oscillator.start(note.at);
    oscillator.stop(end + 0.02);
  });
}

/** Pitched drop for impacts and electric zaps. */
export function playSweep(
  mixer: Mixer,
  bus: AudioNode,
  options: { type: OscillatorType; from: number; to: number; at: number; duration: number; gain: number; cutoff?: number }
) {
  const { context } = mixer;
  const oscillator = context.createOscillator();
  oscillator.type = options.type;
  oscillator.frequency.setValueAtTime(options.from, options.at);
  oscillator.frequency.exponentialRampToValueAtTime(options.to, options.at + options.duration);
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = options.cutoff ?? 8000;
  const gain = envelope(context, options.at, options.duration, options.gain, 0.004);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(bus);
  oscillator.start(options.at);
  oscillator.stop(options.at + options.duration + 0.03);
}

export function playNoise(mixer: Mixer, bus: AudioNode, options: NoiseOptions) {
  const { context } = mixer;
  const source = context.createBufferSource();
  source.buffer = mixer.noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = options.type;
  filter.Q.value = options.q ?? 0.8;
  filter.frequency.setValueAtTime(options.from, options.at);
  if (options.to) {
    filter.frequency.exponentialRampToValueAtTime(options.to, options.at + options.duration);
  }
  const gain = envelope(context, options.at, options.duration, options.gain, options.attack ?? 0.003);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(panned(mixer, bus, options.pan));
  source.start(options.at, Math.random() * 0.9);
  source.stop(options.at + options.duration + 0.03);
}

function tone(
  mixer: Mixer,
  bus: AudioNode,
  type: OscillatorType,
  frequency: number,
  at: number,
  duration: number,
  level: number,
  attack: number
) {
  const oscillator = mixer.context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  const gain = envelope(mixer.context, at, duration, level, attack);
  oscillator.connect(gain);
  gain.connect(bus);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.03);
}

function envelope(context: BaseAudioContext, at: number, duration: number, level: number, attack: number) {
  const gain = context.createGain();
  const peakAt = at + Math.min(attack, duration * 0.5);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, peakAt);
  gain.gain.exponentialRampToValueAtTime(SILENCE, at + duration);
  gain.gain.linearRampToValueAtTime(0, at + duration + 0.02);
  return gain;
}

function panned(mixer: Mixer, bus: AudioNode, pan = 0) {
  // Older iOS versions have no StereoPannerNode; centre the voice there.
  if (pan === 0 || typeof mixer.context.createStereoPanner !== "function") {
    return bus;
  }
  const panner = mixer.context.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(bus);
  return panner;
}

function createNoise(context: BaseAudioContext, seconds: number) {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createImpulse(context: BaseAudioContext, seconds: number) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let smoothed = 0;
    for (let index = 0; index < length; index += 1) {
      const progress = index / length;
      // Damp the highs as the tail fades, like a real room.
      const damping = 0.55 - progress * 0.42;
      smoothed += ((Math.random() * 2 - 1) - smoothed) * damping;
      data[index] = smoothed * Math.pow(1 - progress, 3.2);
    }
  }
  return buffer;
}
