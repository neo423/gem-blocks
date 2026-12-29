import { describe, expect, test } from "vitest";
import { COVER_KINDS, COVERS } from "./covers";
import { countDownGoals, goalAmount, coverTip, coversForLevel, goalsMet, LEVELS, REGIONS, sceneFor, starsForScore, type LevelGoal } from "./levels";

describe("adventure levels", () => {
  test("there are sixty, each with moves, goals and rising star scores", () => {
    expect(LEVELS).toHaveLength(60);
    LEVELS.forEach(({ moves, goals, stars }) => {
      expect(moves).toBeGreaterThanOrEqual(12);
      expect(goals.length).toBeGreaterThanOrEqual(1);
      expect(goals.length).toBeLessThanOrEqual(3);
      goals.forEach((goal) => expect(goal.count).toBeGreaterThan(0));
      expect([...stars].sort((a, b) => a - b)).toEqual(stars);
      expect(new Set(stars).size).toBe(3);
    });
  });

  test("every cover on the board is a goal, and each level only uses covers met so far", () => {
    LEVELS.forEach((level) => {
      level.covers.forEach((row) => expect(row).toMatch(/^[.#xBv]{8}$/));
      const values = coversForLevel(level).flat();
      COVER_KINDS.forEach((kind) => {
        const goal = level.goals.find((each) => each.kind === kind);
        expect(goal?.count ?? 0).toBe(values.filter((value) => value === COVERS[kind].value).length);
        const region = REGIONS.find(({ cover }) => cover === kind);
        if (goal && region) expect(LEVELS.indexOf(level) + 1).toBeGreaterThanOrEqual(region.from);
      });
      expect(values.filter(Boolean).length).toBeLessThanOrEqual(28);
    });
    expect(coversForLevel(LEVELS[4])[9]).toEqual([0, 0, 1, 1, 1, 1, 0, 0]);
  });

  test("every region has its own scenery, and the other modes stay in the garden", () => {
    expect([1, 20, 21, 33, 34, 46, 47, 60].map((level) => sceneFor("adventure", level)))
      .toEqual(["garden", "garden", "cave", "cave", "desert", "desert", "forest", "forest"]);
    expect(sceneFor("rush", 47)).toBe("garden");
    expect(new Set(REGIONS.map(({ scene }) => scene)).size).toBe(REGIONS.length);
  });

  test("every region opens with the cover it is named for", () => {
    REGIONS.slice(1).forEach(({ from, cover }) => {
      expect(LEVELS[from - 1].goals.some(({ kind }) => kind === cover)).toBe(true);
      expect(coverTip(LEVELS[from - 1].goals)).toBe(COVERS[cover!].tip);
    });
  });

  test("a clear counts only toward matching goals and never goes below zero", () => {
    const goals: LevelGoal[] = [
      { kind: "gem", gem: 0, count: 4 }, { kind: "ice", count: 3 }, { kind: "score", count: 500 }
    ];
    const left = countDownGoals(goals, [4, 3, 500], { gems: [0, 0, 0, 2], covers: ["ice", "vine"], score: 120 });
    expect(left).toEqual([1, 2, 380]);
    expect(goalsMet(left)).toBe(false);
    const done = countDownGoals(goals, left, { gems: [0, 0], covers: ["ice", "ice"], score: 900 });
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
    expect(goalAmount({ kind: "crate", count: 9 }, 4)).toBe("4 個木箱");
    expect(goalAmount({ kind: "score", count: 9 }, 1200)).toBe("1,200 分");
  });
});
