import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { dailyLevel } from "./daily";
import { currentStreak, loadModes, parseModes, recordDaily, saveModes } from "./modesSave";
import type { ModeRecords, RoundSave } from "./types";

const DAY = 20814;
const grid = (value: number) => Array.from({ length: 10 }, () => Array(8).fill(value)) as any;
const round = (extra: Partial<RoundSave> = {}): RoundSave => ({
  level: 1, movesLeft: 0, goalsLeft: [], score: 900, shufflesLeft: 2,
  board: grid(1), specials: grid(0), ice: grid(0), nextGems: [0, 1, 2, 3, 4, 5], ...extra
});
const dailyRound = () => round({ day: DAY, dice: -123, movesLeft: 9, goalsLeft: dailyLevel(DAY).goals.map(({ count }) => count) });
const saved = (): ModeRecords => ({
  rush: { best: 8200, round: round({ timeLeft: 41.7 }) },
  daily: { day: DAY - 1, stars: 2, score: 2600, streak: 4, round: dailyRound() },
  relax: { round: round({ score: 12300 }) }
});
const empty: ModeRecords = { rush: { best: 0 }, daily: { day: 0, stars: 0, score: 0, streak: 0 }, relax: {} };

describe("mode records", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value)
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test("restores exactly what was saved, and starts empty", () => {
    expect(loadModes()).toEqual(empty);
    saveModes(saved());
    expect(loadModes()).toEqual(saved());
  });

  test("blocked storage starts empty instead of failing", () => {
    vi.stubGlobal("localStorage", { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } });
    expect(() => saveModes(saved())).not.toThrow();
    expect(loadModes()).toEqual(empty);
  });

  test.each([
    ["no time left", (data: ModeRecords) => { data.rush.round!.timeLeft = 0; }, "rush"],
    ["too much time", (data: ModeRecords) => { data.rush.round!.timeLeft = 91; }, "rush"],
    ["a missing random state", (data: ModeRecords) => { delete data.daily.round!.dice; }, "daily"],
    ["goals of another puzzle", (data: ModeRecords) => { data.daily.round!.goalsLeft = [999]; }, "daily"],
    ["a broken board", (data: ModeRecords) => { data.relax.round!.board = [] as any; }, "relax"]
  ] as const)("a round with %s is dropped without touching the rest", (_name, damage, mode) => {
    const data = saved();
    damage(data);
    const expected = saved();
    delete expected[mode].round;
    expect(parseModes(data)).toEqual(expected);
  });

  test.each([[null], ["text"], [{ rush: 3, daily: [], relax: null }]])("ignores unusable data: %j", (data) => {
    expect(parseModes(data)).toEqual(empty);
  });

  test("clearing puzzles on consecutive days builds a streak that a missed day ends", () => {
    let record = recordDaily(empty.daily, DAY, 1, 2000);
    expect(record).toEqual({ day: DAY, stars: 1, score: 2000, streak: 1 });
    record = recordDaily(record, DAY, 3, 1900);
    expect(record).toEqual({ day: DAY, stars: 3, score: 2000, streak: 1 });
    record = recordDaily(record, DAY + 1, 2, 2400);
    expect(record.streak).toBe(2);
    expect([currentStreak(record, DAY + 1), currentStreak(record, DAY + 2), currentStreak(record, DAY + 3)]).toEqual([2, 2, 0]);
    expect(recordDaily(record, DAY + 3, 2, 2400).streak).toBe(1);
  });
});
