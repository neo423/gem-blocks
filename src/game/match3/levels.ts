import { BOARD_ROWS } from "./balance";
import { formatNumber } from "./format";
import { createEmptyIceBoard } from "./logic";
import type { GemValue, IceBoard } from "./types";

export type LevelGoal =
  | { kind: "gem"; gem: GemValue; count: number }
  | { kind: "ice"; count: number }
  | { kind: "score"; count: number };

export type Level = {
  moves: number;
  goals: LevelGoal[];
  /** Scores that earn the first, second and third star. Clearing a level always earns at least one. */
  stars: [number, number, number];
  /** Rows of ice from the bottom of the board up to the first listed row; "#" is a frozen gem. */
  ice: string[];
};

/** What one clear achieved, for counting down the goals. */
export type ClearResult = { gems: GemValue[]; ice: number; score: number };

export const MOVE_BONUS = 100;

const RED = 0;
const YELLOW = 1;
const GREEN = 2;
const BLUE = 3;
const PURPLE = 4;
const WHITE = 5;
const GEM_NAMES = ["紅寶石", "黃寶石", "綠寶石", "藍寶石", "紫寶石", "白鑽"];

export const collect = (gem: GemValue, count: number): LevelGoal => ({ kind: "gem", gem, count });
export const reach = (count: number): LevelGoal => ({ kind: "score", count });

export function level(moves: number, stars: Level["stars"], goals: LevelGoal[], ice: string[] = []): Level {
  const frozen = ice.join("").split("#").length - 1;
  return { moves, stars, ice, goals: frozen > 0 ? [...goals, { kind: "ice", count: frozen }] : goals };
}

/** Rules for the modes without moves or goals. */
export const FREE_PLAY: Level = { moves: 0, goals: [], stars: [0, 0, 0], ice: [] };

// Moves and star scores come from simulated play; re-check them whenever a rule or a goal changes.
export const LEVELS: Level[] = [
  level(20, [1700, 2200, 2700], [collect(RED, 15)]),
  level(22, [1900, 2400, 2900], [collect(BLUE, 18)]),
  level(24, [2100, 2600, 3100], [collect(GREEN, 15), collect(YELLOW, 15)]),
  level(20, [1800, 2300, 2800], [reach(1300)]),
  level(24, [2000, 2500, 3000], [], ["..####.."]),
  level(22, [2000, 2500, 3000], [collect(PURPLE, 18)], ["..####..", "........"]),
  level(22, [2000, 2500, 3000], [collect(WHITE, 18), collect(RED, 18)]),
  level(24, [2300, 2800, 3400], [collect(RED, 20)], ["..####..", "..####.."]),
  level(22, [2100, 2700, 3300], [reach(1800)]),
  level(26, [2500, 3100, 3700], [], [".######.", ".######.", ".######."]),
  level(20, [1800, 2300, 2900], [collect(YELLOW, 18), collect(BLUE, 18), collect(GREEN, 18)]),
  level(22, [2100, 2700, 3300], [collect(GREEN, 22)], [".#....#.", ".#....#.", ".#....#.", ".#....#.", "........"]),
  level(22, [2100, 2700, 3200], [reach(1800)], ["...##...", "..####..", "...##..."]),
  level(22, [2100, 2600, 3300], [collect(PURPLE, 22), collect(WHITE, 22)], ["..#..#..", "........"]),
  level(20, [1900, 2300, 2800], [], ["..####..", ".##..##.", "##....##", ".##..##.", "..####..", "........"]),
  level(28, [2800, 3600, 4300], [collect(BLUE, 35)]),
  level(22, [2100, 2700, 3400], [collect(RED, 22), collect(YELLOW, 22)], [".######.", "........"]),
  level(24, [2600, 3100, 3700], [reach(2400)], [".#.#.#..", "..#.#.#.", ".#.#.#.."]),
  level(22, [2100, 2700, 3300], [collect(GREEN, 22), collect(PURPLE, 22), collect(WHITE, 22)]),
  level(26, [2500, 3300, 3900], [collect(RED, 25)], ["...##...", "..####..", ".######.", ".######."])
];

export function iceForLevel({ ice }: Level): IceBoard {
  const board = createEmptyIceBoard();
  ice.forEach((cells, index) => [...cells].forEach((mark, col) => {
    if (mark === "#") board[BOARD_ROWS - ice.length + index][col] = 1;
  }));
  return board;
}

/** What is still left of every goal, in the same order as `goals`. */
export function countDownGoals(goals: LevelGoal[], left: number[], result: ClearResult): number[] {
  return goals.map((goal, index) => {
    if (goal.kind === "score") return Math.max(0, goal.count - result.score);
    const done = goal.kind === "ice" ? result.ice : result.gems.filter((gem) => gem === goal.gem).length;
    return Math.max(0, left[index] - done);
  });
}

export function goalsMet(left: number[]) {
  return left.every((count) => count === 0);
}

export function starsForScore({ stars }: Level, score: number) {
  return Math.max(1, stars.filter((needed) => score >= needed).length);
}

export function goalTask(goal: LevelGoal) {
  return goal.kind === "gem" ? `收集${GEM_NAMES[goal.gem]}` : goal.kind === "ice" ? "敲碎冰塊" : "拿到分數";
}

export function goalName(goal: LevelGoal) {
  return goal.kind === "gem" ? GEM_NAMES[goal.gem] : goal.kind === "ice" ? "冰塊" : "分數";
}

export function goalAmount(goal: LevelGoal, count: number) {
  return goal.kind === "gem" ? `${count} 顆${GEM_NAMES[goal.gem]}`
    : goal.kind === "ice" ? `${count} 塊冰` : `${formatNumber(count)} 分`;
}
