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
import type { Board, Cell, GemValue, IceBoard, MatchPlan, MatchRun, SkinTier, SpecialBoard, SpecialValue } from "./types";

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

export function createEmptyIceBoard(): IceBoard {
  return Array.from({ length: BOARD_ROWS }, () => Array.from({ length: BOARD_COLS }, () => 0 as const));
}

export function skinTierForLevel(level: number): SkinTier {
  const safeLevel = Math.max(1, Math.floor(level));
  return [...SKIN_TIERS].reverse().find((tier) => safeLevel >= tier.minLevel) ?? SKIN_TIERS[0];
}

export function findRuns(board: Board): MatchRun[] {
  const runs: MatchRun[] = [];

  for (let row = 0; row < BOARD_ROWS; row += 1) {
    let col = 0;
    while (col < BOARD_COLS) {
      const value = board[row][col];
      if (value === EMPTY_GEM || value === ULTIMATE_GEM) {
        col += 1;
        continue;
      }

      const start = col;
      while (col < BOARD_COLS && board[row][col] === value) {
        col += 1;
      }

      const length = col - start;
      if (length >= 3) {
        runs.push({
          direction: "horizontal",
          length,
          cells: Array.from({ length }, (_, index) => ({ row, col: start + index }))
        });
      }
    }
  }

  for (let col = 0; col < BOARD_COLS; col += 1) {
    let row = 0;
    while (row < BOARD_ROWS) {
      const value = board[row][col];
      if (value === EMPTY_GEM || value === ULTIMATE_GEM) {
        row += 1;
        continue;
      }

      const start = row;
      while (row < BOARD_ROWS && board[row][col] === value) {
        row += 1;
      }

      const length = row - start;
      if (length >= 3) {
        runs.push({
          direction: "vertical",
          length,
          cells: Array.from({ length }, (_, index) => ({ row: start + index, col }))
        });
      }
    }
  }

  return runs;
}

export function anyMatch(board: Board) {
  return findRuns(board).length > 0;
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

export function swapWouldMatch(board: Board, a: Cell, b: Cell) {
  if (!isInside(a) || !isInside(b) || !areAdjacent(a, b)) {
    return false;
  }

  const copy = cloneBoard(board);
  swapCells(copy, a, b);
  return anyMatch(copy);
}

export function findHint(board: Board, ice?: IceBoard): [Cell, Cell] | null {
  const canSwap = (a: Cell, b: Cell) => isInside(b) && !ice?.[a.row][a.col] && !ice?.[b.row][b.col];
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      const here = { row, col };
      const right = { row, col: col + 1 };
      const down = { row: row + 1, col };
      if (canSwap(here, right) && swapWouldMatch(board, here, right)) {
        return [here, right];
      }
      if (canSwap(here, down) && swapWouldMatch(board, here, down)) {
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
export function findPlayableHint(board: Board, specials: SpecialBoard, ice?: IceBoard): Cell[] | null {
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
        ].find((cell) => isInside(cell) && board[cell.row][cell.col] !== EMPTY_GEM && !ice?.[cell.row][cell.col]);
        if (target) return [source, target];
      }
    }
  }
  return findHint(board, ice);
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

/**
 * Ice takes the hit for its gem: a frozen gem that was hit, or that touches a cleared cell, loses its ice and stays.
 * Takes frozen gems out of `remove`, clears them from `ice`, and returns the cells whose ice broke.
 */
export function crackIce(ice: IceBoard, remove: Set<number>, created: Set<number>): Set<number> {
  const cracked = new Set<number>();
  const isFrozen = ({ row, col }: Cell) => ice[row]?.[col] === 1;
  [...remove, ...created].forEach((key) => {
    const cell = cellFromKey(key);
    if (isFrozen(cell)) {
      cracked.add(key);
      return;
    }
    const { row, col } = cell;
    [{ row: row - 1, col }, { row: row + 1, col }, { row, col: col - 1 }, { row, col: col + 1 }]
      .filter(isFrozen)
      .forEach((neighbor) => cracked.add(cellKey(neighbor)));
  });
  cracked.forEach((key) => {
    const { row, col } = cellFromKey(key);
    ice[row][col] = 0;
    remove.delete(key);
  });
  return cracked;
}

export function ultimateSwapRemoval(board: Board, specials: SpecialBoard, a: Cell, b: Cell) {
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
      if (board[row][col] === targetValue) {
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
export function specialSwap(board: Board, specials: SpecialBoard, a: Cell, b: Cell): SpecialSwap | null {
  const specialA = specials[a.row][a.col];
  const specialB = specials[b.row][b.col];
  const armed = specials.map((row) => [...row]) as SpecialBoard;
  const fire = (kind: SpecialSwapKind, start: Iterable<number>): SpecialSwap =>
    ({ kind, remove: expandRemoval(new Set(start), new Set(), armed), specials: armed });

  const colorRemoval = ultimateSwapRemoval(board, specials, a, b);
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
  board: Board, specials: SpecialBoard, spawn: () => GemValue, ice?: IceBoard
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
        if (ice) {
          ice[writeRow][col] = ice[row][col];
          ice[row][col] = 0;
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

export function makeBoard(random: RandomFn = Math.random, ice?: IceBoard): Board {
  let seed = Math.floor(random() * 0x7fffffff) || 0x6d2b79f5;

  for (let attempt = 0; attempt < 240; attempt += 1) {
    const next = seededRandom(seed + attempt * 1013904223);
    const board = Array.from({ length: BOARD_ROWS }, () => Array.from({ length: BOARD_COLS }, () => EMPTY_GEM as GemValue));

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        board[row][col] = pickGemWithoutImmediateRun(board, row, col, next);
      }
    }

    if (!anyMatch(board) && findHint(board, ice)) {
      return board;
    }
  }

  return forcedMoveBoard();
}

/** Frozen gems stay where they are; everything else trades places. */
export function shuffleBoard(board: Board, specials: SpecialBoard, random: RandomFn = Math.random, ice?: IceBoard) {
  const pieces: Array<{ gem: GemValue; special: SpecialValue }> = [];
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (!ice?.[row][col]) pieces.push({ gem: board[row][col], special: specials[row][col] });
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

    writePieces(board, specials, shuffled, ice);
    if (!anyMatch(board) && findPlayableHint(board, specials, ice)) {
      return;
    }
  }

  const replacement = makeBoard(random, ice);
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
  board: Board, specials: SpecialBoard, pieces: Array<{ gem: GemValue; special: SpecialValue }>, ice?: IceBoard
) {
  let index = 0;
  for (let row = 0; row < BOARD_ROWS; row += 1) {
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (ice?.[row][col]) continue;
      board[row][col] = pieces[index].gem;
      specials[row][col] = pieces[index].special;
      index += 1;
    }
  }
}
