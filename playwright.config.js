const { defineConfig } = require("@playwright/test");

// BASE_URL sceglie il sito da provare (anche quello vero, dopo il deploy: solo lo smoke test).
// Senza BASE_URL si avviano `wrangler dev` e un TMDB simulato: nessun token, nessuna rete verso TMDB.
const PORTA = 8830;
const PORTA_TMDB = 8831;

module.exports = defineConfig({
  testDir: "test/e2e",
  fullyParallel: true,
  workers: 2, // il limite di stanze create (5 al minuto) è per IP: in tutto i test ne creano al massimo 5
  timeout: 40_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${PORTA}/`,
    channel: "chrome", // Google Chrome di sistema: nessun browser da scaricare
    locale: "it-IT",
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: process.env.BASE_URL
    ? undefined
    : [
        { command: `node test/e2e/tmdb-simulato.js ${PORTA_TMDB}`, url: `http://127.0.0.1:${PORTA_TMDB}/discover/movie` },
        {
          command: `npx wrangler dev --port ${PORTA} --persist-to .wrangler/e2e --var TMDB_BASE_URL:http://127.0.0.1:${PORTA_TMDB} --var TMDB_READ_TOKEN:token-di-prova`,
          url: `http://localhost:${PORTA}/`,
          timeout: 120_000,
        },
      ],
});
