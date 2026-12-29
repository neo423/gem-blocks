import { describe, expect, test } from "vitest";
import { SPECIAL_BOMB, SPECIAL_ROW, ULTIMATE_GEM } from "./balance";
import { HERO_KEYS, isHeroUnlocked, skillCells, transformCells, type Position } from "./heroes";
import { collect, reach } from "./levels";
import { cellKey, createEmptyCoverBoard, createEmptySpecialBoard, findRuns, planMatches } from "./logic";

const position = (): Position => ({
  board: Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => ((r + c) % 6) as any)),
  specials: createEmptySpecialBoard(),
  covers: createEmptyCoverBoard()
});
const none = { goals: [], left: [] };
const random = () => 0.4;

describe("hero skills", () => {
  test("friends join as the adventure goes on", () => {
    expect([1, 5, 6, 11, 16].map((level) => HERO_KEYS.filter((hero) => isHeroUnlocked(hero, level)).length)).toEqual([1, 1, 2, 3, 4]);
    expect(isHeroUnlocked("cat", 20)).toBe(false);
  });

  test("the dog fetches only what the goals still need, then fills up with the most common gem", () => {
    const at = position();
    const goals = [collect(2, 20), collect(4, 20)];
    const colors = (left: number[]) => skillCells("dog", at, { goals, left }, random)!.map(({ row, col }) => at.board[row][col]);
    expect(colors([0, 9])).toEqual([4, 4, 4, 4, 4, 4]);
    expect(colors([2, 9]).filter((gem) => gem === 4)).toHaveLength(6);
    expect(colors([9, 9]).sort()).toEqual([2, 2, 2, 4, 4, 4]);
    const cells = skillCells("dog", at, { goals: [reach(1000)], left: [1000] }, random)!;
    expect(new Set(cells.map(cellKey)).size).toBe(6);
  });

  test("the dog breaks ice and leaves special gems alone", () => {
    const at = position();
    [[9, 3], [9, 4]].forEach(([row, col]) => { at.covers[row][col] = 1; });
    for (let col = 0; col < 8; col += 1) at.specials[0][col] = SPECIAL_ROW;
    const cells = skillCells("dog", at, { goals: [{ kind: "ice", count: 2 }], left: [2] }, random)!;
    expect(cells.filter(({ row, col }) => at.covers[row][col])).toHaveLength(2);
    expect(cells.some(({ row }) => row === 0)).toBe(false);
  });

  test("the dragon burns the chosen row and waits for a choice", () => {
    expect(skillCells("dragon", position(), none, random)).toBeNull();
    expect(skillCells("dragon", position(), none, random, { row: 7, col: 2 })).toEqual(
      Array.from({ length: 8 }, (_, col) => ({ row: 7, col }))
    );
  });

  test("the wizard lines up a bomb from every spot on the board", () => {
    for (let row = 0; row < 10; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const at = position();
        const color = at.board[row][col];
        const cells = skillCells("wizard", at, none, random, { row, col })!;
        transformCells("wizard", at, cells, { row, col });
        expect(cells).toHaveLength(5);
        expect(cells.every((cell) => at.board[cell.row][cell.col] === color)).toBe(true);
        expect(planMatches(findRuns(at.board), [cells[0]]).creations.map(({ special }) => special)).toContain(SPECIAL_BOMB);
      }
    }
  });

  test("the wizard cannot enchant a star gem and never overwrites one", () => {
    const at = position();
    at.board[4][4] = ULTIMATE_GEM;
    expect(skillCells("wizard", at, none, random, { row: 4, col: 4 })).toBeNull();
    const cells = skillCells("wizard", at, none, random, { row: 4, col: 3 })!;
    expect(cells.some(({ row, col }) => row === 4 && col === 4)).toBe(false);
  });

  test("crates hide their gem from the wizard, and the dog takes whichever cover is a goal", () => {
    const at = position();
    at.covers[4][4] = 3;
    expect(skillCells("wizard", at, none, random, { row: 4, col: 4 })).toBeNull();
    const cells = skillCells("wizard", at, none, random, { row: 4, col: 3 })!;
    expect(cells.some(({ row, col }) => row === 4 && col === 4)).toBe(false);
    const fetched = skillCells("dog", at, { goals: [{ kind: "crate", count: 1 }], left: [1] }, random)!;
    expect(fetched[0]).toEqual({ row: 4, col: 4 });
  });

  test("the penguin leaves three bombs on plain, unfrozen gems", () => {
    const at = position();
    at.covers = at.covers.map((row, index) => row.map(() => (index < 9 ? 1 : 0)));
    at.specials[9][0] = SPECIAL_ROW;
    const cells = skillCells("penguin", at, none, random)!;
    transformCells("penguin", at, cells);
    expect(at.specials.flat().filter((special) => special === SPECIAL_BOMB)).toHaveLength(3);
    expect(cells.every(({ row, col }) => row === 9 && col > 0)).toBe(true);
    at.covers = at.covers.map((row) => row.map(() => 1));
    expect(skillCells("penguin", at, none, random)).toBeNull();
  });
});
