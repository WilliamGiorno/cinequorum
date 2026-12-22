import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: { bindings: { TMDB_READ_TOKEN: "token-tmdb-di-prova" } },
    }),
  ],
  test: { include: ["test/worker/**/*.test.ts"] },
});
