import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("./service-worker.js", import.meta.url));

/** Built files plus only those public files the build mentions, so unused source artwork is never downloaded. */
export function offlineFiles(built, publicFiles, builtText) {
  const used = publicFiles.filter((file) => builtText.includes(path.posix.basename(file)));
  return [...new Set([...built, ...used])].sort();
}

/** Page URLs use their folder form: hosts redirect index.html, and pages are requested as "/" anyway. */
export function pageUrl(file) {
  return `./${file.replace(/(^|\/)index\.html$/, "$1")}`;
}

/** Emits sw.js with a precache list whose version changes only when a listed file changes. */
export function offlinePlugin() {
  let publicDir = "";
  return {
    name: "gem-blocks-offline",
    apply: "build",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle(options, bundle) {
      const read = (file) => readFileSync(path.join(options.dir, file));
      const built = Object.keys(bundle);
      const publicFiles = readdirSync(publicDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(publicDir, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, "/"));
      const text = built.filter((file) => /\.(html|css|js)$/.test(file)).map((file) => read(file).toString()).join("\n");
      const files = offlineFiles(built, publicFiles, text);
      const worker = readFileSync(template, "utf8");
      const hash = createHash("sha256").update(worker);
      files.forEach((file) => hash.update(file).update(read(file)));
      writeFileSync(path.join(options.dir, "sw.js"), worker
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(files.map(pageUrl), null, 2)));
    }
  };
}
