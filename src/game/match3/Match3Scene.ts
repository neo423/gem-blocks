import Phaser from "phaser";
import {
  BOARD_COLS,
  BOARD_ROWS,
  EMPTY_GEM,
  GEM_COLORS,
  RUSH_BONUS_SECONDS,
  RUSH_SECONDS,
  scoreForRemoval,
  SHUFFLES_PER_LEVEL,
  SPECIAL_BOMB,
  SPECIAL_COLUMN,
  SPECIAL_NONE,
  SPECIAL_ROW,
  SPECIAL_ULTIMATE,
  ULTIMATE_GEM
} from "./balance";
import { GemAudio } from "./audio";
import { removalFxPlan, type RemovalFxPlan } from "./fx";
import { pointerToBoardCell, type BoardInputMetrics } from "./input";
import {
  anyMatch,
  applyGravityWithPlan,
  areAdjacent,
  cellFromKey,
  cellKey,
  breakCovers,
  createEmptyCoverBoard,
  createEmptySpecialBoard,
  expandRemoval,
  findPlayableHint,
  findRuns,
  growVine,
  isTapSpecial,
  makeBoard,
  planMatches,
  shuffleBoard,
  skinTierForLevel,
  specialSwap,
  swapCells,
  type GravityPlan,
  type SpecialSwap,
  type SpecialSwapKind
} from "./logic";
import {
  COVER_CHAIN, COVER_CRACKED_CRATE, COVER_CRATE, COVER_ICE, COVER_NONE, COVER_VINE, COVERS, coverKind
} from "./covers";
import { createGemTextures, gemTextureKey } from "./gemArt";
import { formatNumber } from "./format";
import {
  countDownGoals, coversForLevel, coverTip, FREE_PLAY, goalAmount, goalsMet, LEVELS, MOVE_BONUS, sceneFor, starsForScore, type Level
} from "./levels";
import { dailyLevel, dailySeed, dayLabel, dayNumber } from "./daily";
import { currentStreak, loadModes, recordDaily, saveModes } from "./modesSave";
import { SeededRandom } from "./seededRandom";
import { findBestHint } from "./hint";
import { HERO_KEYS, HEROES, isHeroUnlocked, MODE_HEROES, SKILL_CHARGE, skillCells, transformCells } from "./heroes";
import { GemRefillQueue } from "./refillQueue";
import { downscaleTile, renderScaleFor } from "./resolution";
import { loadAdventure, saveAdventure } from "./adventureSave";
import type {
  Adventure, Board, Cell, CoverBoard, CoverKind, CoverValue, ExtraMode, GameMode, GemValue, HeroKey, OverlayState, RoundSave, SceneKey, SkinTier, SpecialBoard, UiAction, UiState
} from "./types";

type PlayState = "menu" | "playing" | "busy" | "paused" | "over";
type RenderBoardOptions = { dropIn?: boolean };

const WIDTH = 560;
const HEIGHT = 700;
const GEM_SIZE = 56;
const GAP = 6;
const BOARD_PAD = 16;
const INPUT_FORGIVENESS = 12;
const BOARD_PIXEL_WIDTH = BOARD_COLS * GEM_SIZE + (BOARD_COLS - 1) * GAP;
const BOARD_PIXEL_HEIGHT = BOARD_ROWS * GEM_SIZE + (BOARD_ROWS - 1) * GAP;
const BOARD_X = (WIDTH - BOARD_PIXEL_WIDTH) / 2;
const BOARD_Y = 41;
const GEM_ATLAS_KEY = "gem-atlas";
const RENDER_SCALE = typeof window === "undefined" ? 1 : renderScaleFor(window.innerWidth, window.devicePixelRatio, WIDTH);
// Largest on-board size of an atlas tile, in game units.
const GEM_TILE_SIZE = 80;
// Vector shapes are re-triangulated every frame, so anything drawn repeatedly is baked into a texture once.
/** Frame band and its studs, the well behind the gems, and its two cell colours. */
const BOARD_COLORS: Record<SceneKey, { band: number; stud: number; well: number; cells: [number, number] }> = {
  garden: { band: 0xffc629, stud: 0xff5a7a, well: 0x101e47, cells: [0x1b2e60, 0x22386f] },
  cave: { band: 0xb4bbee, stud: 0x59d8ff, well: 0x130b33, cells: [0x211650, 0x2a1d60] },
  desert: { band: 0xff9f43, stud: 0x2fd3d0, well: 0x33130f, cells: [0x4a2119, 0x57291e] },
  forest: { band: 0x8ade5c, stud: 0xffa3dc, well: 0x062523, cells: [0x0d3b38, 0x124642] }
};
const boardTexture = (scene: SceneKey) => `board-${scene}`;
const DISC_TEXTURE = "fx-disc";
const RING_TEXTURE = "fx-ring";
const CORONA_SIZE = 120;
const BOMB_TEXTURE = "bomb-ring";
const BOMB_SIZE = 64;
const COVER_TEXTURES: Record<Exclude<CoverValue, 0>, string> = {
  [COVER_ICE]: "cover-ice", [COVER_CHAIN]: "cover-chain", [COVER_CRATE]: "cover-crate",
  [COVER_CRACKED_CRATE]: "cover-crate-cracked", [COVER_VINE]: "cover-vine"
};
/** Two-tone splinters, and a ring in the first tone, when a cover breaks. */
const COVER_DEBRIS: Record<CoverKind, [number, number]> = {
  ice: [0xc9f0ff, 0xffffff], chain: [0xffd75e, 0xaebbd6], crate: [0xe0a05a, 0x8d5527], vine: [0x8ee04f, 0x3c9a3a]
};
const HERO_SIZE = 104;
// A board-wide chain can fire dozens of specials at once; a few beams already read as a storm.
const MAX_BLAST_EFFECTS = 12;
const SWAP_NOTICES: Record<SpecialSwapKind, string> = {
  color: "同色全清！",
  cross: "十字閃電！",
  bigCross: "超級十字！",
  bigBomb: "大爆炸！",
  lineStorm: "閃電風暴！",
  bombStorm: "炸彈風暴！",
  clear: "全場清空！"
};
// Longest opaque side of each 418px atlas tile; normalize artwork, not its padding.
const GEM_ATLAS_EXTENTS = [294, 292, 274, 306, 303, 354, 304];
const GEM_CHARGE_COLORS = [0xff4265, 0xffd64e, 0x39ed9b, 0x4db8ff, 0xd56cff, 0xe9fbff];
// Compensate for the asymmetric transparent padding inside each 418px atlas cell.
const GEM_ATLAS_ORIGINS: Readonly<Record<number, { x: number; y: number }>> = {
  0: { x: 237 / 418, y: 248.5 / 418 },
  1: { x: 209.5 / 418, y: 251.5 / 418 },
  2: { x: 185 / 418, y: 250.5 / 418 },
  3: { x: 235.5 / 418, y: 214.5 / 418 },
  4: { x: 207 / 418, y: 205 / 418 },
  5: { x: 179.5 / 418, y: 213.5 / 418 },
  6: { x: 232 / 418, y: 164.5 / 418 }
};

function coronaTextureKey(horizontal: boolean, phase: number) {
  return `fx-corona-${horizontal ? "row" : "column"}-${phase}`;
}

export class Match3Scene extends Phaser.Scene {
  private board: Board = makeBoard();
  private specials: SpecialBoard = createEmptySpecialBoard();
  private covers: CoverBoard = createEmptyCoverBoard();
  private gems = new Map<number, Phaser.GameObjects.Container>();
  private state: PlayState = "menu";
  private pauseWhenSettled = false;
  private selected?: Cell;
  private selectionRing?: Phaser.GameObjects.Arc;
  private dragStart?: { cell: Cell; x: number; y: number; consumed: boolean };
  private pendingSwap: Cell[] = [];
  private charge = 0;
  /** A move was made and no vine was cleared since, so vines grow once the board settles. */
  private vinesDue = false;
  /** The charged hero waits for the player to choose a spot; `aimCell` is where the finger is now. */
  private aiming = false;
  private aimCell?: Cell;
  private aimMarks: Phaser.GameObjects.Rectangle[] = [];
  private gameMode: GameMode = "adventure";
  private level = 1;
  /** The date of the daily puzzle being played, which may be yesterday just after midnight. */
  private day = dayNumber();
  private timeLeft = 0;
  private score = 0;
  private movesLeft = LEVELS[0].moves;
  private goalsLeft = LEVELS[0].goals.map((goal) => goal.count);
  private shufflesLeft = SHUFFLES_PER_LEVEL;
  private tier: SkinTier = skinTierForLevel(1);
  private boardImage!: Phaser.GameObjects.Image;
  private boardInputZone?: Phaser.GameObjects.Zone;
  private sparkleTimer?: Phaser.Time.TimerEvent;
  private adventure: Adventure = loadAdventure();
  private records = loadModes();
  /** Set in the daily puzzle only, where everyone must get the same gems. */
  private dice?: SeededRandom;
  private audio = new GemAudio();
  private refillQueue = new GemRefillQueue();
  private actionHandler = (event: Event) => {
    const { action, level, game, hero } = (event as CustomEvent<{
      action: UiAction; level?: number; game?: GameMode; hero?: HeroKey
    }>).detail;
    if (action === "hero") this.chooseHero(hero);
    else this.handleUiAction(action, level, game);
  };
  private visibilityHandler = () => {
    if (document.hidden) {
      this.pauseForBackground();
    }
  };

  constructor() {
    super("Match3Scene");
  }

  preload() {
    this.load.image("gem-atlas", "/assets/gems/gem-atlas.webp");
    HERO_KEYS.forEach((hero) => this.load.image(`face-${hero}`, `/assets/faces/${hero}.webp`));
    const size = { width: Math.round(GEM_SIZE * RENDER_SCALE), height: Math.round(GEM_SIZE * RENDER_SCALE) };
    this.load.svg(COVER_TEXTURES[COVER_CHAIN], "/assets/covers/chain.svg", size);
    this.load.svg(COVER_TEXTURES[COVER_CRATE], "/assets/covers/crate.svg", size);
    this.load.svg(COVER_TEXTURES[COVER_CRACKED_CRATE], "/assets/covers/crate-cracked.svg", size);
    this.load.svg(COVER_TEXTURES[COVER_VINE], "/assets/covers/vine.svg", size);
  }

  create() {
    this.createGemAtlasFrames();
    this.cameras.main.setBackgroundColor("rgba(0,0,0,0)");
    // The canvas is larger than the game world; zoom so all coordinates stay in game units.
    this.cameras.main.setOrigin(0, 0).setZoom(RENDER_SCALE);
    this.bakeTextures();
    this.boardImage = this.add.image(0, 0, "__DEFAULT").setOrigin(0);
    this.createBoardInputZone();
    this.setUpLevel(this.adventure.unlocked);
    window.addEventListener("gem-action", this.actionHandler);
    document.addEventListener("visibilitychange", this.visibilityHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("gem-action", this.actionHandler);
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.input.off("pointermove", this.onPointerMove, this);
      this.input.off("pointerup", this.onBoardPointerUp, this);
      this.sparkleTimer?.remove(false);
      this.audio.destroy();
    });
    this.showMenu();
    this.updateUi();
  }

  /** The timed game runs on the real clock, through cascades too, but never while paused. */
  update(_time: number, delta: number) {
    if (this.gameMode !== "rush" || (this.state !== "playing" && this.state !== "busy") || this.pauseWhenSettled) {
      return;
    }
    const before = Math.ceil(this.timeLeft);
    this.timeLeft = Math.max(0, this.timeLeft - Math.min(delta, 250) / 1000);
    if (this.isTimeUp() && this.state === "playing") {
      this.finishRush();
      return;
    }
    const seconds = Math.ceil(this.timeLeft);
    if (seconds !== before) {
      if (seconds > 0 && seconds <= 5) this.audio.playTick();
      this.updateUi();
    }
  }

  private isTimeUp() {
    return this.gameMode === "rush" && this.timeLeft <= 0;
  }

  private handleUiAction(action: UiAction, level = this.level, game = this.gameMode) {
    switch (action) {
      case "sound": return void this.toggleAudio();
      case "home": return this.leaveRound(() => this.showMenu());
      case "map": return this.leaveRound(() => this.showMap());
      case "open": return this.openMode(game);
      case "goal": return this.leaveRound(() => this.showGoal(level, game));
      case "play": return this.playLevel(level, undefined, game);
      case "continue": return this.playLevel(this.savedRound(game)?.level ?? level, this.savedRound(game), game);
      case "pause": return this.pauseGame();
      case "resume": return this.resumeGame();
      case "hint": return this.showHint();
      case "shuffle": return this.shufflePlayerBoard();
      case "skill": return this.useSkill();
    }
  }

  private async toggleAudio() {
    await this.audio.toggle();
    if (this.audio.enabled && this.state === "playing") {
      this.audio.startMusic();
    }
    this.updateUi();
  }

  private get rules(): Level {
    switch (this.gameMode) {
      case "adventure": return LEVELS[this.level - 1];
      case "daily": return dailyLevel(this.day);
      default: return FREE_PLAY;
    }
  }

  /** Adventure levels and daily puzzles have goals and limited moves; the other modes have neither. */
  private get hasGoals() {
    return this.rules.goals.length > 0;
  }

  private get hero(): HeroKey {
    return this.gameMode === "adventure" ? this.adventure.hero : MODE_HEROES[this.gameMode];
  }

  private chooseHero(hero?: HeroKey) {
    if (this.state !== "menu" || !isHeroUnlocked(hero, this.adventure.unlocked)) {
      return;
    }
    this.adventure.hero = hero;
    saveAdventure(this.adventure);
    this.audio.playSelect();
  }

  private spendMove() {
    if (this.hasGoals) this.movesLeft -= 1;
    this.vinesDue = true;
  }

  /** The unfinished round of a mode, unless it is a daily puzzle from another day. */
  private savedRound(game: GameMode): RoundSave | undefined {
    const round = game === "adventure" ? this.adventure.round : this.records[game].round;
    return game === "daily" && round?.day !== dayNumber() ? undefined : round;
  }

  /** Remembers or, without an argument, forgets the round of the current mode. */
  private storeRound(round?: RoundSave) {
    if (this.gameMode === "adventure") {
      this.adventure.round = round;
      saveAdventure(this.adventure);
      return;
    }
    this.records[this.gameMode].round = round;
    saveModes(this.records);
  }

  /** From the home screen: pick up where the player stopped, or introduce the mode first. */
  private openMode(game: GameMode) {
    if (this.state !== "menu") {
      return;
    }
    const round = this.savedRound(game);
    if (round || game === "relax") {
      this.playLevel(this.level, round, game);
      return;
    }
    this.showGoal(this.level, game);
  }

  private setUpLevel(level: number, saved?: RoundSave) {
    this.level = level;
    this.score = saved?.score ?? 0;
    this.movesLeft = saved?.movesLeft ?? this.rules.moves;
    this.goalsLeft = saved?.goalsLeft ?? this.rules.goals.map((goal) => goal.count);
    this.shufflesLeft = saved?.shufflesLeft ?? SHUFFLES_PER_LEVEL;
    this.timeLeft = this.gameMode === "rush" ? saved?.timeLeft ?? RUSH_SECONDS : 0;
    this.day = saved?.day ?? this.day;
    this.dice = this.gameMode === "daily" ? new SeededRandom(saved?.dice ?? dailySeed(this.day)) : undefined;
    this.tier = skinTierForLevel(this.gameMode === "adventure" ? level : this.adventure.unlocked);
    createGemTextures(this, this.tier);
    this.covers = saved?.ice ?? coversForLevel(this.rules);
    this.board = saved?.board ?? makeBoard(this.random, this.covers);
    this.specials = saved?.specials ?? createEmptySpecialBoard();
    this.refillQueue = new GemRefillQueue(this.random, 6, saved?.nextGems);
    this.charge = saved?.charge ?? 0;
    this.dressBoard(sceneFor(this.gameMode, level));
    this.pendingSwap = [];
    this.pauseWhenSettled = false;
    this.vinesDue = false;
    this.stopAiming();
    this.renderBoard();
  }

  private get random() {
    return this.dice?.next ?? Math.random;
  }

  private playLevel(level: number, saved?: RoundSave, game: GameMode = this.gameMode) {
    if (level < 1 || level > this.adventure.unlocked || this.state === "busy") {
      return;
    }
    this.gameMode = game;
    void this.audio.unlock();
    this.setUpLevel(level, saved);
    this.state = "playing";
    this.updateUi();
    this.startSparkles();
    this.audio.startMusic();
    this.audio.playLevelStart();
    this.hideOverlay();
    this.saveProgress();
  }

  /** Call only while the board is settled, so a restored round is always playable. */
  private saveProgress() {
    this.storeRound({
      level: this.level,
      movesLeft: this.movesLeft,
      goalsLeft: this.goalsLeft,
      score: this.score,
      shufflesLeft: this.shufflesLeft,
      board: this.board,
      specials: this.specials,
      ice: this.covers,
      nextGems: this.refillQueue.preview(),
      charge: this.charge,
      ...(this.gameMode === "rush" && { timeLeft: this.timeLeft }),
      ...(this.dice && { day: this.day, dice: this.dice.state })
    });
  }

  private createGemAtlasFrames() {
    const texture = this.textures.get(GEM_ATLAS_KEY);
    if (!texture || texture.has("gem-0")) {
      return;
    }
    const source = texture.getSourceImage() as HTMLImageElement;
    const sourceTile = Math.floor(source.width / 3);
    const tile = Math.min(sourceTile, Math.ceil(GEM_TILE_SIZE * RENDER_SCALE));
    // Resample once at display size: smoother facets than GPU minification, and far less texture memory.
    const canvas = document.createElement("canvas");
    canvas.width = tile * 3;
    canvas.height = tile * 3;
    const context = canvas.getContext("2d")!;
    for (let value = 0; value <= ULTIMATE_GEM; value += 1) {
      const col = value % 3;
      const row = Math.floor(value / 3);
      context.drawImage(downscaleTile(source, col * sourceTile, row * sourceTile, sourceTile, tile), col * tile, row * tile);
    }
    this.textures.remove(GEM_ATLAS_KEY);
    const atlas = this.textures.addCanvas(GEM_ATLAS_KEY, canvas)!;
    for (let value = 0; value <= ULTIMATE_GEM; value += 1) {
      atlas.add(`gem-${value}`, 0, (value % 3) * tile, Math.floor(value / 3) * tile, tile, tile);
    }
  }

  private bakeTextures() {
    this.bakeTexture(DISC_TEXTURE, 64, 64, (graphics) => graphics.fillStyle(0xffffff, 1).fillCircle(32, 32, 31));
    this.bakeTexture(RING_TEXTURE, 128, 128, (graphics) => graphics.lineStyle(8, 0xffffff, 1).strokeCircle(64, 64, 58));
    this.bakeTexture(COVER_TEXTURES[COVER_ICE], GEM_SIZE, GEM_SIZE, (graphics) => this.drawIce(graphics));
    HERO_KEYS.forEach((hero) => this.bakeHero(hero));
    this.bakeTexture(BOMB_TEXTURE, BOMB_SIZE, BOMB_SIZE, (graphics) => this.drawBombRing(graphics));
    [true, false].forEach((horizontal) => [0, 1].forEach((phase) => {
      this.bakeTexture(coronaTextureKey(horizontal, phase), CORONA_SIZE, CORONA_SIZE, (graphics) => {
        graphics.translateCanvas(CORONA_SIZE / 2, CORONA_SIZE / 2);
        this.drawElectricCorona(graphics, horizontal, phase);
      });
    }));
  }

  private bakeTexture(key: string, width: number, height: number, draw: (graphics: Phaser.GameObjects.Graphics) => void) {
    if (this.textures.exists(key)) {
      return;
    }
    const graphics = this.make.graphics({}, false);
    graphics.scaleCanvas(RENDER_SCALE, RENDER_SCALE);
    draw(graphics);
    graphics.generateTexture(key, Math.round(width * RENDER_SCALE), Math.round(height * RENDER_SCALE));
    graphics.destroy();
  }

  /** The hero's portrait as a round, ink-outlined badge. */
  private bakeHero(hero: HeroKey) {
    const key = `hero-${hero}`;
    if (this.textures.exists(key) || !this.textures.exists(`face-${hero}`)) {
      return;
    }
    const size = Math.round(HERO_SIZE * RENDER_SCALE);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d")!;
    const circle = (radius: number) => {
      context.beginPath();
      context.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
    };
    [["#341a5c", 0.5], ["#ffc629", 0.46], ["#341a5c", 0.41]].forEach(([color, radius]) => {
      context.fillStyle = color as string;
      circle(size * (radius as number));
      context.fill();
    });
    circle(size * 0.39);
    context.clip();
    context.drawImage(this.textures.get(`face-${hero}`).getSourceImage() as HTMLImageElement, size * 0.1, size * 0.1, size * 0.8, size * 0.8);
    this.textures.addCanvas(key, canvas);
  }

  private addDisc(x: number, y: number, radius: number, color: number, alpha: number) {
    return this.add.image(x, y, DISC_TEXTURE).setDisplaySize(radius * 2, radius * 2).setTint(color).setAlpha(alpha);
  }

  /** An expanding, fading ring shared by clears, cascades and special-gem births. */
  private expandRing(x: number, y: number, from: number, to: number, color: number, alpha: number, depth: number, duration: number, ease: string) {
    const ring = this.add.image(x, y, RING_TEXTURE).setDisplaySize(from * 2, from * 2).setTint(color).setAlpha(alpha).setDepth(depth);
    this.tweens.add({
      targets: ring, displayWidth: to * 2, displayHeight: to * 2, alpha: 0, duration, ease, onComplete: () => ring.destroy()
    });
  }

  /** Puts the board in its region's colours, keeping only the frame in use in memory. */
  private dressBoard(scene: SceneKey) {
    const key = boardTexture(scene);
    const worn = this.boardImage.texture.key;
    if (worn === key) return;
    this.bakeTexture(key, WIDTH, HEIGHT, (graphics) => this.drawBoardFrame(graphics, scene));
    this.boardImage.setTexture(key).setDisplaySize(WIDTH, HEIGHT);
    if (worn.startsWith("board-")) this.textures.remove(worn);
  }

  private drawBoardFrame(graphics: Phaser.GameObjects.Graphics, scene: SceneKey) {
    const { band, stud, well, cells } = BOARD_COLORS[scene];
    const x = BOARD_X - BOARD_PAD;
    const y = BOARD_Y - BOARD_PAD;
    const width = BOARD_PIXEL_WIDTH + BOARD_PAD * 2;
    const height = BOARD_PIXEL_HEIGHT + BOARD_PAD * 2;
    // Storybook frame: thick ink outline, coloured band, ink inner line, dark well.
    [[10, 0x341a5c, 34], [5, band, 29], [-3, 0x341a5c, 22], [-7, well, 18]].forEach(([grow, color, radius]) => {
      graphics.fillStyle(color, 1);
      graphics.fillRoundedRect(x - grow, y - grow, width + grow * 2, height + grow * 2, radius);
    });

    // Little jewels hold the frame at the corners and the middle of each side.
    [0, 0.5, 1].forEach((u) => [0, 0.5, 1].forEach((v) => {
      if (u === 0.5 && v === 0.5) return;
      const corner = u !== 0.5 && v !== 0.5;
      const cx = x - 1 + (width + 2) * u + (corner ? (0.5 - u) * 12 : 0);
      const cy = y - 1 + (height + 2) * v + (corner ? (0.5 - v) * 12 : 0);
      const diamond = (size: number, color: number, alpha = 1) => graphics.fillStyle(color, alpha)
        .fillPoints([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => new Phaser.Geom.Point(cx + dx * size, cy + dy * size)), true);
      diamond(13, 0x341a5c);
      diamond(8.5, stud);
      graphics.fillStyle(0xffffff, 0.75).fillTriangle(cx - 6, cy, cx, cy - 6, cx, cy);
    }));

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        const p = this.cellToWorld({ row, col });
        graphics.fillStyle(cells[(row + col) % 2], 1);
        graphics.fillRoundedRect(p.x - GEM_SIZE / 2, p.y - GEM_SIZE / 2, GEM_SIZE, GEM_SIZE, 12);
      }
    }
  }

  private drawBombRing(graphics: Phaser.GameObjects.Graphics) {
    const center = BOMB_SIZE / 2;
    graphics.lineStyle(11, 0x341a5c, 1).strokeCircle(center, center, 25);
    graphics.lineStyle(6, 0xffc629, 1).strokeCircle(center, center, 25);
    graphics.lineStyle(2, 0xfff6cf, 1).beginPath();
    graphics.arc(center, center, 26, Math.PI * 1.08, Math.PI * 1.62);
    graphics.strokePath();
    for (let stud = 0; stud < 8; stud += 1) {
      const angle = (Math.PI / 4) * stud + Math.PI / 8;
      graphics.fillStyle(0x341a5c, 1).fillCircle(center + Math.cos(angle) * 25, center + Math.sin(angle) * 25, 1.9);
    }
  }

  private drawIce(graphics: Phaser.GameObjects.Graphics) {
    const size = GEM_SIZE;
    graphics.fillStyle(0x9fe3ff, 0.46).fillRoundedRect(1, 1, size - 2, size - 2, 12);
    graphics.fillStyle(0xffffff, 0.4);
    graphics.fillPoints([{ x: 7, y: 24 }, { x: 24, y: 7 }, { x: 34, y: 7 }, { x: 7, y: 34 }] as Phaser.Geom.Point[], true);
    graphics.fillPoints([{ x: 34, y: 49 }, { x: 49, y: 34 }, { x: 49, y: 39 }, { x: 39, y: 49 }] as Phaser.Geom.Point[], true);
    graphics.lineStyle(3.5, 0xffffff, 0.95).strokeRoundedRect(2.5, 2.5, size - 5, size - 5, 11);
    graphics.lineStyle(1.5, 0x3f8fd0, 0.9).strokeRoundedRect(0.75, 0.75, size - 1.5, size - 1.5, 13);
  }

  private createBoardInputZone() {
    const width = BOARD_PIXEL_WIDTH + BOARD_PAD * 2;
    const height = BOARD_PIXEL_HEIGHT + BOARD_PAD * 2;
    this.boardInputZone = this.add
      .zone(BOARD_X + BOARD_PIXEL_WIDTH / 2, BOARD_Y + BOARD_PIXEL_HEIGHT / 2, width, height)
      .setOrigin(0.5)
      .setDepth(70)
      .setInteractive();
    this.boardInputZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.onBoardPointerDown(pointer));
    this.input.on("pointermove", this.onPointerMove, this);
    this.input.on("pointerup", this.onBoardPointerUp, this);
  }

  private renderBoard(options: RenderBoardOptions = {}) {
    this.selected = undefined;
    this.clearSelection();
    this.gems.forEach((gem) => this.destroyGemContainer(gem));
    this.gems.clear();

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        const value = this.board[row][col];
        if (value !== EMPTY_GEM) {
          this.createGem({ row, col }, value, options);
        }
      }
    }
  }

  private destroyGemContainer(container: Phaser.GameObjects.Container) {
    this.tweens.killTweensOf([container, ...container.list]);
    container.destroy();
  }

  private createGem(cell: Cell, value: GemValue, options: RenderBoardOptions = {}) {
    const p = this.cellToWorld(cell);
    const container = this.add.container(p.x, p.y);
    container.setSize(GEM_SIZE, GEM_SIZE);
    container.setDepth(20 + cell.row);
    container.setData("row", cell.row);
    container.setData("col", cell.col);

    const halo = this.addDisc(0, 2, GEM_SIZE * 0.45, this.tier.rimLight, 0.07);
    const frame = `gem-${value}`;
    const useAtlas = this.textures.get(GEM_ATLAS_KEY).has(frame);
    const gem = useAtlas
      ? this.add.image(0, 0, "gem-atlas", frame)
      : this.add.image(0, 0, gemTextureKey(this.tier.key, value));
    if (useAtlas) {
      const atlasOrigin = GEM_ATLAS_ORIGINS[value] ?? { x: 0.5, y: 0.5 };
      gem.setOrigin(atlasOrigin.x, atlasOrigin.y);
    }
    const displaySize = useAtlas ? GEM_SIZE * 0.92 * 418 / GEM_ATLAS_EXTENTS[value] : GEM_SIZE + 4;
    gem.setDisplaySize(displaySize, displaySize);
    container.add([halo, gem]);
    this.addSpecialBadge(container, gem, this.specials[cell.row][cell.col], value);
    const cover = this.covers[cell.row][cell.col];
    if (cover !== COVER_NONE) this.coverGem(container, cover);

    if (options.dropIn) {
      container.y = p.y - (GEM_SIZE + GAP) * (1.1 + cell.row * 0.16);
      container.alpha = 0;
      container.setScale(0.82);
      this.tweens.add({
        targets: container,
        y: p.y,
        alpha: 1,
        scale: 1,
        duration: 270 + cell.row * 16,
        delay: cell.col * 10,
        ease: "Back.Out"
      });
    }

    this.gems.set(cellKey(cell), container);
    return container;
  }

  /** Lays the cover on the gem, in place of the one it had. */
  private coverGem(container: Phaser.GameObjects.Container, cover: CoverValue) {
    (container.getData("cover") as Phaser.GameObjects.Image | undefined)?.destroy();
    const image = cover === COVER_NONE ? undefined
      : this.add.image(0, 0, COVER_TEXTURES[cover]).setDisplaySize(GEM_SIZE, GEM_SIZE);
    if (image) container.add(image);
    container.setData("cover", image);
  }

  private addSpecialBadge(
    container: Phaser.GameObjects.Container,
    gem: Phaser.GameObjects.Image,
    special: number,
    value: GemValue
  ) {
    if (special === SPECIAL_NONE) {
      return;
    }
    if (special === SPECIAL_ROW || special === SPECIAL_COLUMN) {
      this.drawElectricAura(container, gem, value, special === SPECIAL_ROW);
      return;
    }
    if (special === SPECIAL_BOMB) {
      this.drawBombBadge(container);
      return;
    }

    const royalGlow = this.add.circle(0, 0, 39, 0xffd45b, 0.08);
    royalGlow.setStrokeStyle(2, 0xfff1a0, 0.76);
    container.add(royalGlow);
    this.tweens.add({
      targets: royalGlow,
      alpha: 0.3,
      scale: 1.08,
      yoyo: true,
      repeat: -1,
      duration: 620,
      ease: "Sine.easeInOut"
    });
  }

  private drawBombBadge(container: Phaser.GameObjects.Container) {
    const glow = this.addDisc(0, 0, 31, 0xff7a1a, 0.4);
    const ring = this.add.image(0, 0, BOMB_TEXTURE).setDisplaySize(BOMB_SIZE, BOMB_SIZE);
    const scale = ring.scaleX;
    const spark = this.add.star(18, -18, 4, 2.5, 8, 0xffffff, 1);
    container.addAt(glow, 1);
    container.add([ring, spark]);
    this.tweens.add({ targets: ring, scaleX: scale * 0.93, scaleY: scale * 0.93, yoyo: true, repeat: -1, duration: 420, ease: "Sine.easeInOut" });
    this.tweens.add({ targets: glow, alpha: 0.75, yoyo: true, repeat: -1, duration: 420, ease: "Sine.easeInOut" });
    this.tweens.add({ targets: spark, alpha: 0.3, scale: 0.5, angle: 90, yoyo: true, repeat: -1, duration: 260 });
  }

  /** A light beam along one row or column, `lines` cells thick. */
  private fireBeam(cell: Cell, horizontal: boolean, lines = 1) {
    const p = this.cellToWorld(cell);
    const x = horizontal ? BOARD_X + BOARD_PIXEL_WIDTH / 2 : p.x;
    const y = horizontal ? p.y : BOARD_Y + BOARD_PIXEL_HEIGHT / 2;
    const length = horizontal ? BOARD_PIXEL_WIDTH : BOARD_PIXEL_HEIGHT;
    const thickness = lines * (GEM_SIZE + GAP);
    [[0xffc629, 0.55, thickness * 0.8], [0xffffff, 0.95, thickness * 0.32]].forEach(([color, alpha, size]) => {
      const beam = this.add.rectangle(x, y, length, size, color, alpha).setDepth(89).setAngle(horizontal ? 0 : 90).setScale(0.1, 1);
      this.tweens.add({ targets: beam, scaleX: 1, duration: 110, ease: "Cubic.easeOut" });
      this.tweens.add({ targets: beam, scaleY: 0, alpha: 0, delay: 110, duration: 240, ease: "Cubic.easeIn", onComplete: () => beam.destroy() });
    });
  }

  private fireBlast(cell: Cell, reach: number) {
    const p = this.cellToWorld(cell);
    const radius = (reach + 0.5) * (GEM_SIZE + GAP);
    const flash = this.addDisc(p.x, p.y, radius * 0.3, 0xffc629, 0.8).setDepth(89);
    this.tweens.add({
      targets: flash, displayWidth: radius * 2, displayHeight: radius * 2, alpha: 0,
      duration: 320, ease: "Cubic.easeOut", onComplete: () => flash.destroy()
    });
    this.expandRing(p.x, p.y, radius * 0.4, radius * 1.25, 0xffffff, 0.95, 90, 380, "Expo.easeOut");
  }

  /** Shows what each triggered special is clearing. Call before the specials are replaced or removed. */
  private fireSpecials(keys: Iterable<number>) {
    let fired = 0;
    for (const key of keys) {
      const cell = cellFromKey(key);
      const special = this.specials[cell.row][cell.col];
      if (!isTapSpecial(special)) continue;
      if (special === SPECIAL_BOMB) this.fireBlast(cell, 1);
      else this.fireBeam(cell, special === SPECIAL_ROW);
      fired += 1;
      if (fired === MAX_BLAST_EFFECTS) return;
    }
  }

  private drawElectricAura(
    container: Phaser.GameObjects.Container,
    gem: Phaser.GameObjects.Image,
    value: GemValue,
    horizontal: boolean
  ) {
    const chargeColor = GEM_CHARGE_COLORS[value] ?? 0xffffff;
    const chargedCore = this.add
      .image(0, 0, gem.texture.key, gem.frame.name)
      .setOrigin(gem.originX, gem.originY)
      .setDisplaySize(gem.displayWidth * 1.04, gem.displayHeight * 1.04)
      .setTint(chargeColor)
      .setAlpha(0.25)
      .setBlendMode(Phaser.BlendModes.ADD);
    const chargedCoreScaleX = chargedCore.scaleX;
    const chargedCoreScaleY = chargedCore.scaleY;
    const innerGlow = this.add.circle(0, 0, 27, chargeColor, 0.18).setBlendMode(Phaser.BlendModes.ADD);
    const goldGlow = this.add.circle(0, 0, 35, 0xffa624, 0.1).setBlendMode(Phaser.BlendModes.ADD);
    goldGlow.setStrokeStyle(1.5, 0xffdf5a, 0.46);

    const createCorona = (phase: number, color: number, alpha: number) => this.add
      .image(0, 0, coronaTextureKey(horizontal, phase))
      .setDisplaySize(CORONA_SIZE, CORONA_SIZE)
      .setTint(color)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD);
    const primaryCorona = createCorona(0, 0xffc72f, 1);
    const secondaryCorona = createCorona(1, chargeColor, 0.15);

    const glints = [
      this.add.star(-18, -18, 4, 1.5, 6, 0xffffff, 0.94),
      this.add.star(19, 15, 4, 1, 4.5, 0xffef9c, 0.82)
    ];
    glints.forEach((glint) => glint.setBlendMode(Phaser.BlendModes.ADD));

    container.addAt([goldGlow, innerGlow, chargedCore], 1);
    container.add([secondaryCorona, primaryCorona, ...glints]);
    this.tweens.add({
      targets: chargedCore,
      alpha: 0.5,
      scaleX: chargedCoreScaleX * 1.06,
      scaleY: chargedCoreScaleY * 1.06,
      yoyo: true,
      repeat: -1,
      duration: 420,
      ease: "Sine.easeInOut"
    });
    this.tweens.add({
      targets: [innerGlow, goldGlow],
      alpha: 0.29,
      scale: 1.12,
      yoyo: true,
      repeat: -1,
      duration: 360,
      ease: "Sine.easeInOut"
    });
    this.tweens.add({ targets: primaryCorona, alpha: 0.34, yoyo: true, repeat: -1, duration: 130 });
    this.tweens.add({ targets: secondaryCorona, alpha: 0.6, yoyo: true, repeat: -1, duration: 190, delay: 55 });
    this.tweens.add({ targets: glints, alpha: 0.18, scale: 0.62, yoyo: true, repeat: -1, duration: 240 });
  }

  private drawElectricCorona(
    graphics: Phaser.GameObjects.Graphics,
    horizontal: boolean,
    phase: number
  ) {
    const color = 0xffffff;
    const alpha = 1;
    const angles = [-2.92, -2.31, -1.66, -1.08, -0.39, 0.19, 0.84, 1.57, 2.13, 2.69];
    for (let index = 0; index < angles.length; index += 1) {
      const angle = angles[index] + phase * 0.11;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tangentX = -sin;
      const tangentY = cos;
      const aligned = horizontal ? Math.abs(cos) > 0.82 : Math.abs(sin) > 0.82;
      const startRadius = 23 + ((index + phase) % 4);
      const endRadius = (aligned ? 46 : 39) + ((index * 3 + phase) % 7);
      const points: Array<{ x: number; y: number }> = [{ x: cos * startRadius, y: sin * startRadius }];

      for (let segment = 1; segment <= 4; segment += 1) {
        const progress = segment / 5;
        const radius = Phaser.Math.Linear(startRadius, endRadius, progress);
        const direction = (index + segment + phase) % 2 === 0 ? 1 : -1;
        const jitter = direction * (2.2 + ((index * 2 + segment) % 4));
        points.push({ x: cos * radius + tangentX * jitter, y: sin * radius + tangentY * jitter });
      }
      points.push({ x: cos * endRadius, y: sin * endRadius });

      const strokeBolt = (width: number, strokeAlpha: number) => {
        graphics.lineStyle(width, color, strokeAlpha);
        graphics.beginPath();
        graphics.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
        graphics.strokePath();
      };
      strokeBolt(aligned ? 5 : 3.5, alpha * 0.16);
      strokeBolt(aligned ? 1.9 : 1.35, aligned ? alpha : alpha * 0.8);

      if ((index + phase) % 2 === 0) {
        const branchOrigin = points[3];
        const branchDirection = (index + phase) % 4 === 0 ? 1 : -1;
        const branchEnd = {
          x: branchOrigin.x + cos * 8 + tangentX * 7 * branchDirection,
          y: branchOrigin.y + sin * 8 + tangentY * 7 * branchDirection
        };
        graphics.lineStyle(3, color, alpha * 0.12);
        graphics.beginPath();
        graphics.moveTo(branchOrigin.x, branchOrigin.y);
        graphics.lineTo(branchEnd.x, branchEnd.y);
        graphics.strokePath();
        graphics.lineStyle(1, color, alpha * 0.58);
        graphics.beginPath();
        graphics.moveTo(branchOrigin.x, branchOrigin.y);
        graphics.lineTo(branchEnd.x, branchEnd.y);
        graphics.strokePath();
      }
    }
  }

  private onBoardPointerDown(pointer: Phaser.Input.Pointer) {
    const cell = this.pointerToCell(pointer);
    if (this.state === "playing" && cell) {
      void this.audio.unlock();
      if (this.aiming) {
        this.aimAt(cell);
        return;
      }
      this.dragStart = { cell, x: pointer.worldX, y: pointer.worldY, consumed: false };
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    if (this.aimCell) {
      this.aimAt(this.pointerToCell(pointer) ?? undefined);
      return;
    }
    if (this.state !== "playing" || !this.dragStart || this.dragStart.consumed) {
      return;
    }
    const dx = pointer.worldX - this.dragStart.x;
    const dy = pointer.worldY - this.dragStart.y;
    if (Math.hypot(dx, dy) < 26) {
      return;
    }
    const target = { ...this.dragStart.cell };
    if (Math.abs(dx) > Math.abs(dy)) {
      target.col += dx > 0 ? 1 : -1;
    } else {
      target.row += dy > 0 ? 1 : -1;
    }
    this.dragStart.consumed = true;
    this.selected = undefined;
    this.clearSelection();
    if (this.isValidCell(target)) {
      this.trySwap(this.dragStart.cell, target);
    }
  }

  private onBoardPointerUp(pointer: Phaser.Input.Pointer) {
    if (this.aiming) {
      const target = this.aimCell;
      this.aimAt();
      if (target) this.castSkill(target);
      return;
    }
    if (!this.dragStart || this.dragStart.consumed) {
      this.dragStart = undefined;
      return;
    }
    const cell = this.pointerToCell(pointer) ?? this.dragStart.cell;
    this.dragStart = undefined;
    this.handleTap(cell);
  }

  private handleTap(cell: Cell) {
    if (this.state !== "playing") {
      return;
    }
    if (this.isCovered(cell)) {
      this.selected = undefined;
      this.clearSelection();
      this.refuseCovered([cell]);
      return;
    }
    const tappedSpecial = this.specials[cell.row][cell.col];
    if (!this.selected && isTapSpecial(tappedSpecial)) {
      this.detonateSpecial(cell);
      return;
    }
    if (!this.selected) {
      this.selectCell(cell);
      return;
    }
    const selected = this.selected;
    if (selected.row === cell.row && selected.col === cell.col) {
      this.selected = undefined;
      this.clearSelection();
      return;
    }
    if (areAdjacent(selected, cell)) {
      this.selected = undefined;
      this.clearSelection();
      this.trySwap(selected, cell);
      return;
    }
    this.selectCell(cell);
  }

  private selectCell(cell: Cell) {
    this.selected = cell;
    this.clearSelection();
    this.audio.playSelect();
    const gem = this.gems.get(cellKey(cell));
    if (!gem) {
      return;
    }
    gem.setScale(0.88);
    this.tweens.add({ targets: gem, scale: 1, duration: 180, ease: "Back.Out" });
    const p = this.cellToWorld(cell);
    this.selectionRing = this.add.circle(p.x, p.y, GEM_SIZE * 0.46, 0xffffff, 0.035);
    this.selectionRing.setStrokeStyle(4, 0xffffff, 0.92);
    this.selectionRing.setDepth(82);
    this.tweens.add({
      targets: this.selectionRing,
      scale: 1.08,
      alpha: 0.66,
      yoyo: true,
      repeat: -1,
      duration: 430,
      ease: "Sine.easeInOut"
    });
  }

  private clearSelection() {
    if (!this.selectionRing) {
      return;
    }
    this.tweens.killTweensOf(this.selectionRing);
    this.selectionRing.destroy();
    this.selectionRing = undefined;
  }

  /** The hero button: fires at once, or lets the player choose a spot first. Pressing it again cancels. */
  private useSkill() {
    if (this.state !== "playing") {
      return;
    }
    this.selected = undefined;
    this.clearSelection();
    this.clearHint();
    if (this.charge < SKILL_CHARGE) {
      this.audio.playSelect();
      this.updateUi({ specialNotice: `再消 ${SKILL_CHARGE - this.charge} 顆，就能找我幫忙` });
      return;
    }
    if (!HEROES[this.hero].aim) {
      this.castSkill();
      return;
    }
    this.aiming = !this.aiming;
    this.audio.playSelect();
    this.updateUi();
  }

  private stopAiming() {
    this.aiming = false;
    this.aimAt();
  }

  /** Marks what the skill would hit from here; without a cell, clears the marks. */
  private aimAt(cell?: Cell) {
    if (cell && this.aimCell && cellKey(cell) === cellKey(this.aimCell)) {
      return;
    }
    this.aimCell = cell;
    this.aimMarks.forEach((mark) => mark.destroy());
    this.aimMarks = (cell && this.skillTargets(cell) || []).map((target) => {
      const { x, y } = this.cellToWorld(target);
      return this.add.rectangle(x, y, GEM_SIZE + 2, GEM_SIZE + 2, 0xffc629, 0.34).setStrokeStyle(4, 0xffffff, 0.95).setDepth(81);
    });
  }

  private skillTargets(aim?: Cell) {
    return skillCells(
      this.hero, { board: this.board, specials: this.specials, covers: this.covers },
      { goals: this.rules.goals, left: this.goalsLeft }, this.random, aim
    );
  }

  /** Skills never cost a move, and the gems they take away do not charge the next one. */
  private castSkill(aim?: Cell) {
    const { hero } = this;
    const cells = this.skillTargets(aim);
    if (!cells) {
      this.audio.playInvalid();
      this.updateUi({ specialNotice: "這裡不行，換一顆試試" });
      return;
    }
    this.state = "busy";
    this.charge = 0;
    this.stopAiming();
    this.audio.playSkill(hero);
    this.updateUi({ swapNotice: HEROES[hero].shout });
    this.animateSkill(hero, cells, () => {
      if (hero === "dog" || hero === "dragon") {
        this.clearCells(cells);
        return;
      }
      transformCells(hero, { board: this.board, specials: this.specials, covers: this.covers }, cells, aim);
      this.audio.playSpecialCreated();
      cells.forEach((cell) => this.redrawGem(cell, 0xffffff));
      this.time.delayedCall(300, () => {
        if (hero === "penguin") {
          this.returnToPlay();
          return;
        }
        this.pendingSwap = [cells[0]];
        this.resolveBoard(1);
      });
    });
  }

  private clearCells(cells: Cell[]) {
    const removeSet = expandRemoval(new Set(cells.map(cellKey)), new Set(), this.specials);
    if ([...removeSet].some((key) => this.specials[cellFromKey(key).row][cellFromKey(key).col] !== SPECIAL_NONE)) {
      this.audio.playBlast();
    }
    this.scoreClear(removeSet, new Set(), 1, {}, false);
    this.fireSpecials(removeSet);
    this.animateRemoval(removeSet, removalFxPlan(removeSet.size, 2), 2, () => this.settleAfterRemoval(removeSet, 2));
  }

  private redrawGem(cell: Cell, pulseColor: number) {
    const key = cellKey(cell);
    const existingGem = this.gems.get(key);
    if (existingGem) {
      this.destroyGemContainer(existingGem);
    }
    this.gems.delete(key);
    this.createGem(cell, this.board[cell.row][cell.col]);
    this.pulseCell(cell, pulseColor);
  }

  /** The hero comes onto the board and does the deed; `onHit` runs when the gems should react. */
  private animateSkill(hero: HeroKey, cells: Cell[], onHit: () => void) {
    const spots = cells.map((cell) => this.cellToWorld(cell));
    const face = this.add.image(WIDTH / 2, HEIGHT + HERO_SIZE, `hero-${hero}`).setDisplaySize(HERO_SIZE, HERO_SIZE).setDepth(95);
    const scale = face.scaleX;
    const leave = () => this.tweens.add({
      targets: face, y: face.y - 40, alpha: 0, scale: scale * 1.3, duration: 220, ease: "Cubic.easeIn", onComplete: () => face.destroy()
    });

    if (hero === "dragon") {
      const { y } = spots[0];
      face.setPosition(-HERO_SIZE, y);
      this.time.delayedCall(220, onHit);
      this.tweens.add({
        targets: face, x: WIDTH + HERO_SIZE, duration: 620, ease: "Sine.easeInOut",
        onUpdate: () => this.addFlame(face.x - HERO_SIZE * 0.3, y),
        onComplete: () => face.destroy()
      });
      return;
    }
    if (hero === "dog") {
      face.setPosition(-HERO_SIZE, spots[0].y);
      const hop = (index: number) => {
        if (index === spots.length) {
          onHit();
          leave();
          return;
        }
        this.tweens.add({
          targets: face, x: spots[index].x, y: spots[index].y, duration: index === 0 ? 170 : 95, ease: "Sine.easeInOut",
          onComplete: () => {
            this.expandRing(spots[index].x, spots[index].y, 12, 40, 0xffc629, 0.95, 90, 260, "Cubic.easeOut");
            hop(index + 1);
          }
        });
      };
      hop(0);
      return;
    }
    // The wizard and the penguin rise from below and throw something at every cell.
    const from = { x: WIDTH / 2, y: BOARD_Y + BOARD_PIXEL_HEIGHT - HERO_SIZE * 0.4 };
    this.tweens.add({ targets: face, y: from.y, duration: 240, ease: "Back.Out" });
    spots.forEach((spot, index) => {
      const shot = hero === "wizard"
        ? this.add.star(from.x, from.y - 40, 5, 6, 15, 0xffe36e, 1)
        : this.add.image(from.x, from.y - 40, BOMB_TEXTURE).setDisplaySize(44, 44);
      shot.setDepth(94).setAlpha(0);
      const top = Math.min(from.y, spot.y) - 120;
      const lift = shot.y;
      this.tweens.addCounter({
        from: 0, to: 1, delay: 200 + index * 60, duration: 330, ease: "Sine.easeIn",
        onUpdate: (tween) => {
          const t = tween.getValue() ?? 1;
          shot.setAlpha(1).setAngle(t * 300).setPosition(
            Phaser.Math.Linear(from.x, spot.x, t),
            (1 - t) ** 2 * lift + 2 * (1 - t) * t * top + t ** 2 * spot.y
          );
        },
        onComplete: () => shot.destroy()
      });
    });
    this.time.delayedCall(530 + (spots.length - 1) * 60, () => {
      onHit();
      leave();
    });
  }

  private addFlame(x: number, y: number) {
    const color = Phaser.Utils.Array.GetRandom([0xff5a1f, 0xff9a1f, 0xffd84a]);
    const flame = this.addDisc(x + Phaser.Math.Between(-8, 8), y + Phaser.Math.Between(-16, 16), Phaser.Math.Between(13, 24), color, 0.9).setDepth(93);
    this.tweens.add({
      targets: flame, y: flame.y - Phaser.Math.Between(16, 44), displayWidth: 4, displayHeight: 4, alpha: 0,
      duration: Phaser.Math.Between(260, 460), ease: "Sine.easeOut", onComplete: () => flame.destroy()
    });
  }

  private trySwap(a: Cell, b: Cell) {
    if (this.state !== "playing" || !this.isValidCell(a) || !this.isValidCell(b) || !areAdjacent(a, b)) {
      return;
    }
    const covered = [a, b].filter((cell) => this.isCovered(cell));
    if (covered.length > 0) {
      this.refuseCovered(covered);
      return;
    }
    this.state = "busy";
    this.pendingSwap = [a, b];
    this.clearHint();
    this.audio.playSwap();

    this.animateSwap(a, b, () => {
      swapCells(this.board, a, b);
      swapCells(this.specials, a, b);
      this.swapGemContainers(a, b);
      const swap = specialSwap(this.board, this.specials, a, b, this.covers);
      if (swap) {
        this.spendMove();
        this.resolveSpecialSwap(swap, a, b);
        return;
      }
      if (anyMatch(this.board, this.covers)) {
        this.spendMove();
        this.resolveBoard(1);
        return;
      }

      this.time.delayedCall(90, () => {
        this.animateSwap(a, b, () => {
          swapCells(this.board, a, b);
          swapCells(this.specials, a, b);
          this.swapGemContainers(a, b);
          this.pendingSwap = [];
          this.audio.playInvalid();
          this.returnToPlay();
        });
      });
    });
  }

  private isCovered(cell: Cell) {
    return this.covers[cell.row][cell.col] !== COVER_NONE;
  }

  /** Covered gems cannot move: rattle them so the player sees why nothing happened. */
  private refuseCovered(cells: Cell[]) {
    this.audio.playInvalid();
    cells.forEach((cell) => {
      const gem = this.gems.get(cellKey(cell));
      if (!gem) return;
      const { x } = this.cellToWorld(cell);
      this.tweens.killTweensOf(gem);
      gem.setX(x).setScale(1);
      this.tweens.add({ targets: gem, x: x + 4, yoyo: true, repeat: 2, duration: 45, onComplete: () => gem.setX(x) });
    });
    const [{ row, col }] = cells;
    this.updateUi({ specialNotice: COVERS[coverKind(this.covers[row][col])!].refusal });
  }

  private animateSwap(a: Cell, b: Cell, onComplete: () => void) {
    const gemA = this.gems.get(cellKey(a));
    const gemB = this.gems.get(cellKey(b));
    if (!gemA || !gemB) {
      onComplete();
      return;
    }
    const posA = this.cellToWorld(a);
    const posB = this.cellToWorld(b);
    let completed = 0;
    const done = () => {
      completed += 1;
      if (completed === 2) {
        onComplete();
      }
    };
    this.tweens.add({ targets: gemA, x: posB.x, y: posB.y, duration: 145, ease: "Cubic.easeOut", onComplete: done });
    this.tweens.add({ targets: gemB, x: posA.x, y: posA.y, duration: 145, ease: "Cubic.easeOut", onComplete: done });
  }

  private swapGemContainers(a: Cell, b: Cell) {
    const keyA = cellKey(a);
    const keyB = cellKey(b);
    const gemA = this.gems.get(keyA);
    const gemB = this.gems.get(keyB);
    if (!gemA || !gemB) {
      return;
    }
    this.gems.set(keyA, gemB);
    this.gems.set(keyB, gemA);
  }

  private resolveSpecialSwap(swap: SpecialSwap, a: Cell, b: Cell) {
    this.pendingSwap = [];
    const aIsUltimate = this.specials[a.row][a.col] === SPECIAL_ULTIMATE;
    const bIsUltimate = this.specials[b.row][b.col] === SPECIAL_ULTIMATE;
    const source = aIsUltimate ? a : b;
    const target = aIsUltimate ? b : a;
    const targetValue = aIsUltimate && bIsUltimate ? ULTIMATE_GEM : this.board[target.row][target.col];
    const removeSet = swap.remove;
    const struck = new Set(removeSet);
    this.scoreClear(removeSet, new Set(), 1, { swapNotice: SWAP_NOTICES[swap.kind] });
    this.specials = swap.specials;
    // A storm also arms covered gems. They fired, but only lost their cover, so they are plain gems again.
    struck.forEach((key) => {
      const { row, col } = cellFromKey(key);
      if (!removeSet.has(key)) this.specials[row][col] = SPECIAL_NONE;
    });
    const fxPlan = removalFxPlan(removeSet.size, 2);
    this.audio.playBlast();
    if (aIsUltimate || bIsUltimate) {
      this.animateColorLightning(source, struck, targetValue);
    } else if (swap.kind === "bigBomb") {
      this.fireBlast(b, 2);
    } else {
      [true, false].forEach((horizontal) => this.fireBeam(b, horizontal, swap.kind === "bigCross" ? 3 : 1));
    }
    this.fireSpecials(removeSet);
    this.time.delayedCall(110, () => {
      this.animateRemoval(removeSet, fxPlan, 2, () => this.settleAfterRemoval(removeSet, 2));
    });
  }

  /**
   * Breaks covers, then scores one clear, counts down the goals and adds time for every special set off.
   * Call while `specials` still holds the gems that caused the clear. Leaves only the gems to take away in `remove`.
   */
  private scoreClear(
    remove: Set<number>, created: Set<number>, combo: number, notices: Pick<UiState, "specialNotice" | "swapNotice">, charges = true
  ) {
    const hits = breakCovers(this.covers, remove, created);
    const gems = [...remove, ...created].map((key) => {
      const { row, col } = cellFromKey(key);
      return this.board[row][col];
    });
    if (charges) this.addCharge(gems.length);
    const gained = scoreForRemoval(gems.length + hits.size, combo);
    this.score += gained;
    this.goalsLeft = countDownGoals(this.rules.goals, this.goalsLeft, {
      gems, covers: [...hits.values()].filter(({ gone }) => gone).map(({ kind }) => kind), score: this.score
    });
    if (hits.size > 0) {
      const kinds = new Set([...hits.values()].map(({ kind }) => kind));
      kinds.forEach((kind) => this.audio.playCoverBreak(kind));
      if (kinds.has("vine")) this.vinesDue = false;
      hits.forEach(({ kind }, key) => this.breakCover(key, kind));
    }
    const timeBonus = this.addTime([...remove, ...created]);
    this.updateUi({ combo, gained, ...notices, ...(timeBonus > 0 && { timeBonus }) });
  }

  private addCharge(gems: number) {
    if (this.charge === SKILL_CHARGE) {
      return;
    }
    this.charge = Math.min(SKILL_CHARGE, this.charge + gems);
    if (this.charge === SKILL_CHARGE) this.audio.playSkillReady();
  }

  private addTime(clearedKeys: number[]) {
    if (this.gameMode !== "rush") {
      return 0;
    }
    const setOff = clearedKeys.filter((key) => {
      const { row, col } = cellFromKey(key);
      return this.specials[row][col] !== SPECIAL_NONE;
    }).length;
    const before = this.timeLeft;
    this.timeLeft = Math.min(RUSH_SECONDS, before + setOff * RUSH_BONUS_SECONDS);
    const gained = Math.round(this.timeLeft - before);
    if (gained > 0) this.audio.playTimeBonus();
    return gained;
  }

  private breakCover(key: number, kind: CoverKind) {
    const cell = cellFromKey(key);
    const gem = this.gems.get(key);
    if (!gem) {
      return;
    }
    this.coverGem(gem, this.covers[cell.row][cell.col]);
    const { x, y } = this.cellToWorld(cell);
    const [light, dark] = COVER_DEBRIS[kind];
    this.expandRing(x, y, 14, 40, light, 0.95, 87, 320, "Cubic.easeOut");
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 3) * index + Phaser.Math.FloatBetween(-0.3, 0.3);
      const shard = this.add.triangle(x, y, 0, -9, 7, 7, -6, 5, index % 2 ? dark : light, 0.95).setDepth(88);
      this.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * 44,
        y: y + Math.sin(angle) * 34 + 26,
        angle: Phaser.Math.Between(-220, 220),
        alpha: 0,
        scale: 0.4,
        duration: 440,
        ease: "Quad.easeOut",
        onComplete: () => shard.destroy()
      });
    }
  }

  private animateColorLightning(source: Cell, removeSet: Set<number>, value: GemValue) {
    const origin = this.cellToWorld(source);
    const color = this.colorForGem(value);
    const lightning = this.add.graphics().setDepth(92);
    lightning.lineStyle(5, color, 0.95);

    removeSet.forEach((key) => {
      const target = this.cellToWorld(cellFromKey(key));
      if (target.x === origin.x && target.y === origin.y) {
        return;
      }
      const midX = (origin.x + target.x) / 2 + Phaser.Math.Between(-12, 12);
      const midY = (origin.y + target.y) / 2 + Phaser.Math.Between(-12, 12);
      lightning.beginPath();
      lightning.moveTo(origin.x, origin.y);
      lightning.lineTo(midX, midY);
      lightning.lineTo(target.x, target.y);
      lightning.strokePath();
    });

    this.tweens.add({
      targets: lightning,
      alpha: 0,
      duration: 280,
      ease: "Cubic.easeOut",
      onComplete: () => lightning.destroy()
    });
  }

  private findPlayableHint(): Cell[] | null {
    return findPlayableHint(this.board, this.specials, this.covers);
  }

  private resolveBoard(combo: number) {
    const runs = findRuns(this.board, this.covers);
    if (runs.length === 0) {
      this.pendingSwap = [];
      if (this.hasGoals && goalsMet(this.goalsLeft)) {
        this.completeLevel();
        return;
      }
      if (this.hasGoals && this.movesLeft <= 0) {
        this.gameOver();
        return;
      }
      this.growVines();
      if (!this.findPlayableHint()) {
        shuffleBoard(this.board, this.specials, this.random, this.covers);
        this.audio.playShuffle();
        this.renderBoard({ dropIn: true });
      }
      this.returnToPlay();
      return;
    }

    const plan = planMatches(runs, combo === 1 ? this.pendingSwap : []);
    const removeSet = expandRemoval(plan.matched, plan.creationKeys, this.specials);
    const specialNotice = plan.creations.some(({ special }) => special === SPECIAL_ULTIMATE)
      ? "星鑽！跟旁邊交換，同色全清"
      : plan.creations.some(({ special }) => special === SPECIAL_BOMB)
        ? "炸彈！點一下炸開周圍一圈"
        : plan.creations.some(({ special }) => special === SPECIAL_ROW)
          ? "閃電！點一下清掉整個橫排"
          : plan.creations.some(({ special }) => special === SPECIAL_COLUMN)
            ? "閃電！點一下清掉整個直排"
            : undefined;
    this.scoreClear(removeSet, plan.creationKeys, combo, { specialNotice });
    const fxPlan = removalFxPlan(removeSet.size, combo);

    if ([...plan.matched].some((key) => {
      const { row, col } = cellFromKey(key);
      return this.specials[row][col] !== SPECIAL_NONE;
    })) {
      this.audio.playBlast();
    }
    this.fireSpecials(new Set([...plan.matched, ...removeSet]));
    if (plan.creations.length > 0) {
      this.audio.playSpecialCreated();
    }
    plan.creations.forEach((creation) => {
      this.specials[creation.row][creation.col] = creation.special;
      if (creation.special === SPECIAL_ULTIMATE) {
        this.board[creation.row][creation.col] = ULTIMATE_GEM;
      }
      this.redrawGem(creation, creation.special === SPECIAL_ULTIMATE ? 0xffffff : 0x8ff7ff);
    });

    this.animateRemoval(removeSet, fxPlan, combo, () => {
      this.settleAfterRemoval(removeSet, combo + 1);
    });
  }

  /** Vines spread by one gem after every move that cleared none of them. */
  private growVines() {
    const goal = this.rules.goals.findIndex(({ kind }) => kind === "vine");
    const cell = this.vinesDue ? growVine(this.covers, this.specials, this.random) : null;
    this.vinesDue = false;
    if (!cell) {
      return;
    }
    if (goal >= 0) this.goalsLeft[goal] += 1;
    this.audio.playVineGrow();
    this.redrawGem(cell, COVER_DEBRIS.vine[0]);
    this.updateUi({ specialNotice: "藤蔓變多了！快在旁邊消除" });
  }

  private animateRemoval(removeSet: Set<number>, fxPlan: RemovalFxPlan, combo: number, onComplete: () => void) {
    if (removeSet.size === 0) {
      onComplete();
      return;
    }
    this.audio.playClear(fxPlan, combo);
    // Phaser multiplies shake by both canvas width and zoom, so undo one of them.
    this.cameras.main.shake(fxPlan.cameraShakeDurationMs, fxPlan.cameraShakeIntensity / RENDER_SCALE);
    this.clusterBurst(removeSet, fxPlan);
    let remaining = removeSet.size;
    const finishOne = () => {
      remaining -= 1;
      if (remaining === 0) {
        onComplete();
      }
    };
    removeSet.forEach((key) => {
      const gem = this.gems.get(key);
      const cell = cellFromKey(key);
      if (!gem) {
        finishOne();
        return;
      }
      const delay = (cell.row + cell.col) * fxPlan.staggerMs;
      this.time.delayedCall(delay, () => {
        this.burstAt(cell, this.board[cell.row][cell.col], fxPlan);
        this.tweens.add({
          targets: gem,
          scale: 1.28,
          duration: 75,
          ease: "Back.Out",
          onComplete: () => {
            this.tweens.add({
              targets: gem,
              y: gem.y - 22,
              scale: 0.12,
              alpha: 0,
              angle: Phaser.Math.Between(-90, 90),
              duration: fxPlan.durationMs,
              ease: "Cubic.easeIn",
              onComplete: () => {
                this.destroyGemContainer(gem);
                this.gems.delete(key);
                finishOne();
              }
            });
          }
        });
      });
    });
  }

  private settleAfterRemoval(removeSet: Set<number>, nextCombo: number) {
    removeSet.forEach((key) => {
      const cell = cellFromKey(key);
      this.board[cell.row][cell.col] = EMPTY_GEM;
      this.specials[cell.row][cell.col] = SPECIAL_NONE;
    });

    const gravityPlan = applyGravityWithPlan(this.board, this.specials, () => this.refillQueue.next(), this.covers);
    this.updateUi();
    this.animateGravity(gravityPlan, () => {
      this.time.delayedCall(80, () => this.resolveBoard(nextCombo));
    });
  }

  private animateGravity(gravityPlan: GravityPlan, onComplete: () => void) {
    const totalAnimations = gravityPlan.moves.length + gravityPlan.spawns.length;
    if (totalAnimations === 0) {
      onComplete();
      return;
    }

    let remaining = totalAnimations;
    const done = () => {
      remaining -= 1;
      if (remaining === 0) {
        onComplete();
      }
    };

    gravityPlan.moves.forEach((move) => {
      const fromKey = cellKey(move.from);
      const toKey = cellKey(move.to);
      const gem = this.gems.get(fromKey);
      if (!gem) {
        done();
        return;
      }

      const target = this.cellToWorld(move.to);
      const distance = Math.max(1, move.to.row - move.from.row);
      this.gems.delete(fromKey);
      this.gems.set(toKey, gem);
      gem.setData("row", move.to.row);
      gem.setData("col", move.to.col);
      gem.setDepth(20 + move.to.row);
      this.tweens.add({
        targets: gem,
        x: target.x,
        y: target.y,
        duration: 145 + distance * 52,
        ease: "Bounce.easeOut",
        onComplete: done
      });
    });

    gravityPlan.spawns.forEach((spawn, index) => {
      const gem = this.createGem(spawn.cell, spawn.value);
      const target = this.cellToWorld(spawn.cell);
      const rowsAbove = spawn.cell.row + 1;
      gem.y = BOARD_Y + GEM_SIZE / 2 - rowsAbove * (GEM_SIZE + GAP);
      gem.alpha = 0;
      gem.setScale(0.82);
      this.tweens.add({
        targets: gem,
        y: target.y,
        alpha: 1,
        scale: 1,
        duration: 240 + rowsAbove * 44,
        delay: (index % BOARD_COLS) * 12,
        ease: "Back.Out",
        onComplete: done
      });
    });
  }

  private detonateSpecial(cell: Cell) {
    const special = this.specials[cell.row][cell.col];
    if (this.state !== "playing" || !isTapSpecial(special)) {
      return;
    }
    this.state = "busy";
    this.spendMove();
    this.clearHint();
    const removeSet = expandRemoval(new Set([cellKey(cell)]), new Set(), this.specials);
    this.audio.playBlast();
    this.scoreClear(removeSet, new Set(), 1, {});
    const fxPlan = removalFxPlan(removeSet.size, 2);
    this.fireSpecials(removeSet);
    this.animateRemoval(removeSet, fxPlan, 2, () => {
      this.settleAfterRemoval(removeSet, 2);
    });
  }

  private showHint() {
    if (this.state !== "playing") {
      return;
    }
    this.audio.playHint();
    this.clearHint();
    this.stopAiming();
    const hint = findBestHint({ board: this.board, specials: this.specials, covers: this.covers }, this.rules.goals, this.goalsLeft);
    if (!hint) {
      return;
    }
    // A one-cell hint means tap to detonate, so discard an old swap selection.
    this.selected = undefined;
    this.clearSelection();
    hint.forEach((cell) => {
      const gem = this.gems.get(cellKey(cell));
      if (!gem) {
        return;
      }
      gem.setData("hint", true);
      this.tweens.add({
        targets: gem,
        scale: 1.16,
        yoyo: true,
        repeat: 5,
        duration: 150,
        ease: "Sine.easeInOut",
        onComplete: () => gem.setData("hint", false)
      });
    });
  }

  private clearHint() {
    this.gems.forEach((gem) => {
      if (gem.getData("hint")) {
        this.tweens.killTweensOf(gem);
        gem.setScale(1);
        gem.setData("hint", false);
      }
    });
  }

  private shufflePlayerBoard() {
    if (this.state !== "playing" || this.shufflesLeft <= 0) {
      return;
    }
    this.stopAiming();
    if (this.gameMode !== "relax") this.shufflesLeft -= 1;
    shuffleBoard(this.board, this.specials, this.random, this.covers);
    this.audio.playShuffle();
    this.renderBoard({ dropIn: true });
    this.saveProgress();
    this.updateUi();
  }

  private returnToPlay() {
    if (this.isTimeUp()) {
      this.finishRush();
      return;
    }
    this.state = "playing";
    if (this.pauseWhenSettled) {
      this.pauseGame(true);
      return;
    }
    this.saveProgress();
    this.updateUi();
  }

  private pauseForBackground() {
    if (this.state === "busy") {
      // Let the running cascade settle first; pausing mid-animation would corrupt the turn.
      this.pauseWhenSettled = true;
      this.audio.stopMusic();
      return;
    }
    this.pauseGame(true);
  }

  private pauseGame(silent = false) {
    if (this.state !== "playing") {
      return;
    }
    this.state = "paused";
    this.pauseWhenSettled = false;
    this.dragStart = undefined;
    this.stopAiming();
    this.saveProgress();
    this.audio.stopMusic();
    if (!silent) this.audio.playSelect();
    this.dispatchOverlay({
      mode: "pause",
      title: "休息一下",
      text: this.gameMode === "relax" ? "慢慢來，休息好再繼續。"
        : `還有 ${this.gameMode === "rush" ? `${Math.ceil(this.timeLeft)} 秒` : `${this.movesLeft} 步`}，準備好再繼續。`,
      button: "繼續玩",
      action: "resume"
    });
    this.updateUi();
  }

  private resumeGame() {
    if (this.state !== "paused") {
      return;
    }
    this.state = "playing";
    this.hideOverlay();
    void this.audio.unlock();
    this.audio.startMusic();
    this.audio.playLevelStart();
    this.updateUi();
  }

  private completeLevel() {
    this.state = "over";
    this.audio.stopMusic();
    this.audio.playLevelClear();
    const bonus = this.movesLeft * MOVE_BONUS;
    this.score += bonus;
    if (this.gameMode === "daily") {
      this.completeDaily(bonus);
      return;
    }
    const { level, adventure, score } = this;
    const stars = starsForScore(this.rules, score);
    const previous = adventure.scores[level - 1];
    const isLast = level === LEVELS.length;
    const isNewLevel = !isLast && level === adventure.unlocked;
    adventure.stars[level - 1] = Math.max(stars, adventure.stars[level - 1]);
    adventure.scores[level - 1] = Math.max(score, previous);
    adventure.unlocked = Math.max(adventure.unlocked, Math.min(LEVELS.length, level + 1));
    adventure.round = undefined;
    const newHero = isNewLevel ? HERO_KEYS.find((hero) => HEROES[hero].minLevel === adventure.unlocked) : undefined;
    // Bring the new friend along at once, so the player gets to see what they do.
    if (newHero) adventure.hero = newHero;
    saveAdventure(adventure);
    this.dispatchOverlay({
      mode: "level",
      title: "過關！",
      text: stars === 3 && isLast ? "全部過關了，太厲害了！" : this.starAdvice(stars),
      tip: newHero && `新夥伴${HEROES[newHero].name}加入了！${HEROES[newHero].about}`,
      button: isLast ? "回地圖" : "下一關",
      action: isLast ? "map" : "goal",
      actionLevel: isLast ? level : level + 1,
      result: {
        score,
        stars,
        newBest: previous > 0 && score > previous,
        note: this.moveBonusNote(bonus)
      }
    });
    this.updateUi();
  }

  private starAdvice(stars: number) {
    return stars === 3 ? "三顆星，太厲害了！"
      : `再多 ${formatNumber(this.rules.stars[stars] - this.score)} 分就有第${stars === 1 ? "二" : "三"}顆星`;
  }

  private moveBonusNote(bonus: number) {
    return bonus > 0 ? `剩 ${this.movesLeft} 步，多送你 ${formatNumber(bonus)} 分` : "最後一步過關！";
  }

  private completeDaily(bonus: number) {
    const { score, day } = this;
    const previous = this.records.daily;
    const isFirstClear = previous.day !== day;
    const stars = starsForScore(this.rules, score);
    this.records.daily = recordDaily(previous, day, stars, score);
    saveModes(this.records);
    const { streak } = this.records.daily;
    this.dispatchOverlay({
      mode: "level",
      title: "過關！",
      text: isFirstClear && streak > 1 ? `連續 ${streak} 天完成，明天再來！`
        : stars < 3 ? this.starAdvice(stars) : "三顆星，明天再來！",
      button: "回首頁",
      action: "home",
      result: {
        score,
        stars,
        newBest: !isFirstClear && score > previous.score,
        note: this.moveBonusNote(bonus)
      }
    });
    this.updateUi();
  }

  private finishRush() {
    this.state = "over";
    this.dragStart = undefined;
    this.stopAiming();
    this.selected = undefined;
    this.clearSelection();
    this.clearHint();
    this.audio.stopMusic();
    this.audio.playLevelClear();
    const { score } = this;
    const previous = this.records.rush.best;
    this.records.rush = { best: Math.max(previous, score) };
    saveModes(this.records);
    const newBest = previous > 0 && score > previous;
    this.dispatchOverlay({
      mode: "level",
      title: "時間到！",
      text: newBest ? `多了 ${formatNumber(score - previous)} 分，太厲害了！`
        : previous > score ? `最高 ${formatNumber(previous)} 分，再衝一次！` : "再玩一次，衝高分！",
      button: "再玩一次",
      action: "play",
      result: { score, newBest, note: "" }
    });
    this.updateUi();
  }

  private gameOver() {
    this.state = "over";
    this.audio.stopMusic();
    this.audio.playGameOver();
    this.storeRound();
    const { goals } = this.rules;
    const missing = goals
      .map((goal, index) => ({ goal, left: this.goalsLeft[index] }))
      .filter(({ left }) => left > 0);
    const done = goals.reduce((sum, goal, index) => sum + Math.max(0, 1 - this.goalsLeft[index] / goal.count), 0) / goals.length;
    const isClose = done >= 0.7;
    this.dispatchOverlay({
      mode: "gameover",
      title: isClose ? "差一點！" : "再試試看",
      text: `步數用完了，${isClose ? "只" : "還"}差 ${missing.map(({ goal, left }) => goalAmount(goal, left)).join("、")}`,
      button: "再試一次",
      action: "play",
      goals: this.goalProgress()
    });
    this.updateUi();
  }

  /** Paused and finished rounds are already saved, so the player may walk away from them. */
  private leaveRound(show: () => void) {
    if (this.state === "playing" || this.state === "busy") {
      return;
    }
    this.state = "menu";
    show();
    this.updateUi();
  }

  private showMenu() {
    const { round, unlocked, stars } = this.adventure;
    const isNew = unlocked === 1 && stars[0] === 0;
    this.dispatchOverlay({
      game: "adventure",
      notes: this.modeNotes(),
      mode: "menu",
      title: "寶石方塊",
      text: "",
      button: round ? `繼續第 ${round.level} 關` : isNew ? "開始冒險" : "繼續冒險",
      action: round ? "continue" : isNew ? "goal" : "map",
      actionLevel: round?.level ?? unlocked
    });
  }

  private modeNotes(): Record<ExtraMode, string> {
    const { rush, daily } = this.records;
    const [rushRound, dailyRound, relaxRound] = (["rush", "daily", "relax"] as const).map((game) => this.savedRound(game));
    return {
      rush: rushRound ? `還剩 ${Math.ceil(rushRound.timeLeft!)} 秒`
        : rush.best > 0 ? `最高 ${formatNumber(rush.best)}` : `${RUSH_SECONDS} 秒，搶高分`,
      daily: dailyRound ? `還剩 ${dailyRound.movesLeft} 步`
        : daily.day === dayNumber() ? `拿到 ${daily.stars} 顆星` : "今天還沒過關",
      relax: relaxRound && relaxRound.score > 0 ? `${formatNumber(relaxRound.score)} 分` : "不計時，慢慢來"
    };
  }

  private showMap() {
    const { round, unlocked } = this.adventure;
    this.dispatchOverlay({
      game: "adventure",
      mode: "map",
      title: "冒險地圖",
      text: "",
      button: round ? `繼續第 ${round.level} 關` : `玩第 ${unlocked} 關`,
      action: round ? "continue" : "goal",
      actionLevel: round?.level ?? unlocked
    });
  }

  private showGoal(level: number, game: GameMode) {
    if (level < 1 || level > this.adventure.unlocked) {
      return;
    }
    this.audio.playSelect();
    if (game === "rush") {
      this.dispatchOverlay({
        game, mode: "goal", title: "限時衝分", text: `${RUSH_SECONDS} 秒內，分數衝到最高`,
        button: "出發", action: "play", best: this.records.rush.best
      });
      return;
    }
    const isDaily = game === "daily";
    if (isDaily) this.day = dayNumber();
    const { moves, goals } = isDaily ? dailyLevel(this.day) : LEVELS[level - 1];
    const streak = isDaily ? currentStreak(this.records.daily) : 0;
    this.dispatchOverlay({
      game,
      mode: "goal",
      title: isDaily ? "每日一題" : `第 ${level} 關`,
      tip: coverTip(goals) ?? (streak > 1 ? `你已連續 ${streak} 天完成！` : undefined),
      text: isDaily ? `${dayLabel(this.day)}，用 ${moves} 步完成`
        : `用 ${moves} 步完成${goals.length === 1 ? "這件事" : `這${goals.length === 2 ? "兩" : "三"}件事`}`,
      button: "出發",
      action: "play",
      actionLevel: level,
      goals: goals.map((goal) => ({ goal, left: goal.count }))
    });
  }

  private goalProgress() {
    return this.rules.goals.map((goal, index) => ({ goal, left: this.goalsLeft[index] }));
  }

  private startSparkles() {
    this.sparkleTimer?.remove(false);
    this.sparkleTimer = this.time.addEvent({
      delay: 520,
      loop: true,
      callback: () => {
        if (this.state === "playing") {
          this.randomSparkle();
        }
      }
    });
  }

  private randomSparkle() {
    const values = [...this.gems.values()];
    if (values.length === 0) {
      return;
    }
    const gem = Phaser.Utils.Array.GetRandom(values);
    const star = this.add.star(gem.x + Phaser.Math.Between(-16, 18), gem.y + Phaser.Math.Between(-18, 13), 4, 2, 8, 0xffffff, 0.85);
    star.setDepth(80);
    this.tweens.add({
      targets: star,
      scale: 1.7 + this.tier.sparkle,
      alpha: 0,
      angle: 90,
      duration: 520,
      ease: "Cubic.easeOut",
      onComplete: () => star.destroy()
    });
  }

  private burstAt(cell: Cell, value: GemValue, fxPlan: RemovalFxPlan) {
    const p = this.cellToWorld(cell);
    const color = value >= 0 ? this.colorForGem(value) : 0xffffff;
    const core = this.add.star(p.x, p.y, 6, 7, 28, 0xffffff, 0.88);
    core.setDepth(88);
    this.tweens.add({
      targets: core,
      scale: 1.65,
      alpha: 0,
      angle: 140,
      duration: fxPlan.durationMs * 0.8,
      ease: "Cubic.easeOut",
      onComplete: () => core.destroy()
    });

    const highlight = this.addDisc(p.x, p.y, 12, 0xffffff, 0.62).setDepth(86);
    this.tweens.add({
      targets: highlight,
      displayWidth: fxPlan.flashRadius * 2,
      displayHeight: fxPlan.flashRadius * 2,
      alpha: 0,
      duration: fxPlan.durationMs * 0.65,
      ease: "Cubic.easeOut",
      onComplete: () => highlight.destroy()
    });

    this.expandRing(p.x, p.y, 8, fxPlan.ringRadius, 0xfff3b0, 0.86, 86, fxPlan.durationMs, "Expo.easeOut");

    for (let i = 0; i < fxPlan.shardsPerGem; i += 1) {
      const angle = (Math.PI * 2 * i) / fxPlan.shardsPerGem + Phaser.Math.FloatBetween(-0.18, 0.18);
      const distance = Phaser.Math.Between(28, 58 + Math.floor(fxPlan.ringRadius * 0.45));
      const shard = this.add.triangle(p.x, p.y, 0, -7, 5, 6, -5, 6, color, 0.92);
      shard.setDepth(85);
      shard.setScale(Phaser.Math.FloatBetween(0.72, 1.18));
      this.tweens.add({
        targets: shard,
        x: p.x + Math.cos(angle) * distance,
        y: p.y + Math.sin(angle) * distance,
        alpha: 0,
        scale: 0.18,
        angle: Phaser.Math.Between(-260, 260),
        duration: fxPlan.durationMs + Phaser.Math.Between(-40, 110),
        ease: "Cubic.easeOut",
        onComplete: () => shard.destroy()
      });
    }

    for (let i = 0; i < fxPlan.dustPerGem; i += 1) {
      const dust = this.add.star(
        p.x + Phaser.Math.Between(-12, 12),
        p.y + Phaser.Math.Between(-12, 12),
        4,
        2,
        Phaser.Math.Between(5, 9),
        0xffffff,
        0.78
      );
      dust.setDepth(87);
      this.tweens.add({
        targets: dust,
        x: dust.x + Phaser.Math.Between(-32, 32),
        y: dust.y - Phaser.Math.Between(22, 54),
        alpha: 0,
        scale: 1.8,
        angle: 120,
        duration: fxPlan.durationMs + Phaser.Math.Between(80, 180),
        ease: "Sine.easeOut",
        onComplete: () => dust.destroy()
      });
    }
  }

  private clusterBurst(removeSet: Set<number>, fxPlan: RemovalFxPlan) {
    if (removeSet.size === 0) {
      return;
    }
    let totalX = 0;
    let totalY = 0;
    removeSet.forEach((key) => {
      const p = this.cellToWorld(cellFromKey(key));
      totalX += p.x;
      totalY += p.y;
    });

    const centerX = totalX / removeSet.size;
    const centerY = totalY / removeSet.size;
    this.expandRing(centerX, centerY, 18, fxPlan.ringRadius * 1.35, 0x8ff7ff, 0.62, 83, fxPlan.durationMs + 220, "Expo.easeOut");

    const sweep = this.add.rectangle(centerX, centerY, fxPlan.ringRadius * 2.4, 9, 0xffffff, 0.22);
    sweep.setDepth(84);
    sweep.setAngle(Phaser.Math.Between(-28, 28));
    this.tweens.add({
      targets: sweep,
      scaleX: 1.55,
      scaleY: 0.1,
      alpha: 0,
      duration: fxPlan.durationMs + 120,
      ease: "Sine.easeOut",
      onComplete: () => sweep.destroy()
    });
  }

  private pulseCell(cell: Cell, color: number) {
    const p = this.cellToWorld(cell);
    this.expandRing(p.x, p.y, 10, 45, color, 0.9, 82, 360, "Cubic.easeOut");
  }

  private updateUi(extra: Pick<UiState, "combo" | "gained" | "specialNotice" | "swapNotice" | "timeBonus"> = {}) {
    const detail: UiState = {
      game: this.gameMode,
      timeLeft: Math.ceil(this.timeLeft),
      best: this.records.rush.best,
      level: this.level,
      moves: this.rules.moves,
      movesLeft: this.movesLeft,
      goals: this.goalProgress(),
      score: this.score,
      starScores: this.rules.stars,
      shufflesLeft: this.shufflesLeft,
      hero: this.hero,
      charge: this.charge / SKILL_CHARGE,
      aiming: this.aiming,
      audioEnabled: this.audio.enabled,
      state: this.state,
      ...extra
    };
    window.dispatchEvent(new CustomEvent("gem-ui", { detail }));
  }

  private dispatchOverlay(
    { actionLevel = this.level, ...overlay }: Omit<OverlayState, "game" | "level" | "unlocked" | "stars" | "hero">
      & { game?: GameMode; actionLevel?: number }
  ) {
    const { unlocked, stars, hero } = this.adventure;
    const game = overlay.game ?? this.gameMode;
    const detail: OverlayState = {
      ...overlay, game, level: actionLevel, unlocked, stars, hero: game === "adventure" ? hero : MODE_HEROES[game]
    };
    window.dispatchEvent(new CustomEvent("gem-overlay", { detail }));
  }

  private hideOverlay() {
    window.dispatchEvent(new CustomEvent("gem-overlay-hide"));
  }

  private cellToWorld(cell: Cell) {
    return {
      x: BOARD_X + cell.col * (GEM_SIZE + GAP) + GEM_SIZE / 2,
      y: BOARD_Y + cell.row * (GEM_SIZE + GAP) + GEM_SIZE / 2
    };
  }

  private pointerToCell(pointer: Phaser.Input.Pointer) {
    return pointerToBoardCell(pointer.worldX, pointer.worldY, this.boardInputMetrics(), INPUT_FORGIVENESS);
  }

  private boardInputMetrics(): BoardInputMetrics {
    return {
      boardX: BOARD_X,
      boardY: BOARD_Y,
      gemSize: GEM_SIZE,
      gap: GAP,
      boardRows: BOARD_ROWS,
      boardCols: BOARD_COLS
    };
  }

  private isValidCell(cell: Cell) {
    return cell.row >= 0 && cell.row < BOARD_ROWS && cell.col >= 0 && cell.col < BOARD_COLS;
  }

  private colorForGem(value: GemValue) {
    const colors = [0xe83f5f, 0xf4c542, 0x08b77d, 0x2b82d9, 0x8c4be8, 0xbfefff];
    return colors[value] ?? 0xffffff;
  }
}

export const MATCH3_GAME_CONFIG: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game",
  width: Math.round(WIDTH * RENDER_SCALE),
  height: Math.round(HEIGHT * RENDER_SCALE),
  backgroundColor: "rgba(0,0,0,0)",
  transparent: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  fps: { target: 60 },
  scene: [Match3Scene]
};
