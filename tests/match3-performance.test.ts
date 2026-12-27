import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const scene = readFileSync(new URL("../src/game/match3/Match3Scene.ts", import.meta.url), "utf8");

describe("Match3 mobile performance", () => {
  test("follows the display refresh instead of a timer, which also idles hidden tabs", () => {
    expect(scene).toMatch(/fps:\s*\{\s*target:\s*60\s*\}/);
    expect(scene).not.toContain("forceSetTimeOut");
  });

  test("bakes shapes that are always on screen instead of re-triangulating them each frame", () => {
    expect(scene).toContain("this.add.image(0, 0, BOARD_TEXTURE)");
    expect(scene).not.toContain("this.add.graphics().setDepth(20");
    expect(scene).not.toMatch(/const halo = this\.add\.circle/);
  });

  test("keeps the round countdown on a one-second clock", () => {
    expect(scene).toMatch(/delay:\s*1000,\s*loop:\s*true,/);
  });
});
