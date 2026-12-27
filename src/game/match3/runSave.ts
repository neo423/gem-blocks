import {
  BASE_LEVEL_TIME_SECONDS,
  BOARD_COLS,
  BOARD_ROWS,
  GEM_COLORS,
  SHUFFLES_PER_LEVEL,
  SPECIAL_ULTIMATE,
  ULTIMATE_GEM
} from "./balance";
import type { Board, GemValue, SpecialBoard } from "./types";

const RUN_KEY = "gem-blocks-run-v1";

/** A level in progress, captured only while the board is settled. */
export type RoundSave = {
  levelScore: number;
  highestCombo: number;
  bestAtLevelStart: number;
  timeLeft: number;
  shufflesLeft: number;
  board: Board;
  specials: SpecialBoard;
  nextGems: GemValue[];
};

/** Without a round, the run continues from the start of `level`. */
export type RunSave = {
  level: number;
  totalAtLevelStart: number;
  round?: RoundSave;
};

export function saveRun(run: RunSave): void {
  try {
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
  } catch {
    // Storage can be full or blocked; the current session still plays normally.
  }
}

export function loadRun(): RunSave | undefined {
  try {
    return parseRun(JSON.parse(localStorage.getItem(RUN_KEY) ?? "null"));
  } catch {
    return undefined;
  }
}

/** Accepts only data the game could have written; a damaged round falls back to the start of its level. */
export function parseRun(data: unknown): RunSave | undefined {
  const run = data as RunSave | null;
  if (!run || !isIntegerIn(run.level, 1) || !isIntegerIn(run.totalAtLevelStart, 0)) {
    return undefined;
  }
  const { level, totalAtLevelStart, round } = run;
  return isRound(round) ? { level, totalAtLevelStart, round } : { level, totalAtLevelStart };
}

/** An untouched first level is the same as a new game, so there is nothing to continue. */
export function isWorthContinuing(run: RunSave | undefined): run is RunSave {
  return run !== undefined && (run.level > 1 || (run.round?.levelScore ?? 0) > 0);
}

function isRound(round: RoundSave | undefined): round is RoundSave {
  return Boolean(round)
    && isIntegerIn(round!.levelScore, 0)
    && isIntegerIn(round!.highestCombo, 0)
    && isIntegerIn(round!.bestAtLevelStart, 0)
    && isIntegerIn(round!.timeLeft, 1, BASE_LEVEL_TIME_SECONDS)
    && isIntegerIn(round!.shufflesLeft, 0, SHUFFLES_PER_LEVEL)
    && isGrid(round!.board, ULTIMATE_GEM)
    && isGrid(round!.specials, SPECIAL_ULTIMATE)
    && Array.isArray(round!.nextGems)
    && round!.nextGems.length > 0
    && round!.nextGems.every((gem) => isIntegerIn(gem, 0, GEM_COLORS - 1));
}

function isGrid(grid: unknown, max: number): boolean {
  return Array.isArray(grid)
    && grid.length === BOARD_ROWS
    && grid.every((row) => Array.isArray(row) && row.length === BOARD_COLS && row.every((value) => isIntegerIn(value, 0, max)));
}

function isIntegerIn(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}
