import type { RemovalFxPlan } from "./fx";
import { MUSIC_LOOP_STEPS, scheduleMusicStep, STEP_SECONDS } from "./music";
import * as sfx from "./sfx";
import { createMixer, MUSIC_LEVEL, type Mixer } from "./synth";
import type { CoverKind, HeroKey } from "./types";

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

const AUDIO_STORAGE_KEY = "gem-blocks-audio-enabled-v1";
const AUDIO_PREFERENCE_VERSION = "2";

const SCHEDULE_INTERVAL_MS = 90;
const SCHEDULE_AHEAD_SECONDS = 0.3;

export class GemAudio {
  private context?: AudioContext;
  private mixer?: Mixer;
  private musicTimer?: number;
  private musicWanted = false;
  private step = 0;
  private nextStepAt = 0;
  private enabledValue = true;
  private readonly preferenceVersionKey: string;

  constructor(private readonly storageKey = AUDIO_STORAGE_KEY) {
    this.preferenceVersionKey = `${storageKey}-preference-version`;
    this.enabledValue = this.readEnabled();
  }

  get enabled() {
    return this.enabledValue;
  }

  async unlock() {
    if (!this.enabledValue) {
      return;
    }
    const context = this.ensureContext();
    // iOS also reports a non-standard "interrupted" state after calls.
    if (context && context.state !== "running") {
      try {
        await context.resume();
      } catch {
        // Mobile browsers can reject resume when they decide the gesture is stale.
        // The next direct tap will retry without breaking gameplay.
      }
    }
  }

  setEnabled(enabled: boolean) {
    this.enabledValue = enabled;
    this.writeEnabled(enabled);
    if (!enabled) {
      this.stopMusic();
    }
  }

  async toggle() {
    this.setEnabled(!this.enabledValue);
    if (this.enabledValue) {
      await this.unlock();
      this.playSelect();
    }
  }

  startMusic() {
    if (!this.enabledValue || this.musicTimer !== undefined) {
      return;
    }
    this.musicWanted = true;
    void this.unlock().then(() => {
      // Playback may have been stopped while the browser was still resuming audio.
      if (!this.musicWanted || !this.enabledValue || this.musicTimer !== undefined) {
        return;
      }
      const mixer = this.ensureMixer();
      if (!mixer) {
        return;
      }
      const now = mixer.context.currentTime;
      mixer.music.gain.cancelScheduledValues(now);
      mixer.music.gain.setTargetAtTime(MUSIC_LEVEL, now, 0.25);
      this.nextStepAt = now + 0.08;
      // Notes are placed on the audio clock ahead of time, so busy frames cannot make the tempo wobble.
      const schedule = () => {
        const current = mixer.context.currentTime;
        if (this.nextStepAt < current) {
          this.nextStepAt = current + 0.05;
        }
        while (this.nextStepAt < current + SCHEDULE_AHEAD_SECONDS) {
          scheduleMusicStep(mixer, this.step, this.nextStepAt);
          this.step = (this.step + 1) % MUSIC_LOOP_STEPS;
          this.nextStepAt += STEP_SECONDS;
        }
      };
      schedule();
      this.musicTimer = window.setInterval(schedule, SCHEDULE_INTERVAL_MS);
    });
  }

  stopMusic() {
    this.musicWanted = false;
    if (this.musicTimer !== undefined) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
    if (this.mixer) {
      const now = this.mixer.context.currentTime;
      this.mixer.music.gain.cancelScheduledValues(now);
      this.mixer.music.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  destroy() {
    this.stopMusic();
    void this.context?.close().catch(() => {});
    this.context = undefined;
    this.mixer = undefined;
  }

  playSelect() {
    this.play(sfx.selectSfx);
  }

  playSwap() {
    this.play(sfx.swapSfx);
  }

  playInvalid() {
    this.play(sfx.invalidSfx);
  }

  playHint() {
    this.play(sfx.hintSfx);
  }

  playShuffle() {
    this.play(sfx.shuffleSfx);
  }

  playLevelStart() {
    this.play(sfx.levelStartSfx);
  }

  playLevelClear() {
    this.play(sfx.levelClearSfx);
  }

  playGameOver() {
    this.play(sfx.gameOverSfx);
  }

  playClear(plan: RemovalFxPlan, combo: number) {
    this.play((mixer, at) => sfx.clearSfx(mixer, at, plan.chimeNotes, combo));
  }

  playSpecialCreated() {
    this.play(sfx.specialSfx);
  }

  playCoverBreak(kind: CoverKind) {
    this.play(sfx.COVER_SFX[kind]);
  }

  playVineGrow() {
    this.play(sfx.vineGrowSfx);
  }

  playTick() {
    this.play(sfx.tickSfx);
  }

  playTimeBonus() {
    this.play(sfx.timeBonusSfx);
  }

  playSkill(hero: HeroKey) {
    this.play(sfx.HERO_SFX[hero]);
  }

  playSkillReady() {
    this.play(sfx.skillReadySfx);
  }

  playBlast() {
    this.play(sfx.blastSfx);
  }

  private play(effect: (mixer: Mixer, at: number) => void) {
    if (!this.enabledValue) {
      return;
    }
    const mixer = this.ensureMixer();
    if (mixer) {
      effect(mixer, mixer.context.currentTime + 0.005);
    }
  }

  private ensureMixer() {
    this.ensureContext();
    return this.mixer;
  }

  private ensureContext() {
    if (typeof window === "undefined") {
      return undefined;
    }
    if (!this.context) {
      const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextCtor) {
        return undefined;
      }
      this.context = new AudioContextCtor();
      this.mixer = createMixer(this.context);
    }
    return this.context;
  }

  private readEnabled() {
    if (typeof localStorage === "undefined") {
      return true;
    }
    try {
      const storedValue = localStorage.getItem(this.storageKey);
      const preferenceVersion = localStorage.getItem(this.preferenceVersionKey);

      if (storedValue === "false" && preferenceVersion !== AUDIO_PREFERENCE_VERSION) {
        localStorage.setItem(this.storageKey, "true");
        localStorage.setItem(this.preferenceVersionKey, AUDIO_PREFERENCE_VERSION);
        return true;
      }

      if (storedValue !== null && preferenceVersion !== AUDIO_PREFERENCE_VERSION) {
        localStorage.setItem(this.preferenceVersionKey, AUDIO_PREFERENCE_VERSION);
      }

      return storedValue !== "false";
    } catch {
      return true;
    }
  }

  private writeEnabled(enabled: boolean) {
    try {
      localStorage.setItem(this.storageKey, String(enabled));
      localStorage.setItem(this.preferenceVersionKey, AUDIO_PREFERENCE_VERSION);
    } catch {
      // Audio preference is optional; gameplay should continue when storage is unavailable.
    }
  }
}
