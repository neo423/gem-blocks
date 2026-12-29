import { BOARD_ROWS } from "./balance";
import { formatNumber } from "./format";
import { COVER_KINDS, COVERS } from "./covers";
import { createEmptyCoverBoard } from "./logic";
import type { CoverBoard, CoverKind, GameMode, GemValue, SceneKey } from "./types";

export type LevelGoal =
  | { kind: "gem"; gem: GemValue; count: number }
  | { kind: CoverKind; count: number }
  | { kind: "score"; count: number };

export type Level = {
  moves: number;
  goals: LevelGoal[];
  /** Scores that earn the first, second and third star. Clearing a level always earns at least one. */
  stars: [number, number, number];
  /** Rows of covers from the bottom of the board up to the first listed row; covers.ts lists the marks. */
  covers: string[];
};

/** What one clear achieved, for counting down the goals. */
export type ClearResult = { gems: GemValue[]; covers: CoverKind[]; score: number };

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

export function level(moves: number, stars: Level["stars"], goals: LevelGoal[], covers: string[] = []): Level {
  const cover = COVER_KINDS.map((kind) => ({ kind, count: covers.join("").split(COVERS[kind].mark).length - 1 }));
  return { moves, stars, covers, goals: [...goals, ...cover.filter(({ count }) => count > 0)] };
}

/** Rules for the modes without moves or goals. */
export const FREE_PLAY: Level = { moves: 0, goals: [], stars: [0, 0, 0], covers: [] };

// Moves and star scores come from simulated play with heroes helping; re-check them whenever a rule, a skill or a goal changes.
export const LEVELS: Level[] = [
  level(20, [1700, 2200, 2700], [collect(RED, 15)]),
  level(22, [1900, 2400, 2900], [collect(BLUE, 18)]),
  level(24, [2100, 2600, 3100], [collect(GREEN, 15), collect(YELLOW, 15)]),
  level(20, [1800, 2300, 2800], [reach(1300)]),
  level(24, [2000, 2500, 3000], [], ["..####.."]),
  level(19, [1900, 2300, 2900], [collect(PURPLE, 18)], ["..####..", "........"]),
  level(18, [1700, 2300, 2900], [collect(WHITE, 18), collect(RED, 18)]),
  level(19, [2000, 2400, 3100], [collect(RED, 20)], ["..####..", "..####.."]),
  level(20, [2100, 2700, 3300], [reach(1800)]),
  level(18, [1800, 2300, 2800], [], [".######.", ".######.", ".######."]),
  level(17, [1700, 2300, 2900], [collect(YELLOW, 18), collect(BLUE, 18), collect(GREEN, 18)]),
  level(17, [1800, 2300, 2800], [collect(GREEN, 22)], [".#....#.", ".#....#.", ".#....#.", ".#....#.", "........"]),
  level(18, [2100, 2600, 3100], [reach(1800)], ["...##...", "..####..", "...##..."]),
  level(17, [1800, 2400, 3100], [collect(PURPLE, 22), collect(WHITE, 22)], ["..#..#..", "........"]),
  level(13, [1300, 1700, 2100], [], ["..####..", ".##..##.", "##....##", ".##..##.", "..####..", "........"]),
  level(23, [2600, 3400, 4200], [collect(BLUE, 35)]),
  level(18, [2000, 2600, 3200], [collect(RED, 22), collect(YELLOW, 22)], [".######.", "........"]),
  level(21, [2700, 3200, 3800], [reach(2400)], [".#.#.#..", "..#.#.#.", ".#.#.#.."]),
  level(18, [2100, 2600, 3300], [collect(GREEN, 22), collect(PURPLE, 22), collect(WHITE, 22)]),
  level(19, [2200, 2800, 3500], [collect(RED, 25)], ["...##...", "..####..", ".######.", ".######."]),
  // Region 2: chains.
  level(27, [2800, 3300, 4000], [], ["x......x", "..xxxx..", "........"]),
  level(22, [2500, 2900, 3500], [collect(RED, 22)], ["..x..x..", "..x..x..", "........"]),
  level(21, [2400, 2900, 3500], [collect(BLUE, 20), collect(WHITE, 20)], ["xx....xx", "........", "........"]),
  level(25, [2600, 3100, 3800], [], ["..xxxx..", "..x##x..", "..xxxx..", "........"]),
  level(25, [3000, 3600, 4200], [reach(2200)], ["x.x..x.x", ".x....x.", "........"]),
  level(23, [2700, 3200, 3800], [collect(GREEN, 24), collect(PURPLE, 24)], ["...xx...", "...xx..."]),
  level(27, [2900, 3500, 4400], [], ["xxx..xxx", "........", "xxx..xxx", "........"]),
  level(23, [2700, 3300, 3800], [collect(YELLOW, 25)], [".######.", ".x....x.", ".x....x.", "........"]),
  level(29, [3600, 4200, 5000], [collect(RED, 20), collect(BLUE, 20)], ["x......x", "x......x", "x......x", "x......x"]),
  level(26, [3600, 4000, 4500], [reach(3000)], ["..xxxx..", "........", "..####..", "........"]),
  level(22, [2700, 3300, 3800], [collect(WHITE, 30), collect(GREEN, 20)], [".xx..xx.", "........"]),
  level(22, [2600, 3300, 4000], [collect(PURPLE, 24)], ["#x#..#x#", "x#x..x#x", "........"]),
  level(21, [2400, 2800, 3500], [], ["...xx...", "..x##x..", ".x####x.", "..x##x..", "...xx...", "........"]),
  // Region 3: crates.
  level(16, [1700, 2100, 2500], [], ["..BBBB..", "........"]),
  level(27, [3200, 3700, 4500], [collect(YELLOW, 24)], ["B......B", "B......B", "........"]),
  level(20, [2400, 2800, 3300], [collect(RED, 20), collect(GREEN, 20)], ["...BB...", "...BB...", "........"]),
  level(25, [3400, 3800, 4400], [reach(2800)], [".B.BB.B.", "........", "........"]),
  level(27, [3300, 3800, 4500], [collect(BLUE, 22)], ["B.x..x.B", "B.x..x.B", "........"]),
  level(20, [2200, 2700, 3300], [], ["BBB..BBB", "........", "..BBBB..", "........"]),
  level(23, [2700, 3200, 3900], [collect(WHITE, 24), collect(PURPLE, 24)], ["B..BB..B", "........"]),
  level(19, [2000, 2400, 3100], [], ["##BBBB##", "##....##", "........"]),
  level(23, [2900, 3500, 4100], [collect(GREEN, 30)], [".BB..BB.", ".BB..BB.", "........"]),
  level(26, [3400, 3900, 4500], [reach(2800)], ["x.B..B.x", ".x.BB.x.", "........"]),
  level(25, [3100, 3700, 4400], [collect(YELLOW, 22), collect(BLUE, 22)], ["BB....BB", "B......B", "........"]),
  level(20, [2400, 2900, 3500], [collect(RED, 24)], ["..BBBB..", "..xxxx..", "........"]),
  level(22, [2400, 3000, 3700], [], [".BBBBBB.", ".B....B.", ".B.##.B.", ".B....B.", "........"]),
  // Region 4: vines.
  level(14, [1400, 1800, 2300], [collect(YELLOW, 16)], ["..vvvv..", "...vv...", "........", "........"]),
  level(20, [2200, 2700, 3300], [collect(GREEN, 22)], ["v......v", "v......v", "........", "........"]),
  level(18, [2100, 2500, 3100], [collect(RED, 20), collect(WHITE, 20)], ["..v..v..", "........", "........"]),
  level(17, [1900, 2200, 2700], [], ["vv.##.vv", "v..##..v", "vv.##.vv", "........", "........"]),
  level(26, [3600, 4200, 4700], [reach(3000)], [".v.vv.v.", "........", "........"]),
  level(23, [2700, 3300, 3900], [collect(PURPLE, 24)], ["v..xx..v", "...xx...", "v......v", "........"]),
  level(19, [2000, 2500, 3000], [], ["vvv..vvv", "........", "........", "..xxxx..", "........"]),
  level(22, [2600, 3200, 3900], [collect(BLUE, 24)], ["...vv...", "........", "BB....BB", "........"]),
  level(20, [2400, 2900, 3500], [collect(YELLOW, 22), collect(GREEN, 22)], ["vv....vv", "........", "........"]),
  level(17, [1900, 2400, 2900], [], ["v......v", ".B.##.B.", "........", ".B.##.B.", "........"]),
  level(26, [3400, 4000, 4600], [reach(2700)], ["..vvvv..", "........", "x.x..x.x", "........"]),
  level(19, [2400, 3000, 3500], [collect(WHITE, 26)], [".vv..vv.", "........", "..BBBB..", "........"]),
  level(19, [2300, 2800, 3400], [collect(RED, 22), collect(PURPLE, 22)], ["v..vv..v", "........", "........"]),
  level(27, [3000, 3500, 4100], [], ["v..BB..v", "..xxxx..", "..x..x..", "v..BB..v", "........"])
];

/** Stretches of the adventure map, each bringing one new kind of cover. */
export const REGIONS: Array<{ name: string; from: number; scene: SceneKey; cover?: CoverKind }> = [
  { name: "城堡花園", from: 1, scene: "garden" },
  { name: "鐵鎖洞穴", from: 21, scene: "cave", cover: "chain" },
  { name: "沙漠寶藏", from: 34, scene: "desert", cover: "crate" },
  { name: "魔法森林", from: 47, scene: "forest", cover: "vine" }
];

/** The scenery a round is played in. Modes outside the adventure stay in the castle garden. */
export function sceneFor(game: GameMode, level: number): SceneKey {
  return (game === "adventure" && REGIONS.filter(({ from }) => from <= level).pop()?.scene) || "garden";
}

export function coversForLevel({ covers }: Level): CoverBoard {
  const board = createEmptyCoverBoard();
  covers.forEach((cells, index) => [...cells].forEach((mark, col) => {
    const kind = COVER_KINDS.find((each) => COVERS[each].mark === mark);
    if (kind) board[BOARD_ROWS - covers.length + index][col] = COVERS[kind].value;
  }));
  return board;
}

/** What is still left of every goal, in the same order as `goals`. */
export function countDownGoals(goals: LevelGoal[], left: number[], result: ClearResult): number[] {
  return goals.map((goal, index) => {
    if (goal.kind === "score") return Math.max(0, goal.count - result.score);
    const done = goal.kind === "gem"
      ? result.gems.filter((gem) => gem === goal.gem).length : result.covers.filter((kind) => kind === goal.kind).length;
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
  return goal.kind === "gem" ? `收集${GEM_NAMES[goal.gem]}` : goal.kind === "score" ? "拿到分數" : COVERS[goal.kind].task;
}

export function goalName(goal: LevelGoal) {
  return goal.kind === "gem" ? GEM_NAMES[goal.gem] : goal.kind === "score" ? "分數" : COVERS[goal.kind].name;
}

export function goalAmount(goal: LevelGoal, count: number) {
  return goal.kind === "gem" ? `${count} 顆${GEM_NAMES[goal.gem]}`
    : goal.kind === "score" ? `${formatNumber(count)} 分` : `${count} ${COVERS[goal.kind].unit}`;
}

/** How to deal with the newest kind of cover among the goals. */
export function coverTip(goals: LevelGoal[]) {
  const kind = COVER_KINDS.filter((each) => goals.some((goal) => goal.kind === each)).pop();
  return kind && COVERS[kind].tip;
}
