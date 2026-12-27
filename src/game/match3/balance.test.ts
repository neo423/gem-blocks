import { describe, expect, test } from "vitest";
import { BASE_TARGET_SCORE, targetForLevel } from "./balance";

describe("level targets", () => {
  test("start at the base target and rise every level", () => {
    expect(targetForLevel(1)).toBe(BASE_TARGET_SCORE);
    for (let level = 1; level < 30; level += 1) {
      expect(targetForLevel(level + 1)).toBeGreaterThan(targetForLevel(level));
    }
  });

  test("keep the final gem series reachable", () => {
    // Simulated hint-following play averages about 60 points per move and level 11 lasts 110 seconds.
    const secondsPerMove = 110 / (targetForLevel(11) / 60);
    expect(secondsPerMove).toBeGreaterThan(1.4);
  });
});
