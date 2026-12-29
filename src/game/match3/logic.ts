import {
  BOARD_COLS,
  BOARD_ROWS,
  EMPTY_GEM,
  GEM_COLORS,
  SKIN_TIERS,
  SPECIAL_BOMB,
  SPECIAL_COLUMN,
  SPECIAL_NONE,
  SPECIAL_ROW,
  SPECIAL_ULTIMATE,
  ULTIMATE_GEM
} from "./balance";
import { COVER_CHAIN, COVER_CRACKED_CRATE, COVER_CRATE, COVER_NONE, COVER_VINE, coverKind, hidesGem } from "./covers";
import type { Board, Cell, CoverBoard, CoverKind, GemValue, MatchPlan, MatchRun, SkinTier, SpecialBoard, SpecialValue } from "./types";

type RandomFn = () => number;

export type GravityMove = {
  from: Cell;
  to: Cell;
};

export type GravitySpawn = {
  cell: Cell;
  value: GemValue;
};

export type GravityPlan = {
  moves: GravityMove[];
  spawns: GravitySpawn[];
};

/** Vines stop growing here, so the board always keeps room for a move. */
const MAX_COVERED = 36;

export function cellKey(cell: Cell) {
  return cell.row * BOARD_COLS + cell.col;
}

export function cellFromKey(key: number): Cell {
  return { row: Math.floor(key / BOARD_COLS), col: key % BOARD_COLS };
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => [...row]);
}

export function createEmptySpecialBoard(): SpecialBoard {
  return Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => SPECIAL_NONE as SpecialValue)
  );
}

export function createEmptyCoverBoard(): CoverBoard {
  return Array.from({ length: BOARD_ROWS }, () => Array.from({ length: BOARD_COLS }, () => 0 as const));
}

export function skinTierForLevel(level: number): SkinTier {
  const safeLevel = Math.max(1, Math.floor(level));
  return [...SKIN_TIERS].reverse().find((tier) => safeLevel >= tier.minLevel) ?? SKIN_TIERS[0];
}

/** Gems hidden in crates never line up, so pass the covers wherever the board may have some. */
export function findRuns(board: Board, covers?: CoverBoard): MatchRun[] {
  const gemAt = (row: number, col: number) => {
    const value = board[row]?.[col] ?? EMPTY_GEM;
    return value === ULTIMATE_GEM || hidesGem(covers?.[row]?.[col]) ? EMPTY_GEM : value;
  };
  const runs: MatchRun[] = [];
  const scan = (direction: MatchRun["direction"], lines: number, size: number, cellAt: (line: number, index: number) => Cell) => {
    for (let line = 0; line < lines; line += 1) {
      for (let start = 0, end = 0; start < size; start = end) {
        const first = cellAt(line, start);
        const value = gemAt(first.row, first.col);
        for (end = start + 1; end < size; end += 1) {
          const { row, col } = cellAt(line, end);
          if (gemAt(row, col) !== value) break;
        }
        const length = end - start;
        if (value !== EMPTY_GEM && length >= 3) {
          runs.push({ direction, length, cells: Array.from({ length }, (_, index) => cellAt(line, start + index)) });
        }
      }
    }
  };
  scan("horizontal", BOARD_ROWS, BOARD_COLS, (row, col) => ({ row, col }));
  scan("vertical", BOARD_COLS, BOARD_ROWS, (col, row) => ({ row, col }));
  return runs;
}

export function anyMatch(board: Board, covers?: CoverBoard) {
  return findRuns(board, covers).length > 0;
}

export function areAdjacent(a: Cell, b: Cell) {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

export function isInside(cell: Cell) {
  return cell.row >= 0 && cell.row < BOARD_ROWS && cell.col >= 0 && cell.col < BOARD_COLS;
}

export function swapCells<T>(board: T[][], a: Cell, b: Cell) {
  const value = board[a.row][a.col];
  board[a.row][a.col] = board[b.row][b.col];
  board[b.row][b.col] = value;
}

export function swapWouldMatch(board: Board, a: Cell, b: Cell, covers?: CoverBoard) {
  if (!isInside(a) || !isInside(b) || !areAdjacent(a, b)) {
    return false;
  }

  const copy = cloneBoard(board);
  swapCells(copy, a, b);
  return anyMatch(copy, covers);
}

export function findHint(board: Board, covers?: CoverBoard): [Cell, Cell] | null {
  const canSwap = (a: Cell, b: Cell) => isInside(b) && !covers?.[a.row][a.col] && !covers?.[b.row][b.col];
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      const here = { row, col };
      const right = { row, col: col + 1 };
      const down = { row: row + 1, col };
      if (canSwap(here, right) && swapWouldMatch(board, here, right, covers)) {
        return [here, right];
      }
      if (canSwap(here, down) && swapWouldMatch(board, here, down, covers)) {
        return [here, down];
      }
    }
  }
  return null;
}

/** Lightning and bombs go off when tapped; the star gem needs a neighbor to swap with. */
export function isTapSpecial(special: SpecialValue) {
  return special === SPECIAL_ROW || special === SPECIAL_COLUMN || special === SPECIAL_BOMB;
}

function findSpecialPair(board: Board, specials: SpecialBoard): [Cell, Cell] | null {
  const isSpecial = (cell: Cell) => isInside(cell)
    && board[cell.row][cell.col] !== EMPTY_GEM && specials[cell.row][cell.col] !== SPECIAL_NONE;
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      const here = { row, col };
      if (!isSpecial(here)) continue;
      const partner = [{ row, col: col + 1 }, { row: row + 1, col }].find(isSpecial);
      if (partner) return [here, partner];
    }
  }
  return null;
}

/** A single cell is a tap-to-detonate hint; two cells are a swap hint. */
export function findPlayableHint(board: Board, specials: SpecialBoard, covers?: CoverBoard): Cell[] | null {
  const pair = findSpecialPair(board, specials);
  if (pair) return pair;
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (board[row][col] === EMPTY_GEM) continue;
      const special = specials[row][col];
      const source = { row, col };
      if (isTapSpecial(special)) return [source];
      if (special === SPECIAL_ULTIMATE) {
        const target = [
          { row, col: col + 1 }, { row: row + 1, col },
          { row, col: col - 1 }, { row: row - 1, col }
        ].find((cell) => isInside(cell) && board[cell.row][cell.col] !== EMPTY_GEM && !covers?.[cell.row][cell.col]);
        if (target) return [source, target];
      }
    }
  }
  return findHint(board, covers);
}

export function planMatches(runs: MatchRun[], swapCellsForCreation: Cell[] = []): MatchPlan {
  const matched = new Set<number>();
  const creations: MatchPlan["creations"] = [];
  const creationKeys = new Set<number>();
  const create = (cell: Cell, special: SpecialValue) => {
    creationKeys.add(cellKey(cell));
    creations.push({ row: cell.row, col: cell.col, special });
  };
  runs.forEach((run) => run.cells.forEach((cell) => matched.add(cellKey(cell))));

  // Two crossing lines (L, T or +) make one bomb where they meet; a line of five still earns the star gem.
  const crossed = new Set<MatchRun>();
  const vertical = runs.filter((run) => run.direction === "vertical" && run.length < 5);
  runs.filter((run) => run.direction === "horizontal" && run.length < 5).forEach((across) => {
    const down = vertical.find((run) => !crossed.has(run) && sharedCell(across, run));
    if (!down) {
      return;
    }
    crossed.add(across).add(down);
    create(sharedCell(across, down)!, SPECIAL_BOMB);
  });

  runs.forEach((run) => {
    if (run.length < 4 || crossed.has(run)) {
      return;
    }

    const swappedCell = run.cells.find((cell) =>
      swapCellsForCreation.some((candidate) => candidate.row === cell.row && candidate.col === cell.col)
    );
    const creationCell = swappedCell ?? run.cells[Math.floor(run.length / 2)];
    const key = cellKey(creationCell);
    if (creationKeys.has(key)) {
      return;
    }

    create(creationCell, run.length >= 5 ? SPECIAL_ULTIMATE : run.direction === "horizontal" ? SPECIAL_ROW : SPECIAL_COLUMN);
  });

  return { matched, creations, creationKeys };
}

function sharedCell(across: MatchRun, down: MatchRun) {
  return across.cells.find((cell) => down.cells.some((other) => other.row === cell.row && other.col === cell.col));
}

/** Every on-board key within `reach` cells of `center`; an infinite reach covers the full line. */
function keysAround(center: Cell, rowReach: number, colReach: number) {
  const keys: number[] = [];
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (Math.abs(row - center.row) <= rowReach && Math.abs(col - center.col) <= colReach) {
        keys.push(cellKey({ row, col }));
      }
    }
  }
  return keys;
}

export function expandRemoval(matched: Set<number>, creationKeys: Set<number>, specials: SpecialBoard) {
  const remove = new Set<number>();
  const queue: number[] = [];

  matched.forEach((key) => {
    // A new special keeps its cell, but an older special it replaces must still fire.
    if (!creationKeys.has(key)) {
      remove.add(key);
    }
    const { row, col } = cellFromKey(key);
    if (specials[row][col] !== SPECIAL_NONE) {
      queue.push(key);
    }
  });

  const triggered = new Set<number>();
  while (queue.length > 0) {
    const key = queue.shift()!;
    if (triggered.has(key)) {
      continue;
    }
    triggered.add(key);
    const { row, col } = cellFromKey(key);
    const special = specials[row][col];
    const affected = special === SPECIAL_BOMB
      ? keysAround({ row, col }, 1, 1)
      : keysAround({ row, col },
        special === SPECIAL_ROW ? 0 : Infinity,
        special === SPECIAL_COLUMN ? 0 : Infinity);

    affected.forEach((affectedKey) => {
      if (creationKeys.has(affectedKey)) {
        return;
      }
      remove.add(affectedKey);
      const cell = cellFromKey(affectedKey);
      if (specials[cell.row][cell.col] !== SPECIAL_NONE && !triggered.has(affectedKey)) {
        queue.push(affectedKey);
      }
    });
  }

  return remove;
}

export type CoverHit = { kind: CoverKind; gone: boolean };

/**
 * A cover takes the hit for its gem: whatever covered gem was hit loses its cover, or a crate its first layer, and stays.
 * Clearing beside a cover hits it too, except for chains, whose own gem must be cleared.
 * Takes the covered gems out of `remove`, updates `covers`, and returns what was hit, by cell.
 */
export function breakCovers(covers: CoverBoard, remove: Set<number>, created: Set<number>): Map<number, CoverHit> {
  const hits = new Map<number, CoverHit>();
  const hit = ({ row, col }: Cell) => {
    const value = covers[row][col];
    hits.set(cellKey({ row, col }), { kind: coverKind(value)!, gone: value !== COVER_CRATE });
  };
  [...remove, ...created].forEach((key) => {
    const cell = cellFromKey(key);
    if (covers[cell.row][cell.col]) {
      hit(cell);
      return;
    }
    neighborsOf(cell).filter(({ row, col }) => covers[row][col] && covers[row][col] !== COVER_CHAIN).forEach(hit);
  });
  hits.forEach(({ gone }, key) => {
    const { row, col } = cellFromKey(key);
    covers[row][col] = gone ? COVER_NONE : COVER_CRACKED_CRATE;
    remove.delete(key);
  });
  return hits;
}

/** A vine creeps onto one plain gem next to it. Returns that cell, or null when nothing can grow. */
export function growVine(covers: CoverBoard, specials: SpecialBoard, random: RandomFn): Cell | null {
  const covered = covers.flat().filter(Boolean).length;
  if (covered >= MAX_COVERED) return null;
  const targets = covers.flatMap((cells, row) => cells.flatMap((value, col) => value === COVER_VINE ? neighborsOf({ row, col }) : []))
    .filter(({ row, col }) => !covers[row][col] && specials[row][col] === SPECIAL_NONE);
  if (targets.length === 0) return null;
  const target = targets[Math.floor(random() * targets.length)];
  covers[target.row][target.col] = COVER_VINE;
  return target;
}

function neighborsOf({ row, col }: Cell): Cell[] {
  return [{ row: row - 1, col }, { row: row + 1, col }, { row, col: col - 1 }, { row, col: col + 1 }].filter(isInside);
}

export function ultimateSwapRemoval(board: Board, specials: SpecialBoard, a: Cell, b: Cell, covers?: CoverBoard) {
  const aIsUltimate = specials[a.row][a.col] === SPECIAL_ULTIMATE;
  const bIsUltimate = specials[b.row][b.col] === SPECIAL_ULTIMATE;
  if (!aIsUltimate && !bIsUltimate) {
    return null;
  }

  const remove = new Set<number>();
  if (aIsUltimate && bIsUltimate) {
    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        remove.add(cellKey({ row, col }));
      }
    }
    return remove;
  }

  const ultimateCell = aIsUltimate ? a : b;
  const targetCell = aIsUltimate ? b : a;
  const targetValue = board[targetCell.row][targetCell.col];
  remove.add(cellKey(ultimateCell));
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (board[row][col] === targetValue && !hidesGem(covers?.[row][col])) {
        remove.add(cellKey({ row, col }));
      }
    }
  }
  return remove;
}

export type SpecialSwapKind = "color" | "cross" | "bigCross" | "bigBomb" | "lineStorm" | "bombStorm" | "clear";

export type SpecialSwap = {
  kind: SpecialSwapKind;
  remove: Set<number>;
  /** Specials as they fire: the swapped pair is spent, and a storm arms every gem of the chosen color. */
  specials: SpecialBoard;
};

/** Resolves a swap that works without a match. Call after swapping; `b` is where the moved gem landed. */
export function specialSwap(board: Board, specials: SpecialBoard, a: Cell, b: Cell, covers?: CoverBoard): SpecialSwap | null {
  const specialA = specials[a.row][a.col];
  const specialB = specials[b.row][b.col];
  const armed = specials.map((row) => [...row]) as SpecialBoard;
  const fire = (kind: SpecialSwapKind, start: Iterable<number>): SpecialSwap =>
    ({ kind, remove: expandRemoval(new Set(start), new Set(), armed), specials: armed });

  const colorRemoval = ultimateSwapRemoval(board, specials, a, b, covers);
  if (colorRemoval) {
    if (specialA === SPECIAL_ULTIMATE) armed[a.row][a.col] = SPECIAL_NONE;
    if (specialB === SPECIAL_ULTIMATE) armed[b.row][b.col] = SPECIAL_NONE;
    if (specialA === specialB) {
      return fire("clear", colorRemoval);
    }
    const partner = specialA === SPECIAL_ULTIMATE ? specialB : specialA;
    if (partner === SPECIAL_NONE) {
      return fire("color", colorRemoval);
    }
    const color = board[specialA === SPECIAL_ULTIMATE ? b.row : a.row][specialA === SPECIAL_ULTIMATE ? b.col : a.col];
    colorRemoval.forEach((key) => {
      const { row, col } = cellFromKey(key);
      if (board[row][col] === color && armed[row][col] === SPECIAL_NONE) {
        armed[row][col] = partner === SPECIAL_BOMB ? SPECIAL_BOMB : (row + col) % 2 === 0 ? SPECIAL_ROW : SPECIAL_COLUMN;
      }
    });
    return fire(partner === SPECIAL_BOMB ? "bombStorm" : "lineStorm", colorRemoval);
  }

  if (specialA === SPECIAL_NONE || specialB === SPECIAL_NONE) {
    return null;
  }
  armed[a.row][a.col] = SPECIAL_NONE;
  armed[b.row][b.col] = SPECIAL_NONE;
  const bombs = [specialA, specialB].filter((special) => special === SPECIAL_BOMB).length;
  if (bombs === 2) {
    return fire("bigBomb", keysAround(b, 2, 2));
  }
  const reach = bombs === 1 ? 1 : 0;
  return fire(bombs === 1 ? "bigCross" : "cross", [...keysAround(b, reach, Infinity), ...keysAround(b, Infinity, reach)]);
}

export function applyGravity(board: Board, specials: SpecialBoard, spawn: () => GemValue) {
  applyGravityWithPlan(board, specials, spawn);
}

export function applyGravityWithPlan(
  board: Board, specials: SpecialBoard, spawn: () => GemValue, covers?: CoverBoard
): GravityPlan {
  const plan: GravityPlan = { moves: [], spawns: [] };

  for (let col = 0; col < BOARD_COLS; col += 1) {
    let writeRow = BOARD_ROWS - 1;
    for (let row = BOARD_ROWS - 1; row >= 0; row -= 1) {
      if (board[row][col] === EMPTY_GEM) {
        continue;
      }
      board[writeRow][col] = board[row][col];
      specials[writeRow][col] = specials[row][col];
      if (writeRow !== row) {
        plan.moves.push({ from: { row, col }, to: { row: writeRow, col } });
        board[row][col] = EMPTY_GEM;
        specials[row][col] = SPECIAL_NONE;
        if (covers) {
          covers[writeRow][col] = covers[row][col];
          covers[row][col] = COVER_NONE;
        }
      }
      writeRow -= 1;
    }

    for (let row = writeRow; row >= 0; row -= 1) {
      const value = spawn();
      board[row][col] = value;
      specials[row][col] = SPECIAL_NONE;
      plan.spawns.push({ cell: { row, col }, value });
    }
  }

  return plan;
}

export function makeBoard(random: RandomFn = Math.random, covers?: CoverBoard): Board {
  let seed = Math.floor(random() * 0x7fffffff) || 0x6d2b79f5;

  for (let attempt = 0; attempt < 240; attempt += 1) {
    const next = seededRandom(seed + attempt * 1013904223);
    const board = Array.from({ length: BOARD_ROWS }, () => Array.from({ length: BOARD_COLS }, () => EMPTY_GEM as GemValue));

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        board[row][col] = pickGemWithoutImmediateRun(board, row, col, next);
      }
    }

    if (!anyMatch(board) && findHint(board, covers)) {
      return board;
    }
  }

  return forcedMoveBoard();
}

/** Covered gems stay where they are; everything else trades places. */
export function shuffleBoard(board: Board, specials: SpecialBoard, random: RandomFn = Math.random, covers?: CoverBoard) {
  const pieces: Array<{ gem: GemValue; special: SpecialValue }> = [];
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (!covers?.[row][col]) pieces.push({ gem: board[row][col], special: specials[row][col] });
    }
  }

  let seed = Math.floor(random() * 0x7fffffff) || 0x3c6ef372;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const next = seededRandom(seed + attempt * 1664525);
    const shuffled = [...pieces];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const target = Math.floor(next() * (index + 1));
      const value = shuffled[index];
      shuffled[index] = shuffled[target];
      shuffled[target] = value;
    }

    writePieces(board, specials, shuffled, covers);
    if (!anyMatch(board, covers) && findPlayableHint(board, specials, covers)) {
      return;
    }
  }

  const replacement = makeBoard(random, covers);
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      board[row][col] = replacement[row][col];
      specials[row][col] = SPECIAL_NONE;
    }
  }
}

function pickGemWithoutImmediateRun(board: Board, row: number, col: number, random: RandomFn): GemValue {
  const candidates = Array.from({ length: GEM_COLORS }, (_, index) => index as GemValue);
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    const value = candidates[index];
    candidates[index] = candidates[target];
    candidates[target] = value;
  }

  return (
    candidates.find((candidate) => {
      const horizontalRun = col >= 2 && board[row][col - 1] === candidate && board[row][col - 2] === candidate;
      const verticalRun = row >= 2 && board[row - 1][col] === candidate && board[row - 2][col] === candidate;
      return !horizontalRun && !verticalRun;
    }) ?? candidates[0]
  );
}

function seededRandom(initialSeed: number): RandomFn {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function forcedMoveBoard(): Board {
  const board: Board = [
    [0, 1, 0, 2, 3, 4, 5, 0],
    [1, 0, 2, 3, 4, 5, 0, 1],
    [2, 0, 3, 4, 5, 0, 1, 2],
    [3, 4, 5, 0, 1, 2, 3, 4],
    [4, 5, 0, 1, 2, 3, 4, 5],
    [5, 1, 2, 3, 4, 5, 0, 1],
    [1, 2, 3, 4, 5, 0, 1, 2],
    [2, 3, 4, 5, 0, 1, 2, 3],
    [3, 4, 5, 0, 1, 2, 3, 4],
    [4, 5, 0, 1, 2, 3, 4, 5]
  ];

  if (anyMatch(board) || !findHint(board)) {
    throw new Error("Forced move fallback board is invalid");
  }

  return board;
}

function writePieces(
  board: Board, specials: SpecialBoard, pieces: Array<{ gem: GemValue; special: SpecialValue }>, covers?: CoverBoard
) {
  let index = 0;
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (covers?.[row][col]) continue;
      board[row][col] = pieces[index].gem;
      specials[row][col] = pieces[index].special;
      index += 1;
    }
  }
}
