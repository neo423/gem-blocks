import { describe, expect, test } from "vitest";
import { dailyLevel, dailySeed, dayLabel, dayNumber } from "./daily";
import { goalsMet, coversForLevel } from "./levels";
import { makeBoard } from "./logic";
import { SeededRandom } from "./seededRandom";

describe("daily puzzle", () => {
  const boardOf = (day: number) => makeBoard(new SeededRandom(dailySeed(day)).next, coversForLevel(dailyLevel(day)));

  test("the same date always gives the same puzzle and board, the next date another", () => {
    expect(dailyLevel(20800)).toEqual(dailyLevel(20800));
    expect(boardOf(20800)).toEqual(boardOf(20800));
    expect(boardOf(20801)).not.toEqual(boardOf(20800));
  });

  test("every day of two years is a real, unfinished puzzle with rising star scores", () => {
    for (let day = 20800; day < 21530; day += 1) {
      const { goals, moves, stars } = dailyLevel(day);
      expect(goals.length).toBeGreaterThan(0);
      expect(goalsMet(goals.map((goal) => goal.count))).toBe(false);
      const gems = goals.flatMap((goal) => goal.kind === "gem" ? [goal.gem] : []);
      expect(new Set(gems).size).toBe(gems.length);
      expect(moves).toBeGreaterThanOrEqual(15);
      expect([...stars].sort((a, b) => a - b)).toEqual(stars);
    }
  });

  test("the day changes at local midnight and is named after the local date", () => {
    const lateEvening = new Date(2026, 11, 27, 23, 59);
    const morning = new Date(2026, 11, 28, 0, 1);
    expect(dayNumber(morning)).toBe(dayNumber(lateEvening) + 1);
    expect(dayLabel(dayNumber(lateEvening))).toBe("12 月 27 日");
  });

  test("a random stream continues from its saved state", () => {
    const stream = new SeededRandom(7);
    stream.next();
    const copy = new SeededRandom(stream.state);
    expect([copy.next(), copy.next()]).toEqual([stream.next(), stream.next()]);
  });
});
