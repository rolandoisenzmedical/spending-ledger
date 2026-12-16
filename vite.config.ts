import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    outDir: "demo",
    assetsInlineLimit: (filePath) => filePath.endsWith(".woff2") ? true : undefined,
  },
});
