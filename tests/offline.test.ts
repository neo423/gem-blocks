import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
// @ts-expect-error build helper without type declarations
import { offlineFiles, pageUrl } from "../scripts/offline-plugin.mjs";
import { isAppleMobile } from "../src/pwa";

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

  test("recognizes iPhones and iPads, which must launch without a manifest", () => {
    expect(isAppleMobile("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", 5)).toBe(true);
    expect(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isAppleMobile("Mozilla/5.0 (Linux; Android 16)", 5)).toBe(false);
  });

  test("the menu links to a privacy policy that leads back to the game", () => {
    expect(read("index.html").toString()).toContain('href="./privacy/"');
    expect(read("privacy/index.html").toString()).toContain('href="../"');
  });
});
