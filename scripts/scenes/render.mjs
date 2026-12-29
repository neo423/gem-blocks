// Repaints public/assets/scenes: node scripts/scenes/render.mjs [garden cave desert forest]
// Needs Node 22+ and a Chromium browser; set BROWSER to its path if Edge is not installed.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const here = import.meta.dirname;
const out = path.join(here, "../../public/assets/scenes");
const names = process.argv.length > 2 ? process.argv.slice(2) : ["garden", "cave", "desert", "forest"];
const browser = spawn(process.env.BROWSER ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "scenes-"))}`, "about:blank"]);

try {
  const port = await new Promise((resolve, reject) => {
    browser.on("error", reject);
    browser.stderr.on("data", (text) => { const match = /ws:\/\/[^:]+:(\d+)/.exec(text); if (match) resolve(match[1]); });
  });
  const pages = await fetch(`http://127.0.0.1:${port}/json`).then((response) => response.json());
  const socket = new WebSocket(pages.find(({ type }) => type === "page").webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  const run = (expression) => new Promise((resolve, reject) => {
    socket.onmessage = ({ data }) => {
      const { result } = JSON.parse(data);
      if (result.exceptionDetails) reject(new Error(result.exceptionDetails.exception?.description));
      else resolve(result.result.value);
    };
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  await run(`${readFileSync(path.join(here, "paint.js"), "utf8")};0`);
  // The garden is cut from the original painting.
  const painting = `data:image/webp;base64,${readFileSync(path.join(here, "../../public/assets/gem-kingdom-game-bg.webp")).toString("base64")}`;
  mkdirSync(out, { recursive: true });
  for (const name of names) {
    const layers = JSON.parse(await run(`paint("${name}", "${name === "garden" ? painting : ""}")`));
    for (const [layer, url] of layers) {
      const image = Buffer.from(url.split(",")[1], "base64");
      writeFileSync(path.join(out, `${name}-${layer}.webp`), image);
      console.log(`${name}-${layer}.webp ${Math.round(image.length / 1024)} KB`);
    }
  }
} finally {
  browser.kill();
}
