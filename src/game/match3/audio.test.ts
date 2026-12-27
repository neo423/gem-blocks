import { afterEach, describe, expect, test } from "vitest";
import { GemAudio } from "./audio";
import { removalFxPlan } from "./fx";
import { MUSIC_LOOP_STEPS, musicStepAt, STEPS_PER_BAR } from "./music";

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
    return;
  }

  delete (globalThis as { localStorage?: Storage }).localStorage;
});

function useLocalStorageMock(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    }
  } satisfies Storage;

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage
  });

  return store;
}

describe("gem audio sequencing", () => {
  test("loops the background music seamlessly", () => {
    expect(musicStepAt(MUSIC_LOOP_STEPS)).toEqual(musicStepAt(0));
    expect(musicStepAt(0).bass).not.toBeNull();
    expect(musicStepAt(0).pad).toHaveLength(3);
  });

  test("lets the tune rest on the second pass so the loop is not tiring", () => {
    const half = MUSIC_LOOP_STEPS / 2;
    const melodyNotes = (from: number) =>
      Array.from({ length: half }, (_, index) => musicStepAt(from + index).melody).filter((note) => note !== null).length;

    expect(melodyNotes(half)).toBe(half / STEPS_PER_BAR);
    expect(melodyNotes(0)).toBeGreaterThan(melodyNotes(half) * 3);
  });

  test("raises the clear chimes as a combo grows", () => {
    const first = [1, 2, 3, 4].map((combo) => removalFxPlan(3, combo).chimeNotes[0]);

    expect(first).toEqual([...first].sort((a, b) => a - b));
    expect(new Set(first).size).toBe(4);
    expect(removalFxPlan(80, 30).chimeNotes).toHaveLength(6);
  });

  test("recovers an old muted preference once after the audio UI update", () => {
    const store = useLocalStorageMock({ "audio-test": "false" });
    const audio = new GemAudio("audio-test");

    expect(audio.enabled).toBe(true);
    expect(store.get("audio-test")).toBe("true");
    expect(store.get("audio-test-preference-version")).toBe("2");

    audio.destroy();
  });

  test("does not start music that was stopped while audio was still unlocking", async () => {
    useLocalStorageMock();
    const audio = new GemAudio("audio-test") as any;
    let finishUnlock = () => {};
    audio.unlock = () => new Promise<void>((resolve) => { finishUnlock = resolve; });

    audio.startMusic();
    audio.stopMusic();
    finishUnlock();
    await Promise.resolve();
    await Promise.resolve();

    expect(audio.step).toBe(0);
    expect(audio.musicTimer).toBeUndefined();
  });

  test("respects a newly confirmed muted preference", () => {
    const store = useLocalStorageMock({
      "audio-test": "false",
      "audio-test-preference-version": "2"
    });
    const audio = new GemAudio("audio-test");

    expect(audio.enabled).toBe(false);
    expect(store.get("audio-test")).toBe("false");

    audio.destroy();
  });
});
