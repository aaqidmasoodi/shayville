/// <reference types="vitest/config" />
import { defineConfig } from "vite";

export default defineConfig({
  server: { port: 5173, strictPort: true },
  // three.js alone is ~700 kB minified; revisit with code-splitting once there is more than one entry point.
  build: { chunkSizeWarningLimit: 900 },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
