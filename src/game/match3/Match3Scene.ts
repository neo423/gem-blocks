import Phaser from "phaser";
import {
  BASE_LEVEL_TIME_SECONDS,
  BOARD_COLS,
  BOARD_ROWS,
  EMPTY_GEM,
  GEM_COLORS,
  scoreForRemoval,
  SHUFFLES_PER_LEVEL,
  SPECIAL_BOMB,
  SPECIAL_COLUMN,
  SPECIAL_NONE,
  SPECIAL_ROW,
  SPECIAL_ULTIMATE,
  targetForLevel,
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
  createEmptySpecialBoard,
  expandRemoval,
  findPlayableHint,
  findRuns,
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
import { createGemTextures, gemTextureKey } from "./gemArt";
import { formatNumber, formatTime } from "./format";
import { GemRefillQueue } from "./refillQueue";
import { downscaleTile, renderScaleFor } from "./resolution";
import { isWorthContinuing, loadRun, saveRun, type RoundSave } from "./runSave";
import type { Board, Cell, GemValue, SkinTier, SpecialBoard, OverlayState } from "./types";

type PlayState = "menu" | "playing" | "busy" | "paused" | "over";
type UiAction = "start" | "continue" | "restart" | "retry" | "next" | "pause" | "resume" | "home" | "hint" | "shuffle" | "sound";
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
const SAVE_KEY = "gem-blocks-save-v1";
const GEM_ATLAS_KEY = "gem-atlas";
const RENDER_SCALE = typeof window === "undefined" ? 1 : renderScaleFor(window.innerWidth, window.devicePixelRatio, WIDTH);
// Largest on-board size of an atlas tile, in game units.
const GEM_TILE_SIZE = 80;
// Vector shapes are re-triangulated every frame, so anything drawn repeatedly is baked into a texture once.
const BOARD_TEXTURE = "board-frame";
const DISC_TEXTURE = "fx-disc";
const RING_TEXTURE = "fx-ring";
const CORONA_SIZE = 120;
const BOMB_TEXTURE = "bomb-ring";
const BOMB_SIZE = 64;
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
  private gems = new Map<number, Phaser.GameObjects.Container>();
  private state: PlayState = "menu";
  private pauseWhenSettled = false;
  private selected?: Cell;
  private selectionRing?: Phaser.GameObjects.Arc;
  private dragStart?: { cell: Cell; x: number; y: number; consumed: boolean };
  private pendingSwap: Cell[] = [];
  private level = 1;
  private totalScore = 0;
  private levelScore = 0;
  private highestCombo = 0;
  private bestAtLevelStart = 0;
  private totalAtLevelStart = 0;
  private target = targetForLevel(1);
  private timeLeft = BASE_LEVEL_TIME_SECONDS;
  private shufflesLeft = SHUFFLES_PER_LEVEL;
  private timer?: Phaser.Time.TimerEvent;
  private tier: SkinTier = skinTierForLevel(1);
  private boardInputZone?: Phaser.GameObjects.Zone;
  private sparkleTimer?: Phaser.Time.TimerEvent;
  private bestScore = 0;
  private bestLevel = 1;
  private audio = new GemAudio();
  private refillQueue = new GemRefillQueue();
  private actionHandler = (event: Event) => {
    this.handleUiAction((event as CustomEvent<UiAction>).detail);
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
  }

  create() {
    this.loadBest();
    this.createGemAtlasFrames();
    this.cameras.main.setBackgroundColor("rgba(0,0,0,0)");
    // The canvas is larger than the game world; zoom so all coordinates stay in game units.
    this.cameras.main.setOrigin(0, 0).setZoom(RENDER_SCALE);
    this.bakeTextures();
    this.add.image(0, 0, BOARD_TEXTURE).setOrigin(0).setDisplaySize(WIDTH, HEIGHT);
    this.createBoardInputZone();
    this.resetLevel(1, false);
    window.addEventListener("gem-action", this.actionHandler);
    document.addEventListener("visibilitychange", this.visibilityHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("gem-action", this.actionHandler);
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.input.off("pointermove", this.onPointerMove, this);
      this.input.off("pointerup", this.onBoardPointerUp, this);
      this.clearTimer();
      this.sparkleTimer?.remove(false);
      this.audio.destroy();
    });
    this.showMenu();
  }

  private handleUiAction(action: UiAction) {
    if (action === "sound") {
      void this.toggleAudio();
      return;
    }
    if (action === "start" || action === "restart") {
      void this.audio.unlock();
      this.totalScore = 0;
      this.resetLevel(1, true);
      this.audio.playLevelStart();
      return;
    }
    if (action === "continue") {
      const run = loadRun();
      void this.audio.unlock();
      this.totalScore = run?.totalAtLevelStart ?? 0;
      this.resetLevel(run?.level ?? 1, true, run?.round);
      this.audio.playLevelStart();
      return;
    }
    if (action === "retry") {
      void this.audio.unlock();
      this.totalScore = this.totalAtLevelStart;
      this.resetLevel(this.level, true);
      this.audio.playLevelStart();
      return;
    }
    if (action === "next") {
      void this.audio.unlock();
      this.resetLevel(this.level + 1, true);
      this.audio.playLevelStart();
      return;
    }
    if (action === "pause") {
      this.pauseGame();
      return;
    }
    if (action === "resume") {
      this.resumeGame();
      return;
    }
    if (action === "home") {
      this.goHome();
      return;
    }
    if (action === "hint") {
      this.showHint();
      return;
    }
    if (action === "shuffle") {
      this.shufflePlayerBoard();
    }
  }

  private async toggleAudio() {
    await this.audio.toggle();
    if (this.audio.enabled && this.state === "playing") {
      this.audio.startMusic();
    }
    this.updateUi();
  }

  private resetLevel(level: number, startPlaying: boolean, saved?: RoundSave) {
    this.level = level;
    this.totalAtLevelStart = this.totalScore;
    this.levelScore = saved?.levelScore ?? 0;
    this.totalScore += this.levelScore;
    this.highestCombo = saved?.highestCombo ?? 0;
    this.bestAtLevelStart = saved?.bestAtLevelStart ?? this.bestScore;
    this.target = targetForLevel(level);
    this.timeLeft = saved?.timeLeft ?? Math.max(75, BASE_LEVEL_TIME_SECONDS - Math.floor((level - 1) * 4));
    this.shufflesLeft = saved?.shufflesLeft ?? SHUFFLES_PER_LEVEL;
    this.tier = skinTierForLevel(level);
    createGemTextures(this, this.tier);
    this.board = saved?.board ?? makeBoard();
    this.specials = saved?.specials ?? createEmptySpecialBoard();
    this.refillQueue = new GemRefillQueue(Math.random, 6, saved?.nextGems);
    this.selected = undefined;
    this.clearSelection();
    this.pendingSwap = [];
    this.pauseWhenSettled = false;
    this.clearTimer();
    this.renderBoard();
    this.state = startPlaying ? "playing" : "menu";
    this.updateUi();

    if (startPlaying) {
      this.startTimer();
      this.startSparkles();
      this.audio.startMusic();
      this.hideOverlay();
      this.saveProgress();
    }
  }

  /** Call only while the board is settled, so a restored round is always playable. */
  private saveProgress() {
    saveRun({
      level: this.level,
      totalAtLevelStart: this.totalAtLevelStart,
      round: {
        levelScore: this.levelScore,
        highestCombo: this.highestCombo,
        bestAtLevelStart: this.bestAtLevelStart,
        timeLeft: this.timeLeft,
        shufflesLeft: this.shufflesLeft,
        board: this.board,
        specials: this.specials,
        nextGems: this.refillQueue.preview()
      }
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
    this.bakeTexture(BOARD_TEXTURE, WIDTH, HEIGHT, (graphics) => this.drawBoardFrame(graphics));
    this.bakeTexture(DISC_TEXTURE, 64, 64, (graphics) => graphics.fillStyle(0xffffff, 1).fillCircle(32, 32, 31));
    this.bakeTexture(RING_TEXTURE, 128, 128, (graphics) => graphics.lineStyle(8, 0xffffff, 1).strokeCircle(64, 64, 58));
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

  private drawBoardFrame(graphics: Phaser.GameObjects.Graphics) {
    const x = BOARD_X - BOARD_PAD;
    const y = BOARD_Y - BOARD_PAD;
    const width = BOARD_PIXEL_WIDTH + BOARD_PAD * 2;
    const height = BOARD_PIXEL_HEIGHT + BOARD_PAD * 2;
    // Storybook frame: thick ink outline, gold band, ink inner line, night-blue well.
    [[10, 0x341a5c, 34], [5, 0xffc629, 29], [-3, 0x341a5c, 22], [-7, 0x101e47, 18]].forEach(([grow, color, radius]) => {
      graphics.fillStyle(color, 1);
      graphics.fillRoundedRect(x - grow, y - grow, width + grow * 2, height + grow * 2, radius);
    });

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        const p = this.cellToWorld({ row, col });
        graphics.fillStyle((row + col) % 2 === 0 ? 0x1b2e60 : 0x22386f, 1);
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
      this.dragStart = { cell, x: pointer.worldX, y: pointer.worldY, consumed: false };
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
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

  private trySwap(a: Cell, b: Cell) {
    if (this.state !== "playing" || !this.isValidCell(a) || !this.isValidCell(b) || !areAdjacent(a, b)) {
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
      const swap = specialSwap(this.board, this.specials, a, b);
      if (swap) {
        this.resolveSpecialSwap(swap, a, b);
        return;
      }
      if (anyMatch(this.board)) {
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
    this.specials = swap.specials;
    const fxPlan = removalFxPlan(removeSet.size, 2);
    const gained = scoreForRemoval(removeSet.size, 1);

    this.levelScore += gained;
    this.totalScore += gained;
    this.highestCombo = Math.max(this.highestCombo, 1);
    this.updateBest(false);
    this.updateUi({ combo: 1, gained, swapNotice: SWAP_NOTICES[swap.kind] });
    this.audio.playBlast();
    if (aIsUltimate || bIsUltimate) {
      this.animateColorLightning(source, removeSet, targetValue);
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
    return findPlayableHint(this.board, this.specials);
  }

  private resolveBoard(combo: number) {
    const runs = findRuns(this.board);
    if (runs.length === 0) {
      this.pendingSwap = [];
      if (!this.findPlayableHint()) {
        shuffleBoard(this.board, this.specials);
        this.audio.playShuffle();
        this.renderBoard({ dropIn: true });
      }
      if (this.levelScore >= this.target) {
        this.completeLevel();
        return;
      }
      this.returnToPlay();
      return;
    }

    const plan = planMatches(runs, combo === 1 ? this.pendingSwap : []);
    const removeSet = expandRemoval(plan.matched, plan.creationKeys, this.specials);
    const fxPlan = removalFxPlan(removeSet.size, combo);
    const gained = scoreForRemoval(removeSet.size + plan.creations.length, combo);
    this.levelScore += gained;
    this.totalScore += gained;
    this.highestCombo = Math.max(this.highestCombo, combo);
    this.updateBest(false);
    const specialNotice = plan.creations.some(({ special }) => special === SPECIAL_ULTIMATE)
      ? "星鑽！跟旁邊交換，同色全清"
      : plan.creations.some(({ special }) => special === SPECIAL_BOMB)
        ? "炸彈！點一下炸開周圍一圈"
        : plan.creations.some(({ special }) => special === SPECIAL_ROW)
          ? "閃電！點一下清掉整個橫排"
          : plan.creations.some(({ special }) => special === SPECIAL_COLUMN)
            ? "閃電！點一下清掉整個直排"
            : undefined;
    this.updateUi({ combo, gained, specialNotice });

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
      const key = cellKey(creation);
      const existingGem = this.gems.get(key);
      if (existingGem) {
        this.destroyGemContainer(existingGem);
      }
      this.gems.delete(key);
      this.createGem(creation, this.board[creation.row][creation.col]);
      const pulseColor = creation.special === SPECIAL_ULTIMATE ? 0xffffff : 0x8ff7ff;
      this.pulseCell(creation, pulseColor);
    });

    this.animateRemoval(removeSet, fxPlan, combo, () => {
      this.settleAfterRemoval(removeSet, combo + 1);
    });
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

    const gravityPlan = applyGravityWithPlan(this.board, this.specials, () => this.refillQueue.next());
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
    this.clearHint();
    const removeSet = expandRemoval(new Set([cellKey(cell)]), new Set(), this.specials);
    this.audio.playBlast();
    const fxPlan = removalFxPlan(removeSet.size, 2);
    const gained = scoreForRemoval(removeSet.size, 1);
    this.levelScore += gained;
    this.totalScore += gained;
    this.highestCombo = Math.max(this.highestCombo, 1);
    this.updateBest(false);
    this.updateUi({ combo: 1, gained });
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
    const hint = this.findPlayableHint();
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
    this.shufflesLeft -= 1;
    shuffleBoard(this.board, this.specials);
    this.audio.playShuffle();
    this.renderBoard({ dropIn: true });
    this.saveProgress();
    this.updateUi();
  }

  private returnToPlay() {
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
    if (this.timer) this.timer.paused = true;
    this.saveProgress();
    this.audio.stopMusic();
    if (!silent) this.audio.playSelect();
    this.dispatchOverlay({
      mode: "pause",
      title: "休息一下",
      text: `時間停在 ${formatTime(this.timeLeft)}，準備好再繼續。`,
      button: "繼續玩"
    });
    this.updateUi();
  }

  private resumeGame() {
    if (this.state !== "paused") {
      return;
    }
    this.state = "playing";
    this.hideOverlay();
    this.startTimer();
    void this.audio.unlock();
    this.audio.startMusic();
    this.audio.playLevelStart();
    this.updateUi();
  }

  private completeLevel() {
    this.state = "over";
    this.clearTimer();
    this.audio.stopMusic();
    this.audio.playLevelClear();
    this.updateBest(true);
    saveRun({ level: this.level + 1, totalAtLevelStart: this.totalScore });
    this.dispatchOverlay({
      mode: "level",
      title: "過關！",
      text: `第 ${this.level + 1} 關目標 ${formatNumber(targetForLevel(this.level + 1))} 分`,
      button: "下一關"
    });
    this.updateUi();
  }

  private gameOver() {
    this.state = "over";
    this.clearTimer();
    this.audio.stopMusic();
    this.audio.playGameOver();
    this.updateBest(true);
    saveRun({ level: this.level, totalAtLevelStart: this.totalAtLevelStart });
    this.dispatchOverlay({
      mode: "gameover",
      title: this.levelScore >= this.target * 0.7 ? "差一點！" : "時間到！",
      text: `再 ${formatNumber(this.target - this.levelScore)} 分就過第 ${this.level} 關`,
      button: "再試一次",
      canRestart: this.level > 1
    });
    this.updateUi();
  }

  /** Leaves a paused or finished round; its progress is already saved, so the menu offers to continue it. */
  private goHome() {
    if (this.state !== "paused" && this.state !== "over") {
      return;
    }
    this.state = "menu";
    this.clearTimer();
    this.audio.playSelect();
    this.showMenu();
  }

  private showMenu() {
    const run = loadRun();
    const canContinue = isWorthContinuing(run);
    this.dispatchOverlay({
      mode: "menu",
      title: "寶石方塊",
      text: "滑動寶石，三顆排成一線就消除",
      button: canContinue ? `繼續第 ${run.level} 關` : "開始遊戲",
      canContinue,
      canRestart: canContinue
    });
    this.updateUi();
  }

  private startTimer() {
    // Resume the same event so repeated pauses cannot discard partial seconds.
    if (this.timer) {
      this.timer.paused = false;
      return;
    }
    this.timer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.state !== "playing") {
          return;
        }
        this.timeLeft -= 1;
        this.updateUi();
        if (this.timeLeft <= 0) {
          this.gameOver();
        }
      }
    });
  }

  private clearTimer() {
    this.timer?.remove(false);
    this.timer = undefined;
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

  private updateUi(extra: { combo?: number; gained?: number; specialNotice?: string; swapNotice?: string } = {}) {
    window.dispatchEvent(
      new CustomEvent("gem-ui", {
        detail: {
          level: this.level,
          totalScore: this.totalScore,
          levelScore: this.levelScore,
          target: this.target,
          timeLeft: this.timeLeft,
          shufflesLeft: this.shufflesLeft,
          bestScore: this.bestScore,
          bestLevel: this.bestLevel,
          audioEnabled: this.audio.enabled,
          state: this.state,
          progress: Math.min(1, this.levelScore / this.target),
          ...extra
        }
      })
    );
  }

  private dispatchOverlay(detail: OverlayState) {
    const summary = detail.mode === "menu" ? undefined : {
      levelScore: this.levelScore,
      totalScore: this.totalScore,
      highestCombo: this.highestCombo,
      bestScore: this.bestScore,
      bestLevel: this.bestLevel,
      newBest: this.totalScore > this.bestAtLevelStart
    };
    window.dispatchEvent(new CustomEvent("gem-overlay", { detail: { ...detail, summary } }));
  }

  private hideOverlay() {
    window.dispatchEvent(new CustomEvent("gem-overlay-hide"));
  }

  private loadBest() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as { bestScore?: number; bestLevel?: number };
      this.bestScore = Number(parsed.bestScore ?? 0);
      this.bestLevel = Number(parsed.bestLevel ?? 1);
    } catch {
      this.bestScore = 0;
      this.bestLevel = 1;
    }
  }

  private updateBest(includeLevel: boolean) {
    this.bestScore = Math.max(this.bestScore, this.totalScore);
    if (includeLevel) {
      this.bestLevel = Math.max(this.bestLevel, this.level);
    }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ bestScore: this.bestScore, bestLevel: this.bestLevel }));
    } catch {
      // Local storage can be unavailable in private contexts; gameplay continues without persistence.
    }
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
