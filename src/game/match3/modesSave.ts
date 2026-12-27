import { RUSH_SECONDS } from "./balance";
import { dailyLevel, dayNumber } from "./daily";
import { fitsLevel, hasValidBoard, isIntegerIn, readJson, writeJson } from "./roundSave";
import type { DailyRecord, ModeRecords, RoundSave } from "./types";

const MODES_KEY = "gem-blocks-modes-v1";

export function saveModes(records: ModeRecords): void {
  writeJson(MODES_KEY, records);
}

export function loadModes(): ModeRecords {
  return parseModes(readJson(MODES_KEY));
}

/** Each mode is checked on its own, so damage in one never costs the player another. */
export function parseModes(data: unknown): ModeRecords {
  const { rush, daily, relax } = (data ?? {}) as Partial<ModeRecords>;
  const isRushRound = (round?: RoundSave) => hasValidBoard(round)
    && Number.isFinite(round.timeLeft) && round.timeLeft! > 0 && round.timeLeft! <= RUSH_SECONDS;
  const isDailyRound = (round?: RoundSave) => hasValidBoard(round)
    && isIntegerIn(round.day, 0) && Number.isInteger(round.dice) && fitsLevel(round, dailyLevel(round.day!));
  return {
    rush: {
      best: isIntegerIn(rush?.best, 0) ? rush!.best : 0,
      ...(isRushRound(rush?.round) && { round: rush!.round })
    },
    daily: {
      ...(isDailyRecord(daily) ? { day: daily.day, stars: daily.stars, score: daily.score, streak: daily.streak } : newDailyRecord()),
      ...(isDailyRound(daily?.round) && { round: daily!.round })
    },
    relax: hasValidBoard(relax?.round) ? { round: relax!.round } : {}
  };
}

/** The record after clearing the puzzle of `day`; the streak only grows on the first clear of a day. */
export function recordDaily(record: DailyRecord, day: number, stars: number, score: number): DailyRecord {
  if (record.day === day) {
    return { day, stars: Math.max(stars, record.stars), score: Math.max(score, record.score), streak: record.streak };
  }
  return { day, stars, score, streak: record.day === day - 1 ? record.streak + 1 : 1 };
}

/** Days in a row up to today; a missed day ends the streak. */
export function currentStreak(record: DailyRecord, today = dayNumber()) {
  return record.day >= today - 1 ? record.streak : 0;
}

function newDailyRecord(): DailyRecord {
  return { day: 0, stars: 0, score: 0, streak: 0 };
}

function isDailyRecord(record: DailyRecord | undefined): record is DailyRecord {
  return !!record && isIntegerIn(record.day, 1) && isIntegerIn(record.stars, 1, 3)
    && isIntegerIn(record.score, 0) && isIntegerIn(record.streak, 1);
}
