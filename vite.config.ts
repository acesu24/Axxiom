import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "./",
  build: {
    outDir: "build/renderer",
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      input: {
        lesson: fileURLToPath(new URL("./index.html", import.meta.url)),
        studio: fileURLToPath(new URL("./studio.html", import.meta.url)),
      },
      output: {
        codeSplitting: {
          groups: [
            { name: "three-core", test: /[\\/]node_modules[\\/]three[\\/]/ },
            { name: "three-csg", test: /[\\/]node_modules[\\/]three-(?:bvh-csg|mesh-bvh)[\\/]/ },
            { name: "zod", test: /[\\/]node_modules[\\/]zod[\\/]/ },
          ],
        },
      },
    },
  },
});
