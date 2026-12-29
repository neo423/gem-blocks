import { BOARD_COLS, BOARD_ROWS, SPECIAL_BOMB, SPECIAL_COLUMN, SPECIAL_NONE, SPECIAL_ROW, SPECIAL_ULTIMATE } from "./balance";
import { countDownGoals, type LevelGoal } from "./levels";
import {
  breakCovers, cellFromKey, cellKey, cloneBoard, expandRemoval, findPlayableHint, findRuns, isTapSpecial, planMatches,
  specialSwap, swapCells
} from "./logic";
import type { Board, Cell, CoverBoard, SpecialBoard, SpecialValue } from "./types";

type Position = { board: Board; specials: SpecialBoard; covers: CoverBoard };

// How many cleared gems one step toward a goal, or keeping a special gem for later, is worth.
const GEM_GOAL_WORTH = 2.5;
const COVER_GOAL_WORTH = 5;
// A crate only opens on the second hit, but the first one counts for something too.
const CRATE_DENT_WORTH = 3;
const SPECIAL_WORTH: Record<SpecialValue, number> = {
  [SPECIAL_NONE]: 0, [SPECIAL_ROW]: 5, [SPECIAL_COLUMN]: 5, [SPECIAL_BOMB]: 6, [SPECIAL_ULTIMATE]: 11
};

/** The move that helps the unfinished goals most, looking only at its first clear. One cell means tap it. */
export function findBestHint(position: Position, goals: LevelGoal[], left: number[]): Cell[] | null {
  let best: Cell[] | null = null;
  let bestWorth = 0;
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      const here = { row, col };
      const moves: Cell[][] = [[here, { row, col: col + 1 }], [here, { row: row + 1, col }]];
      if (isTapSpecial(position.specials[row][col])) moves.unshift([here]);
      moves.forEach((move) => {
        const worth = worthOf(move, position, goals, left);
        if (worth > bestWorth) {
          best = move;
          bestWorth = worth;
        }
      });
    }
  }
  return best ?? findPlayableHint(position.board, position.specials, position.covers);
}

function worthOf(move: Cell[], position: Position, goals: LevelGoal[], left: number[]) {
  const clear = firstClear(move, position);
  if (!clear) return 0;
  const { board, remove, created } = clear;
  const covers = position.covers.map((row) => [...row]);
  const specialsSpent = [...remove].reduce((sum, key) => {
    const { row, col } = cellFromKey(key);
    return sum + SPECIAL_WORTH[position.specials[row][col]];
  }, 0);
  const hits = [...breakCovers(covers, remove, new Set(created.keys())).values()];
  const gems = [...remove, ...created.keys()].map((key) => {
    const { row, col } = cellFromKey(key);
    return board[row][col];
  });
  const after = countDownGoals(goals, left, { gems, covers: hits.filter(({ gone }) => gone).map(({ kind }) => kind), score: 0 });
  const progress = goals.reduce((sum, goal, index) => goal.kind === "score" ? sum
    : sum + (left[index] - after[index]) * (goal.kind === "gem" ? GEM_GOAL_WORTH : COVER_GOAL_WORTH), 0)
    + hits.filter(({ gone }) => !gone).length * CRATE_DENT_WORTH;
  const specialsMade = [...created.values()].reduce<number>((sum, special) => sum + SPECIAL_WORTH[special], 0);
  return Math.max(0.1, remove.size + progress + specialsMade - specialsSpent);
}

function firstClear([a, b]: Cell[], position: Position) {
  const none = new Map<number, SpecialValue>();
  if (!b) {
    return { board: position.board, created: none, remove: expandRemoval(new Set([cellKey(a)]), new Set(), position.specials) };
  }
  if (b.row >= BOARD_ROWS || b.col >= BOARD_COLS || position.covers[a.row][a.col] || position.covers[b.row][b.col]) {
    return null;
  }
  const board = cloneBoard(position.board);
  const specials = position.specials.map((row) => [...row]) as SpecialBoard;
  swapCells(board, a, b);
  swapCells(specials, a, b);
  const swap = specialSwap(board, specials, a, b, position.covers);
  if (swap) return { board, created: none, remove: swap.remove };
  const runs = findRuns(board, position.covers);
  if (runs.length === 0) return null;
  const plan = planMatches(runs, [a, b]);
  const created = new Map(plan.creations.map((creation) => [cellKey(creation), creation.special]));
  return { board, created, remove: expandRemoval(plan.matched, plan.creationKeys, specials) };
}
