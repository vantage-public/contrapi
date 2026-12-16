// Tests only. The build runs Vite with no config file on purpose: a TypeScript vite.config is
// bundled into node_modules/.vite-temp on every start, which the dev container's watcher sees
// as a change, restarting the watch build in an endless loop. Vite's defaults (esbuild JSX per
// tsconfig, base "/", dist/) are what this app needs.
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: { environment: "jsdom", setupFiles: ["test/setup.ts"] },
});
