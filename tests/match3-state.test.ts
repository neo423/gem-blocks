import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Use Phaser's real clock without booting its DOM/WebGL renderer in Node.
const require = createRequire(import.meta.url);
const Clock = require("phaser/src/time/Clock.js");
vi.mock("phaser", () => ({ default: {
  Scene: class { sys = { events: new EventEmitter() }; },
  AUTO: 0, Scale: { FIT: 0, CENTER_BOTH: 0 }
} }));
import { Match3Scene } from "../src/game/match3/Match3Scene";
import { createEmptySpecialBoard, skinTierForLevel } from "../src/game/match3/logic";
import { SPECIAL_BOMB, SPECIAL_ROW, SPECIAL_COLUMN, SPECIAL_ULTIMATE } from "../src/game/match3/balance";

function makeScene() {
  const scene = new Match3Scene() as any;
  scene.time = new Clock(scene);
  scene.textures = { exists: () => true, getBase64: () => "data:image/png;base64,test" };
  scene.audio = {
    enabled: false, unlock: async () => {}, startMusic() {}, stopMusic() {},
    playSelect() {}, playLevelStart() {}, playShuffle() {}, playHint() {}, playLevelClear() {}, playGameOver() {},
    playBlast() {}, playSpecialCreated() {}
  };
  scene.renderBoard = vi.fn();
  scene.startSparkles = vi.fn();
  scene.state = "playing";
  return scene;
}

function advance(scene: any, ms: number) {
  scene.time.preUpdate();
  scene.time.update(scene.time.now + ms, ms);
}

describe("match-3 state transitions", () => {
  beforeEach(() => vi.stubGlobal("window", new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  test("repeated pauses preserve fractional seconds of active play", () => {
    const scene = makeScene();
    scene.startTimer();
    for (let i = 0; i < 10; i++) {
      advance(scene, 300);
      scene.pauseGame();
      advance(scene, 5000);
      scene.resumeGame();
    }
    expect(scene.timeLeft).toBe(147);
  });

  test.each([1, 4])("level %i immediately publishes playable UI state", (level) => {
    const scene = makeScene();
    scene.state = level === 1 ? "menu" : "over";
    const states: any[] = [];
    window.addEventListener("gem-ui", (event) => states.push((event as CustomEvent).detail));
    scene.resetLevel(level, true);
    expect(states.at(-1)).toMatchObject({ state: "playing", level, shufflesLeft: 3 });
  });

  describe("when the page goes to the background", () => {
    const hidePage = (scene: any) => {
      vi.stubGlobal("document", { hidden: true });
      scene.visibilityHandler();
    };

    test("an idle round pauses, stops the clock and silences music", () => {
      const scene = makeScene();
      scene.audio.stopMusic = vi.fn();
      scene.audio.playSelect = vi.fn();
      scene.startTimer();
      hidePage(scene);
      advance(scene, 5000);
      expect(scene.state).toBe("paused");
      expect(scene.timeLeft).toBe(150);
      expect(scene.audio.stopMusic).toHaveBeenCalled();
      expect(scene.audio.playSelect).not.toHaveBeenCalled();
      scene.resumeGame();
      expect(scene.state).toBe("playing");
    });

    test("a running cascade settles before the round pauses", () => {
      const scene = makeScene();
      scene.audio.stopMusic = vi.fn();
      scene.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
      scene.specials = createEmptySpecialBoard();
      scene.specials[4][3] = SPECIAL_ROW;
      scene.state = "busy";
      hidePage(scene);
      expect(scene.state).toBe("busy");
      expect(scene.audio.stopMusic).toHaveBeenCalled();
      scene.resolveBoard(2);
      expect(scene.state).toBe("paused");
      scene.resumeGame();
      scene.state = "busy";
      scene.resolveBoard(2);
      expect(scene.state).toBe("playing");
    });

    test.each(["menu", "over"])("the %s screen is left alone", (state) => {
      const scene = makeScene();
      scene.state = state;
      hidePage(scene);
      expect(scene.state).toBe(state);
    });
  });

  test("retrying keeps the level and rolls the score back to where the level began", () => {
    const scene = makeScene();
    scene.totalScore = 5000;
    scene.resetLevel(4, true);
    scene.levelScore = 700;
    scene.totalScore = 5700;
    scene.shufflesLeft = 0;
    let overlay: any;
    window.addEventListener("gem-overlay", event => { overlay = (event as CustomEvent).detail; });
    scene.gameOver();
    expect(overlay).toMatchObject({ title: "時間到！", button: "再試一次", canRestart: true });
    scene.handleUiAction("retry");
    expect(scene).toMatchObject({ level: 4, levelScore: 0, totalScore: 5000, shufflesLeft: 3, state: "playing" });
    scene.gameOver();
    scene.handleUiAction("restart");
    expect(scene).toMatchObject({ level: 1, totalScore: 0 });
    scene.gameOver();
    expect(overlay).toMatchObject({ button: "再試一次", canRestart: false });
  });

  describe("saved progress", () => {
    beforeEach(() => {
      const store = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value)
      });
    });
    const reopen = () => {
      const scene = makeScene();
      scene.state = "menu";
      let overlay: any;
      window.addEventListener("gem-overlay", event => { overlay = (event as CustomEvent).detail; });
      scene.showMenu();
      return { scene, overlay };
    };

    test("a round interrupted mid-level continues exactly where it stopped", () => {
      const scene = makeScene();
      scene.totalScore = 5000;
      scene.bestScore = 5200;
      scene.resetLevel(4, true);
      scene.levelScore = 700;
      scene.totalScore = 5700;
      scene.timeLeft = 60;
      scene.shufflePlayerBoard();
      scene.pauseGame(true);

      const { scene: next, overlay } = reopen();
      expect(overlay).toMatchObject({ mode: "menu", button: "繼續第 4 關", canContinue: true, canRestart: true });
      next.handleUiAction("continue");
      expect(next).toMatchObject({
        state: "playing", level: 4, levelScore: 700, totalScore: 5700, totalAtLevelStart: 5000,
        bestAtLevelStart: 5200, timeLeft: 60, shufflesLeft: 2, board: scene.board, specials: scene.specials
      });
      expect(next.refillQueue.preview()).toEqual(scene.refillQueue.preview());
    });

    test("closing the results screen keeps the next level unlocked", () => {
      const scene = makeScene();
      scene.resetLevel(3, true);
      scene.levelScore = scene.totalScore = 2000;
      scene.completeLevel();
      const { scene: next, overlay } = reopen();
      expect(overlay.button).toBe("繼續第 4 關");
      next.handleUiAction("continue");
      expect(next).toMatchObject({ level: 4, levelScore: 0, totalScore: 2000 });
    });

    test("closing after time runs out retries the same level from its start", () => {
      const scene = makeScene();
      scene.totalScore = 3000;
      scene.resetLevel(5, true);
      scene.levelScore = 400;
      scene.totalScore = 3400;
      scene.gameOver();
      const { scene: next } = reopen();
      next.handleUiAction("continue");
      expect(next).toMatchObject({ level: 5, levelScore: 0, totalScore: 3000 });
    });

    test("a first visit and a restarted run both offer a fresh start", () => {
      expect(reopen().overlay).toMatchObject({ button: "開始遊戲", canContinue: false, canRestart: false });
      const scene = makeScene();
      scene.resetLevel(6, true);
      scene.handleUiAction("restart");
      expect(reopen().overlay).toMatchObject({ button: "開始遊戲", canContinue: false });
    });
  });

  test.each([["paused", "pauseGame"], ["over", "gameOver"]])("going home from a %s round offers to continue it", (_name, end) => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value)
    });
    const scene = makeScene();
    scene.totalScore = 3000;
    scene.resetLevel(5, true);
    scene.timeLeft = 80;
    scene[end]();
    let overlay: any;
    window.addEventListener("gem-overlay", event => { overlay = (event as CustomEvent).detail; });
    scene.handleUiAction("home");
    expect(scene.state).toBe("menu");
    expect(overlay).toMatchObject({ mode: "menu", button: "繼續第 5 關" });
    advance(scene, 5000);
    expect(scene.timeLeft).toBe(80);
    scene.handleUiAction("continue");
    expect(scene).toMatchObject({ state: "playing", level: 5, totalScore: 3000, timeLeft: end === "pauseGame" ? 80 : 134 });
  });

  test("going home is ignored while a round is running", () => {
    const scene = makeScene();
    scene.handleUiAction("home");
    expect(scene.state).toBe("playing");
  });

  test("swapping two bombs clears a big square, scores once and announces it", () => {
    const scene = makeScene();
    scene.audio.playSwap = () => {};
    scene.animateSwap = (_a: any, _b: any, done: () => void) => done();
    scene.fireBlast = vi.fn();
    scene.animateRemoval = vi.fn();
    scene.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
    scene.specials = createEmptySpecialBoard();
    scene.specials[4][3] = scene.specials[4][4] = SPECIAL_BOMB;
    let state: any;
    window.addEventListener("gem-ui", event => { state = (event as CustomEvent).detail; });
    scene.trySwap({ row: 4, col: 3 }, { row: 4, col: 4 });
    scene.time.preUpdate();
    advance(scene, 200);
    expect(state).toMatchObject({ gained: 25 * 12, swapNotice: "大爆炸！" });
    expect(scene.fireBlast).toHaveBeenCalledWith({ row: 4, col: 4 }, 2);
    expect(scene.animateRemoval.mock.calls[0][0].size).toBe(25);
  });

  test("a new round resets the timer instead of carrying the previous fraction", () => {
    const scene = makeScene();
    scene.startTimer();
    advance(scene, 900);
    scene.resetLevel(1, true);
    advance(scene, 100);
    expect(scene.timeLeft).toBe(150);
    advance(scene, 900);
    expect(scene.timeLeft).toBe(149);
  });

  test.each([SPECIAL_ROW, SPECIAL_COLUMN, SPECIAL_BOMB])("a lone tappable gem (%i) prevents automatic shuffling", (special) => {
    const scene = makeScene();
    scene.board = Array.from({ length: 10 }, (_, row) =>
      Array.from({ length: 8 }, (_, col) => (row + col) % 6));
    scene.specials = createEmptySpecialBoard();
    scene.specials[4][3] = special;
    const before = scene.board.map((row: number[]) => [...row]);
    expect(scene.findPlayableHint()).toEqual([{ row: 4, col: 3 }]);
    scene.resolveBoard(1);
    expect(scene.board).toEqual(before);
    expect(scene.specials[4][3]).toBe(special);
    expect(scene.state).toBe("playing");
  });

  test("ultimate gems still produce a two-cell swap hint", () => {
    const scene = makeScene();
    scene.specials[9][7] = SPECIAL_ULTIMATE;
    scene.board[9][7] = 6;
    expect(scene.findPlayableHint()).toEqual([{ row: 9, col: 7 }, { row: 9, col: 6 }]);
  });

  test("a tap hint clears a previous selection so the tap detonates instead of swapping", () => {
    const scene = makeScene();
    scene.selected = { row: 4, col: 2 };
    scene.specials[4][3] = SPECIAL_ROW;
    scene.showHint();
    expect(scene.selected).toBeUndefined();
  });

  test.each([
    [1, "gem-atlas"], [4, "gem-atlas"], [7, "gem-atlas"], [11, "gem-atlas"]
  ])("level %i preserves the detailed gem artwork across tier changes", (level, textureKey) => {
    const scene = makeScene();
    scene.tier = skinTierForLevel(level as number);
    scene.textures.get = () => ({ has: () => true });
    // Replace only rendering objects; execute the real texture selection path.
    scene.add = {
      circle: () => ({}),
      image: (_x: number, _y: number, key: string) => ({
        texture: { key }, setOrigin() { return this; }, setDisplaySize() { return this; },
        setTint() { return this; }, setAlpha() { return this; }
      }),
      container: () => ({
        list: [] as any[], setSize() {}, setDepth() {}, setData() {},
        add(children: any[]) { this.list.push(...children); }
      })
    };
    const gem = scene.createGem({ row: 0, col: 0 }, 0);
    expect(gem.list[1].texture.key).toBe(textureKey);
  });

  test("results retain the highest cascade and recognize records already saved during play", () => {
    const scene = makeScene();
    scene.bestScore = 100;
    scene.resetLevel(1, true);
    scene.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
    scene.board[0].splice(0, 3, 0, 0, 0);
    scene.animateRemoval = () => {};
    scene.resolveBoard(3); // 3 gems at x3 = 68 points.
    scene.resolveBoard(2); // 3 gems at x2 = 52 points.
    let result: any;
    window.addEventListener("gem-overlay", event => { result = (event as CustomEvent).detail; });
    scene.completeLevel();
    expect(result.summary).toMatchObject({ levelScore: 120, totalScore: 120, highestCombo: 3, newBest: true, bestScore: 120 });
    scene.resetLevel(2, true);
    scene.pauseGame();
    expect(result.summary).toMatchObject({ levelScore: 0, totalScore: 120, highestCombo: 0, newBest: false });
  });

  test.each([[4, "橫排"], [5, "同色"]])("a %i-run announces how to use its new special", (length, word) => {
    const scene = makeScene();
    scene.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
    scene.board[0].fill(0, 0, length as number);
    scene.animateRemoval = () => {};
    scene.createGem = () => {};
    scene.pulseCell = () => {};
    let state: any;
    window.addEventListener("gem-ui", event => { state = (event as CustomEvent).detail; });
    scene.resolveBoard(1);
    expect(state.specialNotice).toContain(word);
  });

  test("crossing lines announce the bomb they create", () => {
    const scene = makeScene();
    scene.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 5));
    [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]].forEach(([r, c]) => { scene.board[r][c] = 5; });
    scene.animateRemoval = scene.createGem = scene.pulseCell = () => {};
    let state: any;
    window.addEventListener("gem-ui", event => { state = (event as CustomEvent).detail; });
    scene.resolveBoard(1);
    expect(state.specialNotice).toContain("炸彈");
    expect(scene.specials[0][0]).toBe(SPECIAL_BOMB);
  });

  test("the tall white gem leaves room between neighboring cells without distortion", () => {
    const scene = makeScene();
    scene.textures.get = () => ({ has: () => true });
    scene.add = {
      circle: () => ({}),
      image: () => ({ width: 0, height: 0, setOrigin() {}, setTint() { return this; }, setAlpha() { return this; },
        setDisplaySize(w: number, h: number) { this.width = w; this.height = h; return this; } }),
      container: () => ({ list: [] as any[], setSize() {}, setDepth() {}, setData() {},
        add(children: any[]) { this.list.push(...children); } })
    };
    const image = scene.createGem({ row: 0, col: 0 }, 5).list[1];
    // Original atlas alpha bounds: 354px tall in a 418px tile; cell is 56px.
    expect(image.height * 354 / 418).toBeLessThanOrEqual(52);
    expect(image.width).toBe(image.height);
  });
});
