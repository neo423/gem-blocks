import { describe, expect, test } from "vitest";
import { SPECIAL_BOMB } from "./balance";
import { findBestHint } from "./hint";
import type { LevelGoal } from "./levels";
import { createEmptyCoverBoard, createEmptySpecialBoard } from "./logic";
import type { Board } from "./types";

/** Two separate matches are one swap away: red (0) at the top, blue (3) at the bottom. */
function position() {
  const board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => [1, 2, 4, 5][(r + c) % 4])) as Board;
  board[0][0] = board[0][1] = board[1][2] = 0;
  board[9][5] = board[9][6] = board[8][7] = 3;
  return { board, specials: createEmptySpecialBoard(), covers: createEmptyCoverBoard() };
}
const collect = (gem: 0 | 3): LevelGoal[] => [{ kind: "gem", gem, count: 9 }];

describe("goal-aware hint", () => {
  test("points at the match the level asks for", () => {
    expect(findBestHint(position(), collect(0), [9])).toEqual([{ row: 0, col: 2 }, { row: 1, col: 2 }]);
    expect(findBestHint(position(), collect(3), [9])).toEqual([{ row: 8, col: 7 }, { row: 9, col: 7 }]);
  });

  test("prefers breaking ice and never moves a frozen gem", () => {
    const start = position();
    start.covers[9][4] = 1;
    expect(findBestHint(start, [{ kind: "ice", count: 1 }], [1])).toEqual([{ row: 8, col: 7 }, { row: 9, col: 7 }]);
    start.covers[8][7] = 1;
    expect(findBestHint(start, collect(3), [9])).not.toContainEqual({ row: 8, col: 7 });
  });

  test("taps a bomb once it does more than an ordinary match", () => {
    const start = position();
    start.specials[5][4] = SPECIAL_BOMB;
    [[4, 3], [4, 4], [4, 5], [6, 3]].forEach(([row, col]) => { start.covers[row][col] = 1; });
    expect(findBestHint(start, [{ kind: "ice", count: 4 }], [4])).toEqual([{ row: 5, col: 4 }]);
  });

  test("does not change the board it looks at", () => {
    const start = position();
    const before = JSON.stringify(start);
    findBestHint(start, collect(0), [9]);
    expect(JSON.stringify(start)).toBe(before);
  });
});
