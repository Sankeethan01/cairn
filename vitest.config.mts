import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    testTimeout: 30_000,
    // PGlite finds its WASM and extension tarballs relative to its own files, so don't bundle it.
    server: { deps: { external: [/@electric-sql\/pglite/] } },
    coverage: { provider: "v8", include: ["src/lib/**", "src/db/tenant.ts"], reporter: ["text-summary"] },
  },
});
