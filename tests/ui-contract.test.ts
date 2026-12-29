import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { sceneryScale } from "../src/scenery";
import { REGIONS } from "../src/game/match3/levels";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const scene = readFileSync(new URL("../src/game/match3/Match3Scene.ts", import.meta.url), "utf8");
const gemArt = readFileSync(new URL("../src/game/match3/gemArt.ts", import.meta.url), "utf8");
const scenery = readFileSync(new URL("../src/scenery.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const manifest = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
describe("Gem Kingdom UI contract", () => {
  test("shows the moves left, the level, its goals and the star scores", () => {
    ['class="top-hud"', 'id="ui-heading"', 'id="ui-goals"', 'id="ui-stars"'].forEach((part) => expect(html).toContain(part));
    expect(html.match(/id="ui-moves"/g)).toHaveLength(1);
  });

  test("every region has a background picture and its own accent", () => {
    REGIONS.forEach(({ scene }) => {
      const block = new RegExp(`\\[data-scene="${scene}"\\] \\{([^}]*)\\}`).exec(css)![1];
      expect(existsSync(new URL(`../public${/--scene: url\("([^"]+)"\)/.exec(block)![1]}`, import.meta.url))).toBe(true);
      ["--violet:", "--violet-edge:", "--floor:", "--floor-dim:"].forEach((name) => expect(block).toContain(name));
    });
    expect(css).toMatch(/\.scenery\s*\{[^}]*background:\s*var\(--scene\)/s);
  });

  test("every scenery layer exists and the menus stay visible in front of it", () => {
    const layers = scenery.match(/\/assets\/scenes\/[\w-]+\.webp/g)!;
    REGIONS.forEach(({ scene }) => expect(layers.filter((file) => file.includes(`/${scene}-`)).length).toBeGreaterThanOrEqual(5));
    layers.forEach((file) => expect(existsSync(new URL(`../public${file}`, import.meta.url)), file).toBe(true));
    // The overlay is inside the shell, so hiding the shell itself would hide the menus too.
    expect(html).toMatch(/<main id="app"[\s\S]*id="overlay"[\s\S]*<\/main>/);
    // Pausing the view itself would freeze it before it has faded in.
    expect(css).not.toMatch(/\.scenery \* \{\s*animation-play-state/);
    expect(css).toMatch(/\.game-shell > :not\(\.overlay\) \{\s*visibility: hidden;/);
  });

  test("the scenery fills the screen and only grows into room beside the board", () => {
    [[320, 568], [402, 874], [768, 1024], [1440, 900], [1920, 1080], [3440, 1440]].forEach(([width, height]) => {
      const { plate, sides } = sceneryScale(width, height);
      expect(1672 * plate).toBeGreaterThanOrEqual(height - 0.001);
      expect(3001 * plate).toBeGreaterThanOrEqual(width - 0.001);
      expect(sides).toBeGreaterThanOrEqual(plate);
      if (sides > plate) expect((941 / 2) * sides).toBeLessThan(width / 2 - 270);
    });
  });

  test("every control is reachable and named", () => {
    ["hint", "shuffle", "pause"].forEach((action) => {
      expect(html).toContain(`id="${action}-btn"`);
      expect(main).toContain(`ui.${action}.addEventListener("click", () => dispatchAction("${action}"))`);
    });
    expect(html).toContain('id="pause-btn" class="icon-button" type="button" aria-label="暫停"');
    expect(html.match(/class="[^"]*sound-toggle"/g)).toHaveLength(2);
    expect(main).toContain('button.addEventListener("click", () => dispatchAction("sound"))');
    expect(main).toContain('ui.homeButton.addEventListener("click", () => dispatchAction("home"))');
    expect(main).toContain('ui.mapButton.addEventListener("click", () => dispatchAction(wayBack()))');
    expect(main).toContain('ui.replayButton.addEventListener("click", () => dispatchAction("play"))');
  });

  test("uses an iPhone-safe full-screen start menu", () => {
    expect(html).toContain('name="theme-color" content="#063d78"');
    expect(css).toContain("--ios-bottom-fill: #063d78");
    expect(css).toMatch(/html,\s*body\s*\{[^}]*background-color:\s*var\(--ios-bottom-fill\)/s);
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="black-translucent"');
    expect(html).toContain('id="overlay" class="overlay" data-mode="menu"');
    expect(html).toContain('id="rules-button"');
    expect(html).toContain('id="rules-panel"');
  });

  test("the guide opens from the home screen and from the pause screen", () => {
    expect(html).toContain('id="home-help" class="icon-button home-help" type="button" aria-label="怎麼玩"');
    expect(main).toContain("[ui.homeHelp, ui.rulesButton].forEach");
  });

  test("covers the full iPhone standalone viewport with the game background", () => {
    expect(main).not.toContain('style.setProperty("--app-height"');
    expect(main).not.toContain('visualViewport?.addEventListener("resize"');
    expect(css).toMatch(/html,\s*body\s*\{[^}]*height:\s*100%[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.game-shell\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s);
    expect(css).not.toMatch(/\.game-shell\s*\{[^}]*height:\s*100dvh/s);
    expect(css).not.toMatch(/\.game-shell\s*\{[^}]*min-height:\s*100dvh/s);
    expect(css).toMatch(/html,\s*body\s*\{[^}]*background-image:\s*var\(--scene\)/s);
    expect(css).toMatch(/\.game-shell\s*\{[^}]*display:\s*grid/s);
    expect(css).toMatch(/\.game-shell\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto/s);
    expect(css).toMatch(/#game-wrap\s*\{[^}]*flex:\s*none/s);
  });

  test("publishes the approved artwork as the browser and iPhone home-screen icon", () => {
    expect(html).not.toContain('rel="manifest"');
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180" href="/assets/gem-blocks-icon-180.png"');
    expect(html).toContain('rel="icon" type="image/png" sizes="64x64" href="/assets/gem-blocks-icon-64.png"');
    expect(manifest).toContain('"src": "./assets/gem-blocks-icon-512.png"');
  });

  test("keeps the gameplay stage compact on mobile", () => {
    expect(scene).toContain("const HEIGHT = 700;");
    expect(scene).toContain("const BOARD_Y = 41;");
    expect(scene).not.toContain("drawBackground()");
    expect(css).toMatch(/#game-wrap\s*\{[^}]*height:\s*100%/s);
    expect(css).toMatch(/#game-wrap\s*\{[^}]*aspect-ratio:\s*auto/s);
    expect(css).toMatch(/#game\s*\{[^}]*place-items:\s*center/s);
    expect(css).not.toContain("calc(80dvh - 194px)");
  });

  test("the illustrated guide covers every special gem and the combo", () => {
    const guide = html.slice(html.indexOf('id="rules-panel"'));
    expect(guide.match(/<li>/g)).toHaveLength(4);
    ["閃電", "炸彈", "星鑽", "兩顆特殊寶石交換"].forEach((word) => expect(guide).toContain(word));
  });

  test("the bundled font contains every character the interface can show", () => {
    const covered = new Set(readFileSync(new URL("../scripts/ui-font-characters.txt", import.meta.url), "utf8"));
    const sources = ["../src/map.ts", "../src/goalView.ts", "../src/game/match3/levels.ts", "../src/game/match3/daily.ts",
      "../src/game/match3/covers.ts", "../src/game/match3/heroes.ts"]
      .map((file) => readFileSync(new URL(file, import.meta.url), "utf8"));
    const shown = [html, main, scene, ...sources].join("").replace(/^\s*(\/\/|\/?\*).*$/gm, "");
    expect([...new Set(shown)].filter((char) => char > "~" && !covered.has(char))).toEqual([]);
  });

  test("shows press feedback without replacing control actions", () => {
    expect(main).toContain('button.addEventListener("pointerdown"');
    expect(main).toContain('button.addEventListener("pointercancel"');
    expect(main).toContain('button.classList.add("is-pressed")');
    expect(main).toContain('button.classList.remove("is-pressed")');
    expect(css).toMatch(/\.control-button\.is-pressed:not\(:disabled\)\s*\{[^}]*transform:\s*translateY\(2px\)/s);
  });

  test("keeps a real refill queue and a transparent gem stage", () => {
    expect(scene).toContain("new GemRefillQueue");
    expect(scene).toContain("nextGems: this.refillQueue.preview()");
    expect(scene).toContain("specialSwap");
    expect(scene).toContain("transparent: true");
    expect(scene).toContain('this.load.image("gem-atlas"');
    expect(scene).toContain('this.add.image(0, 0, "gem-atlas", frame)');
  });

  test("keeps resolving controls solid and presents special gems as powered jewels", () => {
    expect(css).not.toMatch(/\.control-button:disabled[^}]*opacity/s);
    expect(scene).toContain("drawElectricAura");
    expect(scene).toContain("drawElectricCorona");
    expect(scene).toContain("GEM_CHARGE_COLORS");
    expect(scene).toContain("chargedCoreScaleX * 1.06");
    expect(scene).not.toContain("drawElectricPair");
    expect(scene).not.toContain("drawElectricBolt");
    expect(scene).not.toMatch(/targets: chargedCore,[\s\S]{0,120}scale: 1\.06/);
    expect(scene).not.toContain("horizontal ? 66 : 11");
    expect(gemArt).toContain("drawRoyalSetting");
    expect(gemArt).toContain("0xffd45b");
  });

  test("centers selection feedback and keeps the detailed atlas for every series", () => {
    expect(scene).toContain("this.selectionRing = this.add.circle(p.x, p.y");
    expect(scene).toContain("this.tweens.killTweensOf(this.selectionRing)");
    expect(scene).toMatch(/private renderBoard[\s\S]{0,140}this\.clearSelection\(\)/);
    expect(scene).not.toContain("gem.add(ring)");
    expect(scene).toContain('const useAtlas = this.textures.get(GEM_ATLAS_KEY).has(frame);');
  });

  test("compensates for uneven transparent padding in every atlas gem", () => {
    expect(scene).toContain("const GEM_ATLAS_ORIGINS");
    expect(scene).toContain("gem.setOrigin(atlasOrigin.x, atlasOrigin.y)");
    expect(scene).toContain(".setOrigin(gem.originX, gem.originY)");
  });
});
