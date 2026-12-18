/// <reference types="vitest/config" />
import { defineConfig } from "vite";

export default defineConfig({
  server: { port: 5173, strictPort: true },
  // three.js alone is ~700 kB minified; the map page doesn't load it.
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: { input: ["index.html", "map.html", "world.html"] },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
