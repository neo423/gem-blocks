import { isHeroUnlocked } from "./heroes";
import { LEVELS } from "./levels";
import { fitsLevel, hasValidBoard, isIntegerIn, readJson, writeJson } from "./roundSave";
import type { Adventure, RoundSave } from "./types";

const ADVENTURE_KEY = "gem-blocks-adventure-v1";
// Written by the timed game that came before the adventure map.
const OLD_RUN_KEY = "gem-blocks-run-v1";
const OLD_BEST_KEY = "gem-blocks-save-v1";

export function saveAdventure(adventure: Adventure): void {
  writeJson(ADVENTURE_KEY, adventure);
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
  const { round } = saved;
  const perLevel = (values: unknown, max?: number) => LEVELS.map((_, index) => {
    const value = Array.isArray(values) ? values[index] : 0;
    return isIntegerIn(value, 0, max) ? value as number : 0;
  });
  const stars = perLevel(saved.stars, 3);
  // The map may have grown since the player finished what used to be the last level.
  const unlocked = stars[saved.unlocked - 1] > 0 ? Math.min(LEVELS.length, saved.unlocked + 1) : saved.unlocked;
  const hero = isHeroUnlocked(saved.hero, unlocked) ? saved.hero : "dog";
  const adventure = { unlocked, hero, stars, scores: perLevel(saved.scores) };
  return isRound(round, unlocked) ? { ...adventure, round } : adventure;
}

function newAdventure(unlocked: number): Adventure {
  return { unlocked, hero: "dog", stars: LEVELS.map(() => 0), scores: LEVELS.map(() => 0) };
}

/** Players of the timed game keep every level they had already reached. */
function levelReachedBefore() {
  const run = readJson(OLD_RUN_KEY) as { level?: unknown } | null;
  const best = readJson(OLD_BEST_KEY) as { bestLevel?: unknown } | null;
  const reached = [run?.level, best?.bestLevel].filter((level) => isIntegerIn(level, 1)) as number[];
  return Math.min(LEVELS.length, Math.max(1, ...reached));
}

function isRound(round: RoundSave | undefined, unlocked: number): round is RoundSave {
  return hasValidBoard(round) && isIntegerIn(round.level, 1, unlocked) && fitsLevel(round, LEVELS[round.level - 1]);
}
