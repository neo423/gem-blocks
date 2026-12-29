import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { loadAdventure, parseAdventure, saveAdventure } from "./adventureSave";
import { LEVELS } from "./levels";
import type { Adventure } from "./types";

const KEY = "gem-blocks-adventure-v1";
const grid = (value: number) => Array.from({ length: 10 }, () => Array(8).fill(value));
const perLevel = (...values: number[]) => LEVELS.map((_, index) => values[index] ?? 0);
const saved = (): Adventure => ({
  unlocked: 8, hero: "dog",
  stars: perLevel(3, 2, 1, 3, 3, 2, 1),
  scores: perLevel(2800, 2500, 2000, 2900, 3100, 2600, 1900),
  round: {
    level: 8, movesLeft: 12, goalsLeft: [5, 3], score: 900, shufflesLeft: 2,
    board: grid(1) as any, specials: grid(0) as any, ice: grid(0) as any, nextGems: [0, 1, 2, 3, 4, 5]
  }
});

describe("adventure save", () => {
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
    saveAdventure(saved());
    expect(loadAdventure()).toEqual(saved());
  });

  test("a first visit starts at level 1 with no stars", () => {
    expect(loadAdventure()).toEqual({ unlocked: 1, hero: "dog", stars: perLevel(), scores: perLevel() });
  });

  test.each([
    ["a run in progress", { "gem-blocks-run-v1": '{"level":6,"totalAtLevelStart":9000}' }, 6],
    ["only a best level", { "gem-blocks-save-v1": '{"bestScore":12480,"bestLevel":7}' }, 7],
    ["a restarted run", { "gem-blocks-run-v1": '{"level":1}', "gem-blocks-save-v1": '{"bestLevel":9}' }, 9],
    ["a level past the map", { "gem-blocks-run-v1": '{"level":99}' }, 60],
    ["a damaged save", { "gem-blocks-run-v1": "{broken", "gem-blocks-save-v1": '{"bestLevel":"x"}' }, 1]
  ])("the old timed game keeps its reached level: %s", (_name, old, unlocked) => {
    Object.entries(old).forEach(([key, value]) => store.set(key, value));
    expect(loadAdventure()).toEqual({ unlocked, hero: "dog", stars: perLevel(), scores: perLevel() });
  });

  test("finishing the old last level opens the first new one, but only reaching it does not", () => {
    const old = { hero: "penguin", scores: Array(20).fill(2000), unlocked: 20 };
    expect(parseAdventure({ ...old, stars: Array(20).fill(2) })).toMatchObject({ unlocked: 21, hero: "penguin" });
    expect(parseAdventure({ ...old, stars: [...Array(19).fill(2), 0] })).toMatchObject({ unlocked: 20 });
  });

  test("a round with grown vines is kept", () => {
    const { goals, moves } = LEVELS[46];
    const round = {
      ...saved().round!, level: 47, movesLeft: moves - 5, ice: grid(5) as any,
      goalsLeft: goals.map((goal) => goal.kind === "vine" ? goal.count + 4 : goal.count)
    };
    expect(parseAdventure({ ...saved(), unlocked: 47, round })!.round).toEqual(round);
  });

  test("the new save wins over the old one", () => {
    store.set("gem-blocks-save-v1", '{"bestLevel":15}');
    saveAdventure(saved());
    expect(loadAdventure().unlocked).toBe(8);
  });

  test("impossible data is ignored", () => {
    [null, [], "x", { unlocked: 0 }, { unlocked: 2.5 }, { unlocked: 61 }]
      .forEach((data) => expect(parseAdventure(data)).toBeUndefined());
    store.set(KEY, "{broken");
    expect(loadAdventure().unlocked).toBe(1);
    expect(parseAdventure({ unlocked: 3, stars: [3, 9, "x"], scores: null }))
      .toEqual({ unlocked: 3, hero: "dog", stars: perLevel(3), scores: perLevel() });
  });

  test.each([
    ["short board", { board: grid(1).slice(1) }],
    ["unknown gem", { board: grid(9) }],
    ["hole in the board", { board: grid(-1) }],
    ["unknown cover", { ice: grid(6) }],
    ["no moves left", { movesLeft: 0 }],
    ["too many moves", { movesLeft: 999 }],
    ["goals of another level", { goalsLeft: [5] }],
    ["goals already met", { goalsLeft: [0, 0] }],
    ["locked level", { level: 9 }],
    ["empty refill queue", { nextGems: [] }]
  ])("a damaged round (%s) is dropped without losing stars", (_name, damage) => {
    const { round, ...rest } = saved();
    expect(parseAdventure({ ...rest, round: { ...round, ...damage } })).toEqual(rest);
  });

  test("blocked storage never interrupts play", () => {
    vi.stubGlobal("localStorage", {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); }
    });
    expect(() => saveAdventure(saved())).not.toThrow();
    expect(loadAdventure().unlocked).toBe(1);
  });
});
