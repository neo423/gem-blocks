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
import { SPECIAL_BOMB } from "../src/game/match3/balance";
import { parseAdventure } from "../src/game/match3/adventureSave";
import { SKILL_CHARGE } from "../src/game/match3/heroes";
import { LEVELS } from "../src/game/match3/levels";
import { createEmptySpecialBoard } from "../src/game/match3/logic";
import { SeededRandom } from "../src/game/match3/seededRandom";
import type { HeroKey } from "../src/game/match3/types";

const plainBoard = () => Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));

/** A level in play with animations skipped. */
function play(hero: HeroKey, { level = 16, charge = SKILL_CHARGE, game = "adventure" } = {}) {
  const scene = new Match3Scene() as any;
  scene.time = new Clock(scene);
  scene.textures = { exists: () => true, getBase64: () => "data:image/png;base64,test", remove: vi.fn() };
  scene.boardImage = { texture: { key: "__DEFAULT" }, setTexture: vi.fn((key: string) => { scene.boardImage.texture = { key }; return scene.boardImage; }), setDisplaySize: vi.fn() };
  scene.audio = new Proxy({ enabled: false, unlock: async () => {} }, { get: (target: any, key) => target[key] ??= vi.fn() });
  ["renderBoard", "startSparkles", "createGem", "pulseCell", "fireBeam", "fireBlast", "breakCover"].forEach((step) => { scene[step] = vi.fn(); });
  scene.animateSwap = (_a: any, _b: any, done: () => void) => done();
  scene.animateRemoval = (_set: any, _fx: any, _combo: number, done: () => void) => done();
  scene.animateGravity = (_plan: any, done: () => void) => done();
  scene.animateSkill = (_hero: any, _cells: any, onHit: () => void) => onHit();
  scene.add = { rectangle: () => ({ setStrokeStyle() { return this; }, setDepth() { return this; }, destroy: vi.fn() }) };
  scene.pointerToCell = (pointer: any) => pointer.cell;
  scene.adventure.unlocked = 20;
  const overlays: any[] = [];
  const states: any[] = [];
  window.addEventListener("gem-overlay", (event) => overlays.push((event as CustomEvent).detail));
  window.addEventListener("gem-ui", (event) => states.push((event as CustomEvent).detail));
  scene.chooseHero(hero);
  scene.handleUiAction("play", level, game);
  Object.assign(scene, { board: plainBoard(), specials: createEmptySpecialBoard(), charge });
  const refills = new SeededRandom(7);
  scene.refillQueue.next = () => Math.floor(refills.next() * 6);
  const tap = (row: number, col: number) => {
    scene.onBoardPointerDown({ cell: { row, col } });
    scene.onBoardPointerUp({ cell: { row, col } });
  };
  return { scene, overlays, states, tap };
}
function runClock(scene: any) {
  for (let i = 0; i < 200 && scene.state === "busy"; i += 1) {
    scene.time.preUpdate();
    scene.time.update(scene.time.now + 200, 200);
  }
}

describe("heroes in play", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value)
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test("an uncharged hero only says how many gems are missing", () => {
    const { scene, states } = play("dog", { charge: 48 });
    scene.handleUiAction("skill");
    expect(scene.state).toBe("playing");
    expect(states.at(-1)).toMatchObject({ specialNotice: "再消 12 顆，就能找我幫忙", hero: "dog", charge: 0.8 });
  });

  test("the dog acts at once, for free, and uses up the charge", () => {
    const { scene } = play("dog");
    const { movesLeft, goalsLeft: [blueLeft] } = scene;
    scene.handleUiAction("skill");
    expect(scene.score).toBeGreaterThan(0);
    expect(scene.goalsLeft[0]).toBe(blueLeft - 6);
    expect(scene.charge).toBe(0);
    runClock(scene);
    expect(scene.state).toBe("playing");
    expect(scene.movesLeft).toBe(movesLeft);
  });

  test("the dragon waits for a row, can be called off, and then burns it", () => {
    const { scene, states, tap } = play("dragon");
    const cleared = vi.spyOn(scene, "scoreClear");
    scene.handleUiAction("skill");
    expect(states.at(-1)).toMatchObject({ aiming: true, charge: 1 });
    scene.handleUiAction("skill");
    expect(states.at(-1).aiming).toBe(false);
    scene.handleUiAction("skill");
    scene.onBoardPointerDown({ cell: { row: 2, col: 2 } });
    scene.onPointerMove({ cell: null });
    scene.onBoardPointerUp({ cell: null });
    expect(scene.state).toBe("playing");
    expect(scene.aiming).toBe(true);
    tap(5, 1);
    expect([...cleared.mock.calls[0][0] as Set<number>]).toHaveLength(8);
    expect([...cleared.mock.calls[0][0] as Set<number>].every((key) => Math.floor(key / 8) === 5)).toBe(true);
    expect(scene.aiming).toBe(false);
  });

  test("pausing and shuffling call off the aim but keep the charge", () => {
    ["pause", "shuffle", "hint"].forEach((action) => {
      const { scene } = play("dragon");
      scene.handleUiAction("skill");
      scene.handleUiAction(action);
      expect(scene.aiming).toBe(false);
      expect(scene.charge).toBe(SKILL_CHARGE);
    });
  });

  test("the wizard makes a match and a bomb; the penguin leaves bombs to play with", () => {
    const wizard = play("wizard");
    wizard.scene.handleUiAction("skill");
    wizard.tap(0, 0);
    const redrawn = vi.spyOn(wizard.scene, "redrawGem");
    runClock(wizard.scene);
    expect(redrawn).toHaveBeenCalled();
    expect(wizard.scene.state).toBe("playing");
    expect(wizard.scene.score).toBeGreaterThan(0);

    const penguin = play("penguin");
    penguin.scene.handleUiAction("skill");
    runClock(penguin.scene);
    expect(penguin.scene.specials.flat().filter((special: number) => special === SPECIAL_BOMB)).toHaveLength(3);
    expect(penguin.scene.score).toBe(0);
    expect(penguin.scene.adventure.round).toMatchObject({ charge: 0, specials: penguin.scene.specials });
  });

  test("cleared gems fill the charge up to full, but a skill's own gems do not", () => {
    const { scene } = play("dog", { charge: SKILL_CHARGE - 5 });
    const keys = (count: number) => new Set(Array.from({ length: count }, (_, key) => key));
    scene.scoreClear(keys(3), new Set(), 1, {}, false);
    expect(scene.charge).toBe(SKILL_CHARGE - 5);
    scene.scoreClear(keys(3), new Set(), 1, {});
    expect(scene.audio.playSkillReady).not.toHaveBeenCalled();
    scene.scoreClear(keys(9), new Set(), 1, {});
    scene.scoreClear(keys(9), new Set(), 1, {});
    expect(scene.charge).toBe(SKILL_CHARGE);
    expect(scene.audio.playSkillReady).toHaveBeenCalledTimes(1);
  });

  test("a skill can finish the level", () => {
    const { scene, overlays } = play("dog", { level: 1 });
    scene.goalsLeft = [4];
    scene.handleUiAction("skill");
    runClock(scene);
    expect(overlays.at(-1)).toMatchObject({ mode: "level", game: "adventure" });
  });

  test("other modes bring their own hero", () => {
    expect(play("dog", { game: "rush" }).states.at(-1).hero).toBe("dragon");
    expect(play("dog", { game: "daily" }).states.at(-1).hero).toBe("wizard");
    expect(play("dog", { game: "relax" }).states.at(-1).hero).toBe("penguin");
  });

  test("clearing level 5 brings the dragon along; a replay does not", () => {
    const { scene, overlays } = play("dog", { level: 5 });
    scene.adventure.unlocked = 5;
    scene.completeLevel();
    expect(overlays.at(-1).tip).toContain("小龍加入了");
    expect(scene.adventure.hero).toBe("dragon");
    scene.adventure.hero = "dog";
    scene.completeLevel();
    expect(overlays.at(-1).tip).toBeUndefined();
    expect(scene.adventure.hero).toBe("dog");
  });

  test("locked heroes cannot be chosen, and nobody is swapped mid-level", () => {
    const { scene } = play("dog");
    scene.chooseHero("penguin");
    expect(scene.adventure.hero).toBe("dog");
    scene.state = "menu";
    scene.adventure.unlocked = 7;
    scene.chooseHero("penguin");
    expect(scene.adventure.hero).toBe("dog");
    scene.chooseHero("dragon");
    expect(scene.adventure.hero).toBe("dragon");
  });

  test("saves from before the heroes still load, and impossible ones are corrected", () => {
    const { scene } = play("dragon", { charge: 30 });
    scene.saveProgress();
    const saved = JSON.parse(localStorage.getItem("gem-blocks-adventure-v1")!);
    expect(parseAdventure(saved)).toMatchObject({ hero: "dragon", round: { charge: 30 } });
    const { hero: _hero, ...older } = saved;
    delete older.round.charge;
    expect(parseAdventure(older)).toMatchObject({ hero: "dog", round: { level: 16 } });
    expect(parseAdventure({ ...saved, unlocked: 3, round: undefined })!.hero).toBe("dog");
    saved.round.charge = SKILL_CHARGE + 1;
    expect(parseAdventure(saved)!.round).toBeUndefined();
  });
});
