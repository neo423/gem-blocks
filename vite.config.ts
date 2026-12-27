import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { offlinePlugin } from "./scripts/offline-plugin.mjs";

const page = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [offlinePlugin()],
  build: {
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: { index: page("./index.html"), privacy: page("./privacy/index.html") }
    }
  }
});
