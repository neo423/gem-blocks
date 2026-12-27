import type { LevelGoal } from "./levels";

export type GemValue = -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type SpecialValue = 0 | 1 | 2 | 3 | 4;

export type Cell = {
  row: number;
  col: number;
};

export type Board = GemValue[][];
export type SpecialBoard = SpecialValue[][];
/** 1 where a gem is frozen: it falls and lines up as usual but cannot be swapped. */
export type IceBoard = (0 | 1)[][];

export type MatchDirection = "horizontal" | "vertical";

export type MatchRun = {
  direction: MatchDirection;
  cells: Cell[];
  length: number;
};

export type SpecialCreation = Cell & {
  special: SpecialValue;
};

export type MatchPlan = {
  matched: Set<number>;
  creations: SpecialCreation[];
  creationKeys: Set<number>;
};

export type SkinTierKey = "classic" | "rare" | "arcane" | "celestial";

export type SkinTier = {
  key: SkinTierKey;
  name: string;
  minLevel: number;
  sparkle: number;
  rimLight: number;
};

/** A level in progress, captured only while the board is settled. */
export type RoundSave = {
  level: number;
  movesLeft: number;
  goalsLeft: number[];
  score: number;
  shufflesLeft: number;
  board: Board;
  specials: SpecialBoard;
  ice: IceBoard;
  nextGems: GemValue[];
};

/** Everything the player keeps. `stars` and `scores` hold the best result of each level. */
export type Adventure = {
  unlocked: number;
  stars: number[];
  scores: number[];
  round?: RoundSave;
};

export type UiAction =
  | "home" | "map" | "goal" | "play" | "continue"
  | "pause" | "resume" | "hint" | "shuffle" | "sound";

export type GoalProgress = { goal: LevelGoal; left: number };

/** What the page needs to draw while a level is being played. */
export type UiState = {
  level: number;
  movesLeft: number;
  goals: GoalProgress[];
  score: number;
  starScores: number[];
  shufflesLeft: number;
  audioEnabled: boolean;
  state: string;
  combo?: number;
  gained?: number;
  specialNotice?: string;
  swapNotice?: string;
};

export type OverlayState = {
  mode: "menu" | "map" | "goal" | "pause" | "level" | "gameover";
  title: string;
  text: string;
  button: string;
  /** What the main button does, and the level it applies to. */
  action: UiAction;
  level: number;
  unlocked: number;
  stars: number[];
  goals?: GoalProgress[];
  result?: { score: number; stars: number; newBest: boolean; note: string };
};
