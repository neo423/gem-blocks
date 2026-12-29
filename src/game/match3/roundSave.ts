import { BOARD_COLS, BOARD_ROWS, GEM_COLORS, SHUFFLES_PER_LEVEL, SPECIAL_BOMB, ULTIMATE_GEM } from "./balance";
import { COVER_VINE } from "./covers";
import { SKILL_CHARGE } from "./heroes";
import type { Level } from "./levels";
import type { Board, GemValue, CoverBoard, RoundSave, SpecialBoard } from "./types";

/** Checks shared by every saved game: only data the game could have written is accepted. */

export function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the current session still plays normally.
  }
}

export function isIntegerIn(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

export function hasValidBoard(round: RoundSave | undefined): round is RoundSave {
  return !!round
    && isIntegerIn(round.score, 0)
    && isIntegerIn(round.shufflesLeft, 0, SHUFFLES_PER_LEVEL)
    && isIntegerIn(round.charge ?? 0, 0, SKILL_CHARGE)
    && isGrid(round.board, ULTIMATE_GEM)
    && isGrid(round.specials, SPECIAL_BOMB)
    && isGrid(round.ice, COVER_VINE)
    && Array.isArray(round.nextGems)
    && round.nextGems.length > 0
    && round.nextGems.every((gem: GemValue) => isIntegerIn(gem, 0, GEM_COLORS - 1));
}

/** The moves and goals left must be possible in, and not yet finish, the given level. */
export function fitsLevel(round: RoundSave, { moves, goals }: Level): boolean {
  return isIntegerIn(round.movesLeft, 1, moves)
    && Array.isArray(round.goalsLeft)
    && round.goalsLeft.length === goals.length
    && round.goalsLeft.every((left, index) => isIntegerIn(left, 0, goals[index].kind === "vine" ? BOARD_ROWS * BOARD_COLS : goals[index].count))
    && round.goalsLeft.some((left) => left > 0);
}

function isGrid(grid: Board | SpecialBoard | CoverBoard, max: number): boolean {
  return Array.isArray(grid)
    && grid.length === BOARD_ROWS
    && grid.every((row) => Array.isArray(row) && row.length === BOARD_COLS && row.every((value) => isIntegerIn(value, 0, max)));
}
