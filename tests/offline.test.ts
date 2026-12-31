import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
// @ts-expect-error build helper without type declarations
import { offlineFiles, pageUrl } from "../scripts/offline-plugin.mjs";
import { fullPage, howOpened, isAppleMobile } from "../src/pwa";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url));

describe("install and offline support", () => {
  test("manifest icons exist at their declared size, including a maskable one", () => {
    const { icons } = JSON.parse(read("public/manifest.webmanifest").toString());
    icons.forEach((icon: { src: string; sizes: string }) => {
      const png = read(`public/${icon.src}`);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    });
    expect(icons.map((icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`))
      .toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  });

  test("caches built files and referenced art, but not unused originals", () => {
    expect(offlineFiles(["index.html", "assets/index-abc.js"], ["assets/bg.webp", "assets/bg.png"], 'url("../assets/bg.webp")'))
      .toEqual(["assets/bg.webp", "assets/index-abc.js", "index.html"]);
  });

  test("pages are cached under the address the browser opens", () => {
    expect(["index.html", "privacy/index.html", "assets/a.js"].map(pageUrl)).toEqual(["./", "./privacy/", "./assets/a.js"]);
  });

  describe("while a release is rolling out", () => {
    /** Runs the real worker's install step against a server that answers "/" with the given page. */
    const install = async (home: string) => {
      const stored: string[] = [];
      const listeners: Record<string, (event: unknown) => void> = {};
      const files = ["./", "./assets/index-new.css", "./assets/index-new.js"];
      runInNewContext(read("scripts/service-worker.js").toString().replace("__FILES__", JSON.stringify(files)), {
        self: { addEventListener: (name: string, listener: () => void) => { listeners[name] = listener; }, skipWaiting: async () => {} },
        caches: { open: async () => ({ put: async (url: string) => { stored.push(url); } }) },
        fetch: async (url: string) => new Response(url === "./" ? home : "file")
      });
      let installed: Promise<unknown> = Promise.resolve();
      listeners.install({ waitUntil: (work: Promise<unknown>) => { installed = work; } });
      return installed.then(() => stored.sort());
    };
    const page = (release: string) =>
      `<script src="./assets/index-${release}.js"></script><link rel="stylesheet" href="./assets/index-${release}.css">`;

    test("a page of the same release is stored with its files", async () => {
      expect(await install(page("new"))).toEqual(["./", "./assets/index-new.css", "./assets/index-new.js"]);
    });

    test("the previous release's page is refused instead of breaking offline starts", async () => {
      await expect(install(page("old"))).rejects.toThrow("another release");
    });
  });

  test("recognizes iPhones and iPads, which must launch without a manifest", () => {
    expect(isAppleMobile("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", 5)).toBe(true);
    expect(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isAppleMobile("Mozilla/5.0 (Linux; Android 16)", 5)).toBe(false);
  });

  test("tells a home-screen launch and a Safari tab that draws behind its bars from other browsers", () => {
    const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
    expect(howOpened(`${safari} Mobile/15E148`, true, false)).toBe("home");
    expect(howOpened(`${safari} Version/26.1 Mobile/15E148 Safari/604.1`, false, false)).toBe("tab");
    expect(howOpened(`${safari} Version/26.1 Mobile/15E148 Safari/604.1`, false, true)).toBe("other");
    expect(howOpened(`${safari} Version/18.7 Mobile/15E148 Safari/604.1`, false, false)).toBe("other");
    expect(howOpened(`${safari} CriOS/140.0 Mobile/15E148 Safari/604.1`, false, false)).toBe("other");
  });

  test("makes the page reach every edge of an upright iPhone", () => {
    expect(fullPage("home", 874, 402, 812)).toEqual({ above: 0, below: 0, height: 874 });
    expect(fullPage("home", 874, 402, 874)).toEqual({ above: 0, below: 0, height: 874 });
    const tab = fullPage("tab", 874, 402, 714)!;
    expect(tab.height).toBe(tab.above + 714 + tab.below);
    // Status bar 62 above the window, address bar 98 below it.
    expect(tab.above).toBeGreaterThanOrEqual(62);
    expect(tab.below).toBeGreaterThanOrEqual(98);
    // Rotated, screen.height still reports the long side; a much shorter page is a keyboard or split view.
    expect(fullPage("home", 874, 874, 402)).toBeUndefined();
    expect(fullPage("home", 874, 402, 500)).toBeUndefined();
    expect(fullPage("other", 874, 402, 714)).toBeUndefined();
  });

  test("the home sheet keeps its links clear of the strip iOS can leave below the page", () => {
    const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
    expect(css).toMatch(/html\.full-page \{[^}]*--home-bar: max\([^;]*safe-area-inset-bottom[^;]*safe-area-inset-top/);
    expect(css).toMatch(/\[data-mode="menu"\] \.overlay-sheet \{[^}]*var\(--home-bar\)/);
  });

  test("the menu links to a privacy policy that leads back to the game", () => {
    expect(read("index.html").toString()).toContain('href="./privacy/"');
    expect(read("privacy/index.html").toString()).toContain('href="../"');
  });
});
