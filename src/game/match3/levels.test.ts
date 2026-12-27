import { describe, expect, test } from "vitest";
import { countDownGoals, goalAmount, goalsMet, iceForLevel, LEVELS, starsForScore, type LevelGoal } from "./levels";

describe("adventure levels", () => {
  test("there are twenty, each with moves, goals and rising star scores", () => {
    expect(LEVELS).toHaveLength(20);
    LEVELS.forEach(({ moves, goals, stars }) => {
      expect(moves).toBeGreaterThanOrEqual(15);
      expect(goals.length).toBeGreaterThanOrEqual(1);
      expect(goals.length).toBeLessThanOrEqual(3);
      goals.forEach((goal) => expect(goal.count).toBeGreaterThan(0));
      expect([...stars].sort((a, b) => a - b)).toEqual(stars);
      expect(new Set(stars).size).toBe(3);
    });
  });

  test("the ice goal always equals the ice on the board, which fits and rests above the bottom", () => {
    LEVELS.forEach((level) => {
      level.ice.forEach((row) => expect(row).toMatch(/^[.#]{8}$/));
      const frozen = iceForLevel(level).flat().filter(Boolean).length;
      const goal = level.goals.find(({ kind }) => kind === "ice");
      expect(goal?.count ?? 0).toBe(frozen);
    });
    expect(iceForLevel(LEVELS[4])[9]).toEqual([0, 0, 1, 1, 1, 1, 0, 0]);
  });

  test("a clear counts only toward matching goals and never goes below zero", () => {
    const goals: LevelGoal[] = [
      { kind: "gem", gem: 0, count: 4 }, { kind: "ice", count: 3 }, { kind: "score", count: 500 }
    ];
    const left = countDownGoals(goals, [4, 3, 500], { gems: [0, 0, 0, 2], ice: 1, score: 120 });
    expect(left).toEqual([1, 2, 380]);
    expect(goalsMet(left)).toBe(false);
    const done = countDownGoals(goals, left, { gems: [0, 0], ice: 2, score: 900 });
    expect(done).toEqual([0, 0, 0]);
    expect(goalsMet(done)).toBe(true);
  });

  test("clearing a level is worth a star even with a low score", () => {
    const [level] = LEVELS;
    expect(starsForScore(level, 0)).toBe(1);
    expect(level.stars.map((score) => starsForScore(level, score))).toEqual([1, 2, 3]);
    expect(starsForScore(level, level.stars[2] - 1)).toBe(2);
  });

  test("names what is missing", () => {
    expect(goalAmount({ kind: "gem", gem: 0, count: 9 }, 3)).toBe("3 顆紅寶石");
    expect(goalAmount({ kind: "ice", count: 9 }, 2)).toBe("2 塊冰");
    expect(goalAmount({ kind: "score", count: 9 }, 1200)).toBe("1,200 分");
  });
});
