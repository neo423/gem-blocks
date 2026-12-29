import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Use Phaser's real clock without booting its DOM/WebGL renderer in Node.
const require = createRequire(import.meta.url);
const Clock = require("phaser/src/time/Clock.js");
vi.mock("phaser", () => ({ default: {
  Scene: class { sys = { events: new EventEmitter() }; },
  AUTO: 0, Scale: { FIT: 0, CENTER_BOTH: 0 }, Scenes: { Events: { SHUTDOWN: "shutdown" } }
} }));
import { Match3Scene } from "../src/game/match3/Match3Scene";
import { createEmptyCoverBoard, createEmptySpecialBoard, skinTierForLevel } from "../src/game/match3/logic";
import { LEVELS } from "../src/game/match3/levels";
import { SPECIAL_BOMB, SPECIAL_ROW, SPECIAL_COLUMN, SPECIAL_ULTIMATE } from "../src/game/match3/balance";

function makeScene() {
  const scene = new Match3Scene() as any;
  scene.time = new Clock(scene);
  scene.textures = { exists: () => true, getBase64: () => "data:image/png;base64,test", remove: vi.fn() };
  scene.boardImage = { texture: { key: "__DEFAULT" }, setTexture: vi.fn((key: string) => { scene.boardImage.texture = { key }; return scene.boardImage; }), setDisplaySize: vi.fn() };
  scene.audio = {
    enabled: false, unlock: async () => {}, startMusic() {}, stopMusic() {},
    playSelect() {}, playLevelStart() {}, playShuffle() {}, playHint() {}, playLevelClear() {}, playGameOver() {},
    playBlast() {}, playSpecialCreated() {}, playSwap() {}, playInvalid() {}, playClear() {}, playCoverBreak() {}, playVineGrow() {}, playSkill() {}, playSkillReady() {}
  };
  scene.renderBoard = vi.fn();
  scene.startSparkles = vi.fn();
  scene.state = "playing";
  return scene;
}

/** A settled board with no line of three anywhere. */
const plainBoard = (colors = 6) => Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % colors));

/** Skips animation: every clear settles at once. */
function skipAnimations(scene: any) {
  scene.animateSwap = (_a: any, _b: any, done: () => void) => done();
  scene.animateRemoval = (_set: any, _fx: any, _combo: number, done: () => void) => done();
  scene.animateGravity = (_plan: any, done: () => void) => done();
  scene.createGem = scene.pulseCell = scene.fireBeam = scene.fireBlast = scene.animateColorLightning = () => {};
}

function runClock(scene: any) {
  for (let i = 0; i < 200 && scene.state === "busy"; i += 1) advance(scene, 200);
}

function listen(name: string) {
  const events: any[] = [];
  window.addEventListener(name, (event) => events.push((event as CustomEvent).detail));
  return events;
}

function advance(scene: any, ms: number) {
  scene.time.preUpdate();
  scene.time.update(scene.time.now + ms, ms);
}

describe("match-3 state transitions", () => {
  beforeEach(() => vi.stubGlobal("window", new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  test.each([1, 8, 20, 47, 60])("level %i immediately publishes its moves and goals", (level) => {
    const scene = makeScene();
    scene.state = "menu";
    scene.adventure.unlocked = 60;
    const states = listen("gem-ui");
    scene.handleUiAction("play", level);
    const { moves, goals } = LEVELS[level - 1];
    expect(states.at(-1)).toMatchObject({ state: "playing", level, movesLeft: moves, shufflesLeft: 3, score: 0 });
    expect(states.at(-1).goals).toEqual(goals.map((goal) => ({ goal, left: goal.count })));
  });

  test("the first screen already reports the sound setting", () => {
    const scene = makeScene();
    vi.stubGlobal("document", new EventTarget());
    ["createGemAtlasFrames", "bakeTextures", "createBoardInputZone"].forEach((step) => { scene[step] = () => {}; });
    scene.cameras = { main: { setBackgroundColor() {}, setOrigin() { return this; }, setZoom() {} } };
    const picture: any = { texture: { key: "__DEFAULT" }, setOrigin: () => picture, setTexture: () => picture, setDisplaySize: () => picture };
    scene.add = { image: () => picture };
    scene.events = { once() {} };
    scene.state = "menu";
    const states = listen("gem-ui");
    scene.create();
    expect(states.at(-1)).toMatchObject({ audioEnabled: false, state: "menu" });
  });

  test("the board changes its frame with the region and drops the old one", () => {
    const scene = makeScene();
    scene.adventure.unlocked = 60;
    const frames = [20, 21, 22, 34, 47].map((level) => {
      scene.state = "menu";
      scene.handleUiAction("play", level);
      return scene.boardImage.texture.key;
    });
    expect(frames).toEqual(["board-garden", "board-cave", "board-cave", "board-desert", "board-forest"]);
    expect(scene.textures.remove.mock.calls.flat()).toEqual(["board-garden", "board-cave", "board-desert"]);
  });

  test("locked and unknown levels cannot be opened", () => {
    const scene = makeScene();
    scene.state = "menu";
    const overlays = listen("gem-overlay");
    [2, 0, 21].forEach((level) => {
      scene.handleUiAction("play", level);
      scene.handleUiAction("goal", level);
    });
    expect(scene.state).toBe("menu");
    expect(overlays).toEqual([]);
  });

  describe("when the page goes to the background", () => {
    const hidePage = (scene: any) => {
      vi.stubGlobal("document", { hidden: true });
      scene.visibilityHandler();
    };

    test("an idle round pauses and silences music", () => {
      const scene = makeScene();
      scene.audio.stopMusic = vi.fn();
      scene.audio.playSelect = vi.fn();
      hidePage(scene);
      expect(scene.state).toBe("paused");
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

  describe("moves", () => {
    const readyScene = () => {
      const scene = makeScene();
      skipAnimations(scene);
      scene.board = plainBoard();
      scene.specials = createEmptySpecialBoard();
      return scene;
    };

    test("a swap that lines up costs one move, a useless swap costs none", () => {
      const scene = readyScene();
      scene.trySwap({ row: 0, col: 0 }, { row: 0, col: 1 });
      runClock(scene);
      expect(scene).toMatchObject({ state: "playing", movesLeft: 20, score: 0 });

      scene.board[0].splice(0, 4, 5, 5, 4, 5);
      scene.board[1][2] = 1;
      scene.trySwap({ row: 0, col: 2 }, { row: 0, col: 3 });
      runClock(scene);
      expect(scene.movesLeft).toBe(19);
      expect(scene.score).toBeGreaterThan(0);
    });

    test("tapping a special gem costs one move however long the chain is", () => {
      const scene = readyScene();
      scene.specials[4][3] = SPECIAL_BOMB;
      scene.handleTap({ row: 4, col: 3 });
      runClock(scene);
      expect(scene.movesLeft).toBe(19);
    });

    test("the last move ends the level only after everything has settled", () => {
      const scene = readyScene();
      const overlays = listen("gem-overlay");
      scene.movesLeft = 1;
      scene.goalsLeft = [15];
      scene.specials[4][3] = SPECIAL_BOMB;
      scene.board = plainBoard().map((row) => row.map((gem) => (gem === 0 ? 5 : gem))) as any;
      scene.animateRemoval = (_s: any, _f: any, _c: number, done: () => void) => {
        expect(overlays).toEqual([]);
        done();
      };
      scene.refillQueue = { next: () => 0, preview: () => [0] };
      scene.findPlayableHint = () => [{ row: 0, col: 0 }];
      scene.resolveBoard = ((original) => function (this: any, combo: number) {
        // The refills are irrelevant here; settle straight after the blast.
        this.board = plainBoard();
        return original.call(this, combo);
      })(scene.resolveBoard);
      scene.handleTap({ row: 4, col: 3 });
      runClock(scene);
      expect(scene.state).toBe("over");
      expect(overlays.at(-1)).toMatchObject({ mode: "gameover", button: "再試一次", action: "play", level: 1 });
    });

    test("reaching the goal on the last move still wins", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      scene.board = plainBoard();
      scene.movesLeft = 0;
      scene.goalsLeft = [0];
      scene.resolveBoard(2);
      expect(overlays.at(-1)).toMatchObject({ mode: "level", result: { note: "最後一步過關！" } });
    });
  });

  describe("ice", () => {
    const frozenScene = () => {
      const scene = makeScene();
      skipAnimations(scene);
      scene.adventure.unlocked = 5;
      scene.handleUiAction("play", 5);
      scene.board = plainBoard();
      scene.specials = createEmptySpecialBoard();
      return scene;
    };

    test("frozen gems refuse to move, explain why and cost nothing", () => {
      const scene = frozenScene();
      const states = listen("gem-ui");
      scene.audio.playInvalid = vi.fn();
      scene.trySwap({ row: 8, col: 2 }, { row: 9, col: 2 });
      scene.handleTap({ row: 9, col: 3 });
      expect(scene.audio.playInvalid).toHaveBeenCalledTimes(2);
      expect(scene).toMatchObject({ state: "playing", movesLeft: LEVELS[4].moves, selected: undefined });
      expect(states.at(-1).specialNotice).toContain("冰");
    });

    test("a blast beside the ice breaks it, leaves the gems and counts toward the goal", () => {
      const scene = frozenScene();
      scene.audio.playCoverBreak = vi.fn();
      const [frozenGem] = [scene.board[9][3]];
      scene.specials[7][3] = SPECIAL_BOMB; // Clears rows 6-8, columns 2-4, right above the ice.
      let removed: Set<number> | undefined;
      scene.animateRemoval = (set: Set<number>) => { removed ??= new Set(set); };
      scene.handleTap({ row: 7, col: 3 });
      expect(removed!.size).toBe(9);
      expect(scene.board[9][3]).toBe(frozenGem);
      expect(scene.covers[9]).toEqual([0, 0, 0, 0, 0, 1, 0, 0]);
      expect(scene.goalsLeft).toEqual([1]);
      expect(scene.score).toBe(12 * 12); // Nine gems and three blocks of ice.
      expect(scene.audio.playCoverBreak).toHaveBeenCalledTimes(1);
    });
  });

  describe("chains, crates and vines", () => {
    const sceneAt = (level: number) => {
      const scene = makeScene();
      skipAnimations(scene);
      scene.adventure.unlocked = 60;
      scene.handleUiAction("play", level);
      scene.board = plainBoard();
      scene.specials = createEmptySpecialBoard();
      scene.covers = createEmptyCoverBoard();
      scene.refillQueue = { next: () => 0, preview: () => [0] };
      return scene;
    };

    test("each cover explains why its gem will not move", () => {
      const scene = sceneAt(47);
      const states = listen("gem-ui");
      [[1, "冰"], [2, "鎖"], [3, "木箱"], [4, "木箱"], [5, "藤蔓"]].forEach(([cover, word]) => {
        scene.covers[5][5] = cover;
        scene.handleTap({ row: 5, col: 5 });
        expect(states.at(-1).specialNotice).toContain(word);
      });
    });

    test("vines grow after a move that missed them, and the goal grows along", () => {
      const scene = sceneAt(47);
      const vineGoal = LEVELS[46].goals.findIndex(({ kind }) => kind === "vine");
      const { count } = LEVELS[46].goals[vineGoal];
      const states = listen("gem-ui");
      scene.covers[0][0] = 5;
      scene.vinesDue = true;
      scene.resolveBoard(2);
      expect(scene.covers.flat().filter((cover: number) => cover === 5)).toHaveLength(2);
      expect(scene.goalsLeft[vineGoal]).toBe(count + 1);
      expect(states.some(({ specialNotice }) => specialNotice?.includes("藤蔓變多了"))).toBe(true);
      expect(scene.state).toBe("playing");
      scene.resolveBoard(2); // Nothing was played since: a skill or a shuffle never makes vines grow.
      expect(scene.goalsLeft[vineGoal]).toBe(count + 1);
    });

    test("clearing a vine stops the others for that move", () => {
      const scene = sceneAt(47);
      scene.covers[5][5] = scene.covers[0][0] = 5;
      scene.vinesDue = true;
      scene.scoreClear(new Set([5 * 8 + 4]), new Set(), 1, {});
      expect(scene.covers[5][5]).toBe(0);
      expect(scene.vinesDue).toBe(false);
    });

    test("a storm leaves no hidden lightning under the covers it opened", () => {
      const scene = sceneAt(21);
      scene.board[0][0] = 6;
      scene.specials[0][0] = SPECIAL_ULTIMATE;
      scene.specials[0][1] = SPECIAL_ROW;
      const color = scene.board[0][1];
      const col = scene.board[7].indexOf(color);
      scene.covers[7][col] = 2;
      let specials: number[][] = [];
      scene.animateRemoval = () => { specials = scene.specials.map((row: number[]) => [...row]); };
      scene.trySwap({ row: 0, col: 0 }, { row: 0, col: 1 });
      runClock(scene);
      expect(scene.covers[7][col]).toBe(0);
      expect(specials[7][col]).toBe(0);
    });
  });

  describe("results", () => {
    test("a win adds the move bonus, awards stars and unlocks the next level", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      scene.score = 1700;
      scene.movesLeft = 5;
      scene.completeLevel();
      expect(scene.adventure).toMatchObject({ unlocked: 2, round: undefined });
      expect(scene.adventure.stars[0]).toBe(2);
      expect(overlays.at(-1)).toMatchObject({
        mode: "level", button: "下一關", action: "goal", level: 2, text: "再多 500 分就有第三顆星",
        result: { score: 2200, stars: 2, newBest: false, note: "剩 5 步，多送你 500 分" }
      });
    });

    test("a worse replay keeps the best stars and score, a better one is a record", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      const finish = (score: number) => {
        scene.handleUiAction("play", 1);
        scene.score = score;
        scene.movesLeft = 0;
        scene.completeLevel();
        return overlays.at(-1);
      };
      finish(2300);
      expect(finish(1800).result).toMatchObject({ stars: 1, newBest: false });
      expect(scene.adventure.stars[0]).toBe(2);
      expect(scene.adventure.scores[0]).toBe(2300);
      expect(finish(2800)).toMatchObject({ text: "三顆星，太厲害了！", result: { stars: 3, newBest: true } });
      expect(scene.adventure.unlocked).toBe(2);
    });

    test("the last level returns to the map instead of a level that does not exist", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      scene.adventure.unlocked = 60;
      scene.handleUiAction("play", 60);
      scene.score = 9000;
      scene.completeLevel();
      expect(overlays.at(-1)).toMatchObject({ button: "回地圖", action: "map", text: "全部過關了，太厲害了！" });
      expect(scene.adventure.unlocked).toBe(60);
    });

    test("a loss says exactly what is missing and offers the same level", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      scene.adventure.unlocked = 8;
      scene.handleUiAction("play", 8);
      scene.goalsLeft = [3, 0];
      scene.gameOver();
      expect(overlays.at(-1)).toMatchObject({ title: "差一點！", text: "步數用完了，只差 3 顆紅寶石", action: "play", level: 8 });
      scene.handleUiAction("play", 8);
      expect(scene).toMatchObject({ state: "playing", level: 8, score: 0, movesLeft: LEVELS[7].moves });
      scene.goalsLeft = [18, 6];
      scene.gameOver();
      expect(overlays.at(-1)).toMatchObject({ title: "再試試看", text: "步數用完了，還差 18 顆紅寶石、6 塊冰" });
    });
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
      const overlays = listen("gem-overlay");
      scene.showMenu();
      return { scene, overlay: overlays.at(-1) };
    };

    test("a round interrupted mid-level continues exactly where it stopped", () => {
      const scene = makeScene();
      scene.adventure.unlocked = 8;
      scene.handleUiAction("play", 8);
      scene.score = 700;
      scene.movesLeft = 11;
      scene.goalsLeft = [9, 4];
      scene.shufflePlayerBoard();
      scene.pauseGame(true);

      const { scene: next, overlay } = reopen();
      expect(overlay).toMatchObject({ mode: "menu", button: "繼續第 8 關", action: "continue", level: 8 });
      next.handleUiAction(overlay.action, overlay.level);
      expect(next).toMatchObject({
        state: "playing", level: 8, score: 700, movesLeft: 11, goalsLeft: [9, 4], shufflesLeft: 2,
        board: scene.board, specials: scene.specials, covers: scene.covers
      });
      expect(next.refillQueue.preview()).toEqual(scene.refillQueue.preview());
    });

    test("a paused round can be left for the map and picked up again", () => {
      const scene = makeScene();
      const overlays = listen("gem-overlay");
      scene.handleUiAction("play", 1);
      scene.movesLeft = 9;
      scene.pauseGame();
      scene.handleUiAction("map");
      expect(scene.state).toBe("menu");
      expect(overlays.at(-1)).toMatchObject({ mode: "map", button: "繼續第 1 關", action: "continue" });
      scene.handleUiAction("continue");
      expect(scene).toMatchObject({ state: "playing", movesLeft: 9 });
    });

    test("closing the results screen keeps the stars and the next level", () => {
      const scene = makeScene();
      scene.score = 2700;
      scene.completeLevel();
      const { scene: next, overlay } = reopen();
      expect(overlay).toMatchObject({ button: "繼續冒險", action: "map", unlocked: 2 });
      expect(next.adventure.stars[0]).toBe(3);
    });

    test("a lost round is not offered again", () => {
      const scene = makeScene();
      scene.handleUiAction("play", 1);
      scene.gameOver();
      expect(reopen().overlay).toMatchObject({ button: "開始冒險", action: "goal", level: 1 });
    });
  });

  test.each(["home", "map", "goal"])("%s is ignored while a round is running", (action) => {
    const scene = makeScene();
    scene.handleUiAction(action);
    expect(scene.state).toBe("playing");
  });

  test("swapping two bombs clears a big square, scores once and announces it", () => {
    const scene = makeScene();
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
