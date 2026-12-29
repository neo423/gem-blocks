import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const require = createRequire(import.meta.url);
const Clock = require("phaser/src/time/Clock.js");
vi.mock("phaser", () => ({ default: {
  Scene: class { sys = { events: new EventEmitter() }; },
  AUTO: 0, Scale: { FIT: 0, CENTER_BOTH: 0 }, Scenes: { Events: { SHUTDOWN: "shutdown" } }
} }));
import { Match3Scene } from "../src/game/match3/Match3Scene";
import { createEmptySpecialBoard } from "../src/game/match3/logic";
import { SPECIAL_BOMB, SPECIAL_ROW, SPECIAL_ULTIMATE } from "../src/game/match3/balance";
import { dailyLevel, dayNumber } from "../src/game/match3/daily";

/** A home screen with animations skipped, so every clear settles at once. */
function openHome() {
  const scene = new Match3Scene() as any;
  scene.time = new Clock(scene);
  scene.textures = { exists: () => true, getBase64: () => "data:image/png;base64,test", remove: vi.fn() };
  scene.boardImage = { texture: { key: "__DEFAULT" }, setTexture: vi.fn((key: string) => { scene.boardImage.texture = { key }; return scene.boardImage; }), setDisplaySize: vi.fn() };
  scene.audio = new Proxy({ enabled: false, unlock: async () => {} }, { get: (target: any, key) => target[key] ??= vi.fn() });
  scene.renderBoard = vi.fn();
  scene.startSparkles = vi.fn();
  scene.animateSwap = (_a: any, _b: any, done: () => void) => done();
  scene.animateRemoval = (_set: any, _fx: any, _combo: number, done: () => void) => done();
  scene.animateGravity = (_plan: any, done: () => void) => done();
  scene.createGem = scene.pulseCell = scene.fireBeam = scene.fireBlast = scene.animateColorLightning = () => {};
  const overlays: any[] = [];
  const states: any[] = [];
  window.addEventListener("gem-overlay", (event) => overlays.push((event as CustomEvent).detail));
  window.addEventListener("gem-ui", (event) => states.push((event as CustomEvent).detail));
  scene.showMenu();
  return { scene, overlays, states, note: (mode: string) => overlays.at(-1).notes[mode] };
}
const plainBoard = () => Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
const press = (scene: any, overlay: any) => scene.handleUiAction(overlay.action, overlay.level, overlay.game);
const wait = (scene: any, seconds: number) => { for (let i = 0; i < seconds * 8; i += 1) scene.update(0, 125); };
function runClock(scene: any) {
  for (let i = 0; i < 200 && scene.state === "busy"; i += 1) {
    scene.time.preUpdate();
    scene.time.update(scene.time.now + 200, 200);
  }
}

describe("extra modes", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value)
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("the home screen describes every mode and still leads to the adventure", () => {
    const { overlays } = openHome();
    expect(overlays.at(-1)).toMatchObject({
      game: "adventure", button: "開始冒險", notes: { rush: "90 秒，搶高分", daily: "今天還沒過關", relax: "不計時，慢慢來" }
    });
  });

  describe("timed game", () => {
    const startRush = () => {
      const home = openHome();
      home.scene.handleUiAction("open", undefined, "rush");
      expect(home.overlays.at(-1)).toMatchObject({ game: "rush", mode: "goal", action: "play", best: 0 });
      expect(home.scene.state).toBe("menu");
      press(home.scene, home.overlays.at(-1));
      home.scene.board = plainBoard();
      home.scene.specials = createEmptySpecialBoard();
      return home;
    };

    test("counts down from 90 seconds, stops while paused and ends by itself", () => {
      const { scene, overlays, states } = startRush();
      expect(states.at(-1)).toMatchObject({ game: "rush", state: "playing", timeLeft: 90, goals: [] });
      wait(scene, 30);
      expect(states.at(-1).timeLeft).toBe(60);
      scene.pauseGame();
      expect(overlays.at(-1)).toMatchObject({ mode: "pause", text: "還有 60 秒，準備好再繼續。" });
      wait(scene, 20);
      scene.resumeGame();
      scene.score = 4200;
      wait(scene, 55);
      expect(scene.audio.playTick).toHaveBeenCalledTimes(1);
      wait(scene, 6);
      expect(scene.audio.playTick).toHaveBeenCalledTimes(5);
      expect(scene.state).toBe("over");
      expect(overlays.at(-1)).toMatchObject({ title: "時間到！", action: "play", result: { score: 4200, newBest: false } });
      expect(overlays.at(-1).result.stars).toBeUndefined();
    });

    test("every special set off adds three seconds, never beyond the starting time", () => {
      const { scene, states } = startRush();
      wait(scene, 40);
      scene.specials[4][3] = SPECIAL_BOMB;
      scene.specials[4][4] = SPECIAL_ROW;
      scene.refillQueue = { next: () => 0, preview: () => [0] };
      scene.settleAfterRemoval = vi.fn();
      scene.handleTap({ row: 4, col: 3 });
      expect(scene.timeLeft).toBeCloseTo(56);
      expect(states.at(-1)).toMatchObject({ timeBonus: 6, timeLeft: 56 });
      scene.timeLeft = 89;
      scene.specials[9][0] = SPECIAL_BOMB;
      scene.state = "playing";
      scene.handleTap({ row: 9, col: 0 });
      expect(scene.timeLeft).toBe(90);
    });

    test("a color storm counts the two swapped gems, not the ones it turns into bolts", () => {
      const { scene } = startRush();
      wait(scene, 40);
      scene.board[4][3] = 6;
      scene.specials[4][3] = SPECIAL_ULTIMATE;
      scene.specials[4][4] = SPECIAL_ROW;
      scene.time.delayedCall = vi.fn();
      scene.trySwap({ row: 4, col: 3 }, { row: 4, col: 4 });
      expect(scene.timeLeft).toBeCloseTo(56);
    });

    test("time running out mid-cascade waits for the board, and a last blast can save the round", () => {
      const { scene } = startRush();
      scene.state = "busy";
      wait(scene, 91);
      expect(scene).toMatchObject({ state: "busy", timeLeft: 0 });
      scene.timeLeft = 3;
      scene.resolveBoard(2);
      expect(scene.state).toBe("playing");
      scene.state = "busy";
      wait(scene, 4);
      scene.resolveBoard(2);
      expect(scene.state).toBe("over");
    });

    test("a useless swap at the last moment ends the game instead of saving an empty clock", () => {
      const { scene } = startRush();
      scene.trySwap({ row: 0, col: 0 }, { row: 0, col: 1 });
      scene.timeLeft = 0;
      runClock(scene);
      expect(scene.state).toBe("over");
    });

    test("remembers the best score and can be continued after closing the game", () => {
      const first = startRush();
      first.scene.score = 5000;
      wait(first.scene, 91);
      press(first.scene, first.overlays.at(-1));
      first.scene.score = 5600;
      wait(first.scene, 91);
      expect(first.overlays.at(-1)).toMatchObject({ text: "多了 600 分，太厲害了！", result: { newBest: true } });
      press(first.scene, first.overlays.at(-1));
      wait(first.scene, 48);
      first.scene.score = 700;
      first.scene.pauseGame(true);

      const next = openHome();
      expect(next.note("rush")).toBe("還剩 42 秒");
      next.scene.handleUiAction("open", undefined, "rush");
      expect(next.scene).toMatchObject({ state: "playing", gameMode: "rush", score: 700, board: first.scene.board });
      wait(next.scene, 43);
      expect(next.overlays.at(-1).text).toBe("最高 5,600 分，再衝一次！");
      next.scene.handleUiAction("home");
      expect(next.note("rush")).toBe("最高 5,600");
    });
  });

  describe("daily puzzle", () => {
    const setDate = (day: number, hour = 12) => vi.setSystemTime(new Date(2026, 11, day, hour));
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      setDate(27);
    });
    const startDaily = () => {
      const home = openHome();
      home.scene.handleUiAction("open", undefined, "daily");
      press(home.scene, home.overlays.at(-1));
      return home;
    };
    const win = (scene: any, score = 2000) => {
      scene.score = score;
      scene.movesLeft = 0;
      scene.completeLevel();
    };

    test("everyone gets the same board and the same gems to come", () => {
      const [a, b] = [startDaily().scene, startDaily().scene];
      expect(a.board).toEqual(b.board);
      const gems = (scene: any) => Array.from({ length: 200 }, () => scene.refillQueue.next());
      expect(gems(a)).toEqual(gems(b));
    });

    test("introduces today's goals and limits the moves", () => {
      const { scene, overlays, states } = startDaily();
      const { goals, moves } = dailyLevel(dayNumber());
      const card = overlays.at(-1);
      expect(card).toMatchObject({ mode: "goal", title: "每日一題" });
      expect(card.text).toContain(`12 月 27 日，用 ${moves} 步`);
      expect(states.at(-1)).toMatchObject({ game: "daily", movesLeft: moves, goals: goals.map((goal) => ({ goal, left: goal.count })) });
      scene.gameOver();
      expect(overlays.at(-1)).toMatchObject({ game: "daily", mode: "gameover", action: "play" });
    });

    test("a closed puzzle continues with the same gems, but not on the next day", () => {
      const { scene } = startDaily();
      scene.refillQueue.next();
      scene.pauseGame(true);
      const { scene: next, note } = openHome();
      expect(note("daily")).toBe(`還剩 ${scene.movesLeft} 步`);
      next.handleUiAction("open", undefined, "daily");
      expect(next.board).toEqual(scene.board);
      const gems = (from: any) => Array.from({ length: 50 }, () => from.refillQueue.next());
      expect(gems(next)).toEqual(gems(scene));

      setDate(28);
      const tomorrow = openHome();
      expect(tomorrow.note("daily")).toBe("今天還沒過關");
      tomorrow.scene.handleUiAction("open", undefined, "daily");
      expect(tomorrow.overlays.at(-1).text).toContain("12 月 28 日");
    });

    test("clearing it leaves the adventure alone and builds a streak", () => {
      const { scene, overlays, note } = startDaily();
      win(scene, 9000);
      expect(overlays.at(-1)).toMatchObject({ mode: "level", action: "home", text: "三顆星，明天再來！", result: { stars: 3 } });
      expect(scene.adventure).toMatchObject({ unlocked: 1 });
      expect(scene.adventure.stars[0]).toBe(0);
      press(scene, overlays.at(-1));
      expect(note("daily")).toBe("拿到 3 顆星");
      setDate(28);
      const second = startDaily();
      win(second.scene);
      expect(second.overlays.at(-1).text).toBe("連續 2 天完成，明天再來！");
      expect(second.scene.records.daily).toMatchObject({ day: dayNumber(), streak: 2 });
    });

    test("a puzzle finished just after midnight still counts for the day it belongs to", () => {
      setDate(27, 23);
      const { scene } = startDaily();
      const day = dayNumber();
      setDate(28, 0);
      win(scene);
      expect(scene.records.daily.day).toBe(day);
      scene.handleUiAction("play");
      expect(scene.day).toBe(day);
    });
  });

  describe("relaxed game", () => {
    const startRelax = () => {
      const home = openHome();
      home.scene.handleUiAction("open", undefined, "relax");
      return home;
    };

    test("starts at once and never ends or runs out of shuffles", () => {
      const { scene, states, overlays } = startRelax();
      expect(states.at(-1)).toMatchObject({ game: "relax", state: "playing", goals: [] });
      for (let i = 0; i < 5; i += 1) scene.handleUiAction("shuffle");
      scene.board = plainBoard();
      scene.specials = createEmptySpecialBoard();
      scene.specials[4][3] = SPECIAL_BOMB;
      scene.handleTap({ row: 4, col: 3 });
      wait(scene, 300);
      runClock(scene);
      expect(scene).toMatchObject({ state: "playing", shufflesLeft: 3 });
      expect(overlays.filter(({ mode }) => mode !== "menu")).toEqual([]);
    });

    test("keeps its score and board next to an unfinished adventure level", () => {
      const { scene, overlays, note } = startRelax();
      scene.score = 12300;
      scene.pauseGame();
      expect(overlays.at(-1)).toMatchObject({ game: "relax", mode: "pause", text: "慢慢來，休息好再繼續。" });
      scene.handleUiAction("home");
      expect(note("relax")).toBe("12,300 分");
      scene.handleUiAction("play", 1, "adventure");
      scene.pauseGame();
      scene.handleUiAction("home");
      expect(overlays.at(-1)).toMatchObject({ button: "繼續第 1 關", action: "continue", game: "adventure" });
      scene.handleUiAction("open", undefined, "relax");
      expect(scene.score).toBe(12300);
    });
  });

  test("a mode cannot be opened over a running round", () => {
    const { scene } = openHome();
    scene.handleUiAction("play", 1, "adventure");
    scene.handleUiAction("open", undefined, "relax");
    expect(scene.gameMode).toBe("adventure");
  });
});
