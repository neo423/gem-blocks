import { collect, level, reach, type Level } from "./levels";
import { SeededRandom } from "./seededRandom";
import type { GemValue } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

// One kind of puzzle per weekday; the date picks the colors and the board.
const PUZZLES: Array<(a: GemValue, b: GemValue, c: GemValue) => Level> = [
  (a, b) => level(22, [2000, 2500, 3000], [collect(a, 18), collect(b, 18)]),
  (a) => level(25, [2500, 3100, 3800], [collect(a, 20)], ["##....##", "##....##"]),
  (a, b, c) => level(20, [1800, 2300, 2900], [collect(a, 18), collect(b, 18), collect(c, 18)]),
  () => level(24, [2200, 2800, 3500], [reach(1800)], ["#..##..#", "#..##..#"]),
  () => level(24, [2300, 2900, 3500], [], ["...##...", "..####..", ".######.", "........"]),
  (a) => level(28, [2800, 3600, 4300], [collect(a, 34)]),
  (a, b) => level(24, [2300, 2800, 3500], [collect(a, 20), collect(b, 20)], [".##..##.", "........"])
];

/** Days are counted in the player's own calendar, so a new puzzle appears at local midnight. */
export function dayNumber(now = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / DAY_MS);
}

export function dayLabel(day: number): string {
  const date = new Date(day * DAY_MS);
  return `${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日`;
}

/** Everyone who plays on the same date starts from this seed. */
export function dailySeed(day: number): number {
  return Math.imul(day, 0x9e3779b1) | 0;
}

export function dailyLevel(day: number): Level {
  const random = new SeededRandom(dailySeed(day) ^ 0x5bd1e995);
  const colors: GemValue[] = [0, 1, 2, 3, 4, 5];
  const [a, b, c] = [0, 1, 2].map(() => colors.splice(Math.floor(random.next() * colors.length), 1)[0]);
  return PUZZLES[day % PUZZLES.length](a, b, c);
}
