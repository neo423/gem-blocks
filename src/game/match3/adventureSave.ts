import { BOARD_COLS, BOARD_ROWS, GEM_COLORS, SHUFFLES_PER_LEVEL, SPECIAL_BOMB, ULTIMATE_GEM } from "./balance";
import { LEVELS } from "./levels";
import type { Adventure, Board, GemValue, IceBoard, RoundSave, SpecialBoard } from "./types";

const ADVENTURE_KEY = "gem-blocks-adventure-v1";
// Written by the timed game that came before the adventure map.
const OLD_RUN_KEY = "gem-blocks-run-v1";
const OLD_BEST_KEY = "gem-blocks-save-v1";

export function saveAdventure(adventure: Adventure): void {
  try {
    localStorage.setItem(ADVENTURE_KEY, JSON.stringify(adventure));
  } catch {
    // Storage can be full or blocked; the current session still plays normally.
  }
}

export function loadAdventure(): Adventure {
  return parseAdventure(readJson(ADVENTURE_KEY)) ?? newAdventure(levelReachedBefore());
}

/** Accepts only data the game could have written; a damaged round is dropped without touching the stars. */
export function parseAdventure(data: unknown): Adventure | undefined {
  const saved = data as Adventure | null;
  if (!saved || !isIntegerIn(saved.unlocked, 1, LEVELS.length)) {
    return undefined;
  }
  const { unlocked, round } = saved;
  const perLevel = (values: unknown, max?: number) => LEVELS.map((_, index) => {
    const value = Array.isArray(values) ? values[index] : 0;
    return isIntegerIn(value, 0, max) ? value as number : 0;
  });
  const adventure = { unlocked, stars: perLevel(saved.stars, 3), scores: perLevel(saved.scores) };
  return isRound(round, unlocked) ? { ...adventure, round } : adventure;
}

function newAdventure(unlocked: number): Adventure {
  return { unlocked, stars: LEVELS.map(() => 0), scores: LEVELS.map(() => 0) };
}

/** Players of the timed game keep every level they had already reached. */
function levelReachedBefore() {
  const run = readJson(OLD_RUN_KEY) as { level?: unknown } | null;
  const best = readJson(OLD_BEST_KEY) as { bestLevel?: unknown } | null;
  const reached = [run?.level, best?.bestLevel].filter((level) => isIntegerIn(level, 1)) as number[];
  return Math.min(LEVELS.length, Math.max(1, ...reached));
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function isRound(round: RoundSave | undefined, unlocked: number): round is RoundSave {
  if (!round || !isIntegerIn(round.level, 1, unlocked)) {
    return false;
  }
  const { moves, goals } = LEVELS[round.level - 1];
  return isIntegerIn(round.movesLeft, 1, moves)
    && isIntegerIn(round.score, 0)
    && isIntegerIn(round.shufflesLeft, 0, SHUFFLES_PER_LEVEL)
    && Array.isArray(round.goalsLeft)
    && round.goalsLeft.length === goals.length
    && round.goalsLeft.every((left, index) => isIntegerIn(left, 0, goals[index].count))
    && round.goalsLeft.some((left) => left > 0)
    && isGrid(round.board, ULTIMATE_GEM)
    && isGrid(round.specials, SPECIAL_BOMB)
    && isGrid(round.ice, 1)
    && Array.isArray(round.nextGems)
    && round.nextGems.length > 0
    && round.nextGems.every((gem: GemValue) => isIntegerIn(gem, 0, GEM_COLORS - 1));
}

function isGrid(grid: Board | SpecialBoard | IceBoard, max: number): boolean {
  return Array.isArray(grid)
    && grid.length === BOARD_ROWS
    && grid.every((row) => Array.isArray(row) && row.length === BOARD_COLS && row.every((value) => isIntegerIn(value, 0, max)));
}

function isIntegerIn(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}
