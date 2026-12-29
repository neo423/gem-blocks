import { BOARD_COLS, BOARD_ROWS, EMPTY_GEM, SPECIAL_BOMB, SPECIAL_NONE, ULTIMATE_GEM } from "./balance";
import { COVER_NONE, coverKind, hidesGem } from "./covers";
import type { LevelGoal } from "./levels";
import { cellKey, cloneBoard, findRuns, isInside } from "./logic";
import type { Board, Cell, CoverBoard, GameMode, HeroKey, SpecialBoard } from "./types";

export type Hero = {
  name: string;
  /** Joins the adventure when this level is reached. */
  minLevel: number;
  about: string;
  /** What the hero says once charged, and while the player picks a target. */
  ready: string;
  aim?: string;
  shout: string;
};

export const HEROES: Record<HeroKey, Hero> = {
  dog: { name: "小狗", minLevel: 1, about: "叼走 6 顆目標寶石", ready: "集滿了！點我叼寶石", shout: "叼走寶石！" },
  dragon: { name: "小龍", minLevel: 6, about: "噴火燒掉一整排", ready: "集滿了！點我噴火", aim: "要燒哪一排？點棋盤", shout: "噴火！" },
  wizard: {
    name: "魔法師", minLevel: 11, about: "把旁邊變同色，做出炸彈", ready: "集滿了！點我變魔法",
    aim: "點一顆，旁邊都變同色", shout: "變變變！"
  },
  penguin: { name: "企鵝", minLevel: 16, about: "丟出 3 顆炸彈", ready: "集滿了！點我丟炸彈", shout: "炸彈來了！" }
};
export const HERO_KEYS = Object.keys(HEROES) as HeroKey[];

/** The player picks a hero for the adventure; every other mode has its own host. */
export const MODE_HEROES: Record<Exclude<GameMode, "adventure">, HeroKey> = { rush: "dragon", daily: "wizard", relax: "penguin" };

/** Cleared gems needed for one skill. */
export const SKILL_CHARGE = 60;
const DOG_GEMS = 6;
const PENGUIN_BOMBS = 3;

export type Position = { board: Board; specials: SpecialBoard; covers: CoverBoard };
type Goals = { goals: LevelGoal[]; left: number[] };

export function isHeroUnlocked(hero: unknown, unlocked: number): hero is HeroKey {
  return HERO_KEYS.includes(hero as HeroKey) && HEROES[hero as HeroKey].minLevel <= unlocked;
}

/** The cells a skill acts on, or null when it would do nothing there. The wizard's first cell is the middle one. */
export function skillCells(hero: HeroKey, position: Position, goals: Goals, random: () => number, aim?: Cell): Cell[] | null {
  switch (hero) {
    case "dog": return fetchedCells(position, goals, random);
    case "dragon": return aim ? allCells().filter(({ row }) => row === aim.row) : null;
    case "wizard": return aim ? enchantedCells(position, aim) : null;
    case "penguin": {
      const cells = pick(allCells().filter((cell) => isPlain(position, cell)), PENGUIN_BOMBS, random);
      return cells.length > 0 ? cells : null;
    }
  }
}

/** Changes the board for the skills that leave gems behind. The others clear their cells instead. */
export function transformCells(hero: HeroKey, { board, specials }: Position, cells: Cell[], aim?: Cell) {
  if (hero === "penguin") cells.forEach(({ row, col }) => { specials[row][col] = SPECIAL_BOMB; });
  if (hero !== "wizard" || !aim) return;
  const color = board[aim.row][aim.col];
  cells.forEach(({ row, col }) => { board[row][col] = color; });
}

/** Unfinished goals first, the one furthest from done leading; then whatever color there is most of. */
function fetchedCells(position: Position, { goals, left }: Goals, random: () => number) {
  const { board, covers } = position;
  const plain = allCells().filter((cell) => isPlain(position, cell));
  const byColor = (gem: number) => plain.filter(({ row, col }) => board[row][col] === gem);
  const wanted = goals.flatMap((goal, index) => goal.kind === "score" ? [] : [{
    need: left[index],
    cells: shuffled(goal.kind === "gem" ? byColor(goal.gem)
      : allCells().filter(({ row, col }) => coverKind(covers[row][col]) === goal.kind), random)
  }]);
  const fetched: Cell[] = [];
  while (fetched.length < DOG_GEMS) {
    const next = wanted.filter(({ need, cells }) => need > 0 && cells.length > 0).sort((a, b) => b.need - a.need)[0];
    if (!next) break;
    fetched.push(next.cells.pop()!);
    next.need -= 1;
  }
  const taken = new Set(fetched.map(cellKey));
  const spare = [0, 1, 2, 3, 4, 5]
    .map((gem) => byColor(gem).filter((cell) => !taken.has(cellKey(cell))))
    .sort((a, b) => b.length - a.length)[0];
  fetched.push(...pick(spare, DOG_GEMS - fetched.length, random));
  return fetched.length > 0 ? fetched : null;
}

/** A plus around the tapped gem, moved inward at the edges so it always lines up. */
function enchantedCells({ board, covers }: Position, aim: Cell) {
  const color = board[aim.row][aim.col];
  const isFixed = ({ row, col }: Cell) => board[row][col] === ULTIMATE_GEM || hidesGem(covers[row][col]);
  if (isFixed(aim) || color === EMPTY_GEM) return null;
  const row = Math.min(BOARD_ROWS - 2, Math.max(1, aim.row));
  const col = Math.min(BOARD_COLS - 2, Math.max(1, aim.col));
  const cells = [{ row, col }, { row: row - 1, col }, { row: row + 1, col }, { row, col: col - 1 }, { row, col: col + 1 }]
    .filter((cell) => isInside(cell) && !isFixed(cell));
  const changed = cloneBoard(board);
  cells.forEach((cell) => { changed[cell.row][cell.col] = color; });
  return findRuns(changed, covers).length > 0 ? cells : null;
}

function isPlain({ board, specials, covers }: Position, { row, col }: Cell) {
  return board[row][col] !== EMPTY_GEM && specials[row][col] === SPECIAL_NONE && covers[row][col] === COVER_NONE;
}

function allCells(): Cell[] {
  return Array.from({ length: BOARD_ROWS * BOARD_COLS }, (_, key) => ({ row: Math.floor(key / BOARD_COLS), col: key % BOARD_COLS }));
}

function pick(cells: Cell[], count: number, random: () => number) {
  return shuffled(cells, random).slice(0, count);
}

function shuffled(cells: Cell[], random: () => number) {
  const result = [...cells];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}
