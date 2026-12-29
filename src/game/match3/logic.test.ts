import { describe, expect, test } from "vitest";
import {
  anyMatch,
  applyGravity,
  applyGravityWithPlan,
  cellKey,
  breakCovers,
  createEmptyCoverBoard,
  createEmptySpecialBoard,
  expandRemoval,
  findHint,
  findPlayableHint,
  findRuns,
  growVine,
  makeBoard,
  planMatches,
  shuffleBoard,
  skinTierForLevel,
  specialSwap,
  swapWouldMatch,
  ultimateSwapRemoval
} from "./logic";
import {
  BOARD_COLS,
  BOARD_ROWS,
  EMPTY_GEM,
  SPECIAL_BOMB,
  SPECIAL_COLUMN,
  SPECIAL_NONE,
  SPECIAL_ROW,
  SPECIAL_ULTIMATE
} from "./balance";
import { COVER_CHAIN, COVER_CRACKED_CRATE, COVER_CRATE, COVER_VINE } from "./covers";
import type { Board, GemValue, SpecialValue } from "./types";

describe("match-3 logic", () => {
  test("finds horizontal and vertical runs of three or more gems", () => {
    const board: Board = [
      [0, 0, 0, 1, 2, 3, 4, 5],
      [1, 2, 3, 4, 5, 0, 1, 2],
      [2, 3, 4, 5, 0, 1, 2, 3],
      [3, 4, 5, 0, 1, 2, 3, 4],
      [4, 5, 0, 1, 2, 3, 4, 5],
      [4, 0, 1, 2, 3, 4, 5, 0],
      [4, 1, 2, 3, 4, 5, 0, 1],
      [2, 2, 3, 4, 5, 0, 1, 2],
      [1, 3, 4, 5, 0, 1, 2, 3],
      [2, 4, 5, 0, 1, 2, 3, 4]
    ];

    const runs = findRuns(board);

    expect(runs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ direction: "horizontal", length: 3 }),
        expect.objectContaining({ direction: "vertical", length: 3 })
      ])
    );
  });

  test("creates directional gems from four-runs and an ultimate gem from five-runs", () => {
    const horizontalPlan = planMatches([
      {
        direction: "horizontal",
        length: 4,
        cells: [
          { row: 0, col: 0 },
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 }
        ]
      }
    ]);
    const verticalPlan = planMatches([
      {
        direction: "vertical",
        length: 4,
        cells: [
          { row: 0, col: 1 },
          { row: 1, col: 1 },
          { row: 2, col: 1 },
          { row: 3, col: 1 }
        ]
      }
    ]);
    const ultimatePlan = planMatches([
      {
        direction: "vertical",
        length: 5,
        cells: [
          { row: 0, col: 4 },
          { row: 1, col: 4 },
          { row: 2, col: 4 },
          { row: 3, col: 4 },
          { row: 4, col: 4 }
        ]
      }
    ]);

    expect(horizontalPlan.creations).toEqual([{ row: 0, col: 2, special: SPECIAL_ROW }]);
    expect(verticalPlan.creations).toEqual([{ row: 2, col: 1, special: SPECIAL_COLUMN }]);
    expect(ultimatePlan.creations).toEqual([{ row: 2, col: 4, special: SPECIAL_ULTIMATE }]);
  });

  test("expands directional special removals and chains through another special", () => {
    const specials = createEmptySpecialBoard();
    specials[2][2] = SPECIAL_ROW;
    specials[2][5] = SPECIAL_COLUMN;

    const removal = expandRemoval(new Set([cellKey({ row: 2, col: 2 })]), new Set(), specials);

    expect(removal.size).toBe(BOARD_COLS + BOARD_ROWS - 1);
    expect(removal).toContain(cellKey({ row: 2, col: 0 }));
    expect(removal).toContain(cellKey({ row: 9, col: 5 }));
  });

  test("an existing special still fires when a new special is created on its cell", () => {
    const specials = createEmptySpecialBoard();
    specials[5][2] = SPECIAL_COLUMN;
    const cells = [0, 1, 2, 3].map((col) => ({ row: 5, col }));
    const plan = planMatches([{ direction: "horizontal", length: 4, cells }], [{ row: 5, col: 2 }]);

    const removal = expandRemoval(plan.matched, plan.creationKeys, specials);

    expect(removal.size).toBe(3 + BOARD_ROWS - 1);
    expect(removal).toContain(cellKey({ row: 0, col: 2 }));
    expect(removal).not.toContain(cellKey({ row: 5, col: 2 }));
  });

  test("ultimate swaps clear every gem matching the target color", () => {
    const board: Board = [
      [6, 1, 2, 3, 4, 5, 0, 1],
      [1, 2, 3, 4, 5, 0, 1, 2],
      [2, 3, 4, 5, 0, 1, 2, 3],
      [3, 4, 5, 0, 1, 2, 3, 4],
      [4, 5, 0, 1, 2, 3, 4, 5],
      [5, 0, 1, 2, 3, 4, 5, 0],
      [0, 1, 2, 3, 4, 5, 0, 1],
      [1, 2, 3, 4, 5, 0, 1, 2],
      [2, 3, 4, 5, 0, 1, 2, 3],
      [3, 4, 5, 0, 1, 2, 3, 4]
    ];
    const specials = createEmptySpecialBoard();
    specials[0][0] = SPECIAL_ULTIMATE;

    const removal = ultimateSwapRemoval(board, specials, { row: 0, col: 0 }, { row: 0, col: 1 });
    const yellowCount = board.flat().filter((value) => value === 1).length;

    expect(removal?.size).toBe(yellowCount + 1);
    expect(removal).toContain(cellKey({ row: 0, col: 0 }));
    expect(removal).toContain(cellKey({ row: 6, col: 1 }));
    expect(removal).not.toContain(cellKey({ row: 0, col: 2 }));
  });

  test("swapping two ultimate gems clears the entire board", () => {
    const board = makeBoard(() => 0.42);
    const specials = createEmptySpecialBoard();
    specials[0][0] = SPECIAL_ULTIMATE;
    specials[0][1] = SPECIAL_ULTIMATE;

    const removal = ultimateSwapRemoval(board, specials, { row: 0, col: 0 }, { row: 0, col: 1 });

    expect(removal?.size).toBe(BOARD_ROWS * BOARD_COLS);
  });

  describe("bombs", () => {
    const quiet = (): Board => Array.from({ length: BOARD_ROWS }, (_, row) =>
      Array.from({ length: BOARD_COLS }, (_, col) => ((row * 2 + col) % 5) as GemValue));
    const paint = (board: Board, cells: number[][]) => {
      cells.forEach(([row, col]) => { board[row][col] = 5; });
      return board;
    };

    test.each([
      ["L", [[3, 2], [4, 2], [5, 2], [5, 3], [5, 4]], [5, 2]],
      ["T", [[3, 2], [3, 3], [3, 4], [4, 3], [5, 3]], [3, 3]],
      ["plus", [[4, 2], [4, 3], [4, 4], [3, 3], [5, 3]], [4, 3]],
      ["L with a line of four", [[2, 2], [3, 2], [4, 2], [5, 2], [5, 3], [5, 4]], [5, 2]]
    ])("a %s shape makes exactly one bomb where the lines meet", (_name, cells, [row, col]) => {
      const plan = planMatches(findRuns(paint(quiet(), cells as number[][])), [{ row: 3, col: 2 }]);
      expect(plan.creations).toEqual([{ row, col, special: SPECIAL_BOMB }]);
      expect(plan.matched.size).toBe(cells.length);
    });

    test("a line of five still earns the star gem even when another line crosses it", () => {
      const board = paint(quiet(), [[4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [5, 3], [6, 3]]);
      expect(planMatches(findRuns(board)).creations).toEqual([{ row: 4, col: 3, special: SPECIAL_ULTIMATE }]);
    });

    test("clears the ring around it, stays inside the board and sets off neighbors", () => {
      const specials = createEmptySpecialBoard();
      specials[0][0] = SPECIAL_BOMB;
      expect(expandRemoval(new Set([0]), new Set(), specials).size).toBe(4);
      specials[4][4] = SPECIAL_BOMB;
      specials[5][5] = SPECIAL_ROW;
      expect(expandRemoval(new Set([cellKey({ row: 4, col: 4 })]), new Set(), specials).size).toBe(9 + BOARD_COLS - 3);
    });
  });

  describe("swapping two special gems", () => {
    const a = { row: 4, col: 3 };
    const b = { row: 4, col: 4 };
    const swap = (first: SpecialValue, second: SpecialValue) => {
      const board: Board = Array.from({ length: BOARD_ROWS }, (_, row) =>
        Array.from({ length: BOARD_COLS }, (_, col) => ((row * 2 + col) % 5) as GemValue));
      const specials = createEmptySpecialBoard();
      ([[a, first], [b, second]] as const).forEach(([cell, special]) => {
        specials[cell.row][cell.col] = special;
        if (special === SPECIAL_ULTIMATE) board[cell.row][cell.col] = 6;
      });
      return { board, result: specialSwap(board, specials, a, b) };
    };

    test.each([
      ["two lightnings", SPECIAL_ROW, SPECIAL_ROW, "cross", 17],
      ["lightning and bomb", SPECIAL_BOMB, SPECIAL_COLUMN, "bigCross", 3 * 8 + 3 * 10 - 9],
      ["two bombs", SPECIAL_BOMB, SPECIAL_BOMB, "bigBomb", 25],
      ["two star gems", SPECIAL_ULTIMATE, SPECIAL_ULTIMATE, "clear", 80]
    ] as const)("%s", (_name, first, second, kind, size) => {
      expect(swap(first, second).result).toMatchObject({ kind });
      expect(swap(first, second).result!.remove.size).toBe(size);
      expect(swap(second, first).result!.remove.size).toBe(size);
    });

    test.each([[SPECIAL_ROW, "lineStorm"], [SPECIAL_BOMB, "bombStorm"]] as const)(
      "a star gem arms every gem of its partner's color (%i)", (partner, kind) => {
        const { board, result } = swap(SPECIAL_ULTIMATE, partner);
        const plain = swap(SPECIAL_ULTIMATE, SPECIAL_NONE).result!;
        expect(result!.kind).toBe(kind);
        expect(plain.kind).toBe("color");
        expect(result!.remove.size).toBeGreaterThan(plain.remove.size * 2);
        const color = board[b.row][b.col];
        board.forEach((row, r) => row.forEach((gem, c) => {
          if (gem === color) expect(result!.specials[r][c]).not.toBe(SPECIAL_NONE);
        }));
      });

    test("one special next to an ordinary gem still needs a match", () => {
      expect(swap(SPECIAL_BOMB, SPECIAL_NONE).result).toBeNull();
      expect(swap(SPECIAL_NONE, SPECIAL_NONE).result).toBeNull();
    });

    test("the hint points at a pair before a lone special", () => {
      const board = makeBoard(() => 0.42);
      const specials = createEmptySpecialBoard();
      specials[0][0] = SPECIAL_BOMB;
      expect(findPlayableHint(board, specials)).toEqual([{ row: 0, col: 0 }]);
      specials[7][2] = SPECIAL_ROW;
      specials[8][2] = SPECIAL_BOMB;
      expect(findPlayableHint(board, specials)).toEqual([{ row: 7, col: 2 }, { row: 8, col: 2 }]);
    });
  });

  test("applies gravity and refills empty cells from the top", () => {
    const board: Board = [
      [-1, 1, 2, 3, 4, 5, 0, 1],
      [0, 2, 3, 4, 5, 0, 1, 2],
      [-1, 3, 4, 5, 0, 1, 2, 3],
      [2, 4, 5, 0, 1, 2, 3, 4],
      [3, 5, 0, 1, 2, 3, 4, 5],
      [4, 0, 1, 2, 3, 4, 5, 0],
      [5, 1, 2, 3, 4, 5, 0, 1],
      [1, 2, 3, 4, 5, 0, 1, 2],
      [2, 3, 4, 5, 0, 1, 2, 3],
      [3, 4, 5, 0, 1, 2, 3, 4]
    ];
    const specials = createEmptySpecialBoard();

    applyGravity(board, specials, () => 4);

    expect(board[0][0]).toBe(4);
    expect(board[1][0]).toBe(4);
    expect(board[2][0]).toBe(0);
    expect(board[9][0]).toBe(3);
  });

  test("plans gravity moves and spawns only in columns with empty cells", () => {
    const board = makeBoard(() => 0.42);
    const specials = createEmptySpecialBoard();
    board[8][0] = EMPTY_GEM;
    specials[7][0] = SPECIAL_ROW;

    const plan = applyGravityWithPlan(board, specials, () => 4);

    expect(plan.spawns).toEqual([{ cell: { row: 0, col: 0 }, value: 4 }]);
    expect(plan.moves.every((move) => move.from.col === 0 && move.to.col === 0)).toBe(true);
    expect(plan.moves).toContainEqual({ from: { row: 7, col: 0 }, to: { row: 8, col: 0 } });
    expect(specials[8][0]).toBe(SPECIAL_ROW);
    expect(specials[7][0]).toBe(SPECIAL_NONE);
  });

  test("generates boards with no immediate matches and at least one possible move", () => {
    const board = makeBoard(() => 0.42);

    expect(board).toHaveLength(BOARD_ROWS);
    expect(board.every((row) => row.length === BOARD_COLS)).toBe(true);
    expect(findRuns(board)).toHaveLength(0);
    expect(findHint(board)).not.toBeNull();
  });

  test("detects when a neighboring swap would create a match", () => {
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

    expect(swapWouldMatch(board, { row: 0, col: 1 }, { row: 1, col: 1 })).toBe(true);
  });

  test("advances gem skin tiers by level while keeping logical colors stable", () => {
    expect(skinTierForLevel(1).key).toBe("classic");
    expect(skinTierForLevel(4).key).toBe("rare");
    expect(skinTierForLevel(7).key).toBe("arcane");
    expect(skinTierForLevel(11).key).toBe("celestial");
  });
});

describe("ice", () => {
  const plain = () => Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6)) as Board;
  const freeze = (...cells: number[][]) => {
    const covers = createEmptyCoverBoard();
    cells.forEach(([row, col]) => { covers[row][col] = 1; });
    return covers;
  };
  const keys = (...cells: number[][]) => new Set(cells.map(([row, col]) => cellKey({ row, col })));

  test("breaks where it is hit or touches a cleared cell, but not diagonally", () => {
    const covers = freeze([5, 3], [4, 4], [6, 5], [0, 0]);
    const remove = keys([5, 3], [5, 4], [5, 5]);
    expect(new Set(breakCovers(covers, remove, new Set()).keys())).toEqual(keys([5, 3], [4, 4], [6, 5]));
    expect(remove).toEqual(keys([5, 4], [5, 5]));
    expect(covers).toEqual(freeze([0, 0]));
  });

  test("a frozen gem that stays does not break its neighbor", () => {
    const covers = freeze([5, 3], [5, 2]);
    breakCovers(covers, keys([5, 3], [5, 4], [5, 5]), new Set());
    expect(covers).toEqual(freeze([5, 2]));
  });

  test("a new special gem also breaks the ice around it", () => {
    const covers = freeze([4, 3]);
    expect(breakCovers(covers, new Set(), keys([5, 3])).size).toBe(1);
  });

  test("falls together with its gem", () => {
    const board = plain();
    const covers = freeze([5, 2]);
    const gem = board[5][2];
    board[7][2] = board[8][2] = -1;
    applyGravityWithPlan(board, createEmptySpecialBoard(), () => 0, covers);
    expect(covers).toEqual(freeze([7, 2]));
    expect(board[7][2]).toBe(gem);
  });

  test("hints never ask for a frozen gem to move", () => {
    const board = plain();
    [[0, 0], [0, 1], [1, 2]].forEach(([r, c]) => { board[r][c] = 5; });
    board[0][2] = 1;
    const open = findHint(board);
    expect(open).not.toBeNull();
    const covers = freeze(...open!.map(({ row, col }) => [row, col]));
    const next = findHint(board, covers);
    next?.forEach(({ row, col }) => expect(covers[row][col]).toBe(0));
    expect(next).not.toEqual(open);
  });

  test("shuffling leaves frozen gems in place", () => {
    const board = plain();
    const covers = freeze([9, 1], [9, 2], [4, 4]);
    const before = [board[9][1], board[9][2], board[4][4]];
    shuffleBoard(board, createEmptySpecialBoard(), Math.random, covers);
    expect([board[9][1], board[9][2], board[4][4]]).toEqual(before);
    expect(anyMatch(board)).toBe(false);
  });
});

describe("chains, crates and vines", () => {
  const plain = () => Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6)) as Board;
  const key = (row: number, col: number) => cellKey({ row, col });

  test("a chain opens only when its own gem is cleared", () => {
    const covers = createEmptyCoverBoard();
    covers[5][2] = covers[5][3] = COVER_CHAIN;
    const remove = new Set([key(5, 3), key(5, 4), key(5, 5)]);
    expect([...breakCovers(covers, remove, new Set())]).toEqual([[key(5, 3), { kind: "chain", gone: true }]]);
    expect(remove.has(key(5, 3))).toBe(false);
    expect(covers[5].slice(2, 4)).toEqual([COVER_CHAIN, 0]);
  });

  test("a crate cracks first and opens on the second hit, once per clear", () => {
    const covers = createEmptyCoverBoard();
    covers[5][3] = COVER_CRATE;
    const around = () => new Set([key(4, 3), key(6, 3), key(5, 2)]);
    expect([...breakCovers(covers, around(), new Set()).values()]).toEqual([{ kind: "crate", gone: false }]);
    expect(covers[5][3]).toBe(COVER_CRACKED_CRATE);
    expect([...breakCovers(covers, around(), new Set()).values()]).toEqual([{ kind: "crate", gone: true }]);
    expect(covers[5][3]).toBe(0);
  });

  test("a gem hidden in a crate lines up with nothing until the crate opens", () => {
    const board = plain();
    board[9][0] = board[9][1] = board[9][2] = 5;
    const covers = createEmptyCoverBoard();
    covers[9][1] = COVER_CRATE;
    expect(findRuns(board, covers)).toEqual([]);
    covers[9][1] = COVER_CHAIN;
    expect(findRuns(board, covers)).toHaveLength(1);
  });

  test("the star gem ignores colors hidden in crates", () => {
    const board = plain();
    const specials = createEmptySpecialBoard();
    const covers = createEmptyCoverBoard();
    board[0][0] = 6;
    specials[0][0] = SPECIAL_ULTIMATE;
    const color = board[0][1];
    const hidden = board.flatMap((row, r) => row.map((gem, c) => ({ gem, r, c }))).filter(({ gem, r }) => gem === color && r > 4)[0];
    covers[hidden.r][hidden.c] = COVER_CRATE;
    expect(specialSwap(board, specials, { row: 0, col: 0 }, { row: 0, col: 1 }, covers)!.remove.has(key(hidden.r, hidden.c))).toBe(false);
  });

  test("a vine spreads to one plain neighbor, spares special gems and stops before the board is full", () => {
    const covers = createEmptyCoverBoard();
    const specials = createEmptySpecialBoard();
    expect(growVine(covers, specials, () => 0)).toBeNull();
    covers[9][0] = COVER_VINE;
    specials[8][0] = SPECIAL_ROW;
    expect(growVine(covers, specials, () => 0.99)).toEqual({ row: 9, col: 1 });
    let grown = 0;
    while (growVine(covers, specials, Math.random)) grown += 1;
    expect(grown).toBe(34);
    expect(covers.flat().filter(Boolean)).toHaveLength(36);
  });
});
