import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { isWorthContinuing, loadRun, parseRun, saveRun, type RunSave } from "./runSave";

const grid = (value: number) => Array.from({ length: 10 }, () => Array(8).fill(value));
const run = (): RunSave => ({
  level: 4,
  totalAtLevelStart: 5000,
  round: {
    levelScore: 700, highestCombo: 3, bestAtLevelStart: 5200, timeLeft: 88, shufflesLeft: 2,
    board: grid(1) as any, specials: grid(0) as any, nextGems: [0, 1, 2, 3, 4, 5]
  }
});

describe("run save", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value)
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test("restores exactly what was saved", () => {
    saveRun(run());
    expect(loadRun()).toEqual(run());
  });

  test("missing, corrupt or impossible saves are ignored", () => {
    expect(loadRun()).toBeUndefined();
    store.set("gem-blocks-run-v1", "{broken");
    expect(loadRun()).toBeUndefined();
    [null, [], "x", { level: 0, totalAtLevelStart: 0 }, { level: 2.5, totalAtLevelStart: 0 }, { level: 2 }]
      .forEach((data) => expect(parseRun(data)).toBeUndefined());
  });

  test.each([
    ["short board", { board: grid(1).slice(1) }],
    ["unknown gem", { board: grid(9) }],
    ["hole in the board", { board: grid(-1) }],
    ["no time left", { timeLeft: 0 }],
    ["impossible time", { timeLeft: 9999 }],
    ["empty refill queue", { nextGems: [] }]
  ])("a damaged round (%s) restarts the level instead of losing the run", (_name, damage) => {
    const saved = run();
    expect(parseRun({ ...saved, round: { ...saved.round, ...damage } })).toEqual({ level: 4, totalAtLevelStart: 5000 });
  });

  test("blocked storage never interrupts play", () => {
    vi.stubGlobal("localStorage", {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); }
    });
    expect(() => saveRun(run())).not.toThrow();
    expect(loadRun()).toBeUndefined();
  });

  test("an untouched first level offers a new game rather than a continue", () => {
    expect(isWorthContinuing(undefined)).toBe(false);
    expect(isWorthContinuing({ level: 1, totalAtLevelStart: 0 })).toBe(false);
    expect(isWorthContinuing({ level: 2, totalAtLevelStart: 1300 })).toBe(true);
    expect(isWorthContinuing({ ...run(), level: 1 })).toBe(true);
  });
});
