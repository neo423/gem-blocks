import type { LevelGoal } from "./levels";

export type GemValue = -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type SpecialValue = 0 | 1 | 2 | 3 | 4;

export type Cell = {
  row: number;
  col: number;
};

export type Board = GemValue[][];
export type SpecialBoard = SpecialValue[][];
export type CoverKind = "ice" | "chain" | "crate" | "vine";
/** What lies on each gem; see covers.ts. */
export type CoverValue = 0 | 1 | 2 | 3 | 4 | 5;
export type CoverBoard = CoverValue[][];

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

/** 冒險, 限時衝分, 每日一題 and 悠閒玩. */
export type GameMode = "adventure" | "rush" | "daily" | "relax";
/** Who helps the player, each with a skill charged by clearing gems. */
export type HeroKey = "dog" | "dragon" | "wizard" | "penguin";
export type ExtraMode = Exclude<GameMode, "adventure">;

/** A level in progress, captured only while the board is settled. */
export type RoundSave = {
  level: number;
  movesLeft: number;
  goalsLeft: number[];
  score: number;
  shufflesLeft: number;
  board: Board;
  specials: SpecialBoard;
  /** Every cover, not only ice: the name dates from when ice was the only one, and saved games use it. */
  ice: CoverBoard;
  nextGems: GemValue[];
  /** Gems cleared toward the next hero skill. */
  charge?: number;
  /** Seconds left, in the timed game only. */
  timeLeft?: number;
  /** Which day's puzzle this is and where its random stream stands, in the daily puzzle only. */
  day?: number;
  dice?: number;
};

/** The last daily puzzle the player cleared, and how many days in a row they have done so. */
export type DailyRecord = { day: number; stars: number; score: number; streak: number };

export type ModeRecords = {
  rush: { best: number; round?: RoundSave };
  daily: DailyRecord & { round?: RoundSave };
  relax: { round?: RoundSave };
};

/** Everything the player keeps. `stars` and `scores` hold the best result of each level. */
export type Adventure = {
  unlocked: number;
  hero: HeroKey;
  stars: number[];
  scores: number[];
  round?: RoundSave;
};

export type UiAction =
  | "home" | "map" | "open" | "goal" | "play" | "continue"
  | "pause" | "resume" | "hint" | "shuffle" | "sound" | "skill" | "hero";

export type GoalProgress = { goal: LevelGoal; left: number };

/** What the page needs to draw while a level is being played. */
/** Scenery of an adventure region: its background, board colours and drifting specks. */
export type SceneKey = "garden" | "cave" | "desert" | "forest";

export type UiState = {
  game: GameMode;
  level: number;
  moves: number;
  movesLeft: number;
  /** Whole seconds, counted down in the timed game only. */
  timeLeft: number;
  /** Best score before this round, in the timed game only. */
  best: number;
  goals: GoalProgress[];
  score: number;
  starScores: number[];
  shufflesLeft: number;
  hero: HeroKey;
  /** How full the skill is, from 0 to 1. */
  charge: number;
  /** The player is choosing where the skill goes. */
  aiming: boolean;
  audioEnabled: boolean;
  state: string;
  combo?: number;
  gained?: number;
  specialNotice?: string;
  swapNotice?: string;
  timeBonus?: number;
};

export type OverlayState = {
  game: GameMode;
  mode: "menu" | "map" | "goal" | "pause" | "level" | "gameover";
  title: string;
  text: string;
  button: string;
  /** What the main button does in `game`, and the level it applies to. */
  action: UiAction;
  level: number;
  unlocked: number;
  hero: HeroKey;
  stars: number[];
  goals?: GoalProgress[];
  tip?: string;
  /** Best score of the timed game, shown before it starts. */
  best?: number;
  /** One short line per mode on the home screen. */
  notes?: Record<ExtraMode, string>;
  result?: { score: number; stars?: number; newBest: boolean; note: string };
};
