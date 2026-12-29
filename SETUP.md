# Setup: sviluppo locale e deploy su Cloudflare

CineQuorum è un Worker di Cloudflare con Static Assets (`frontend/`), una Durable Object per stanza (`Room`) e un binding di Rate Limiting. Tutto sta nel piano gratuito di Cloudflare. Per la descrizione dell'architettura vedi [README.md](README.md) §6.

## Requisiti

- Node.js 22 e npm
- Un account Cloudflare, con il Worker `cinequorum` e il dominio su cui lo servi (la route è in `wrangler.toml`)
- Il token di lettura TMDB («API Read Access Token»), gratuito: è nella pagina [themoviedb.org](https://www.themoviedb.org/settings/api) (serve un account TMDB)

## Installazione

```bash
npm ci
```

## Sviluppo locale

1. Copia il file dei segreti locali e incolla il tuo token TMDB:

   ```bash
   cp .dev.vars.example .dev.vars
   # poi in .dev.vars: TMDB_READ_TOKEN=il-tuo-token
   ```

   `.dev.vars` non va mai committato (è in `.gitignore`). Serve il token lungo («API Read Access Token»), non la
   «API Key» corta. Senza token l'app si apre ma non crea stanze: ognuno usa il suo, un fork non lo contiene.

2. Avvia il Worker locale, con il frontend e l'API sulla stessa porta:

   ```bash
   npx wrangler dev
   ```

   Apri http://localhost:8787/cinequorum/ in due finestre (o una finestra e una in incognito): una crea la stanza, l'altra entra dal link di invito.

Senza token si può lavorare con sei film finti, senza locandine. In un terminale `node test/e2e/tmdb-simulato.js 8831`, in un altro:

```bash
npx wrangler dev --var TMDB_BASE_URL:http://127.0.0.1:8831 --var TMDB_READ_TOKEN:finto
```

## Controlli

```bash
npm run typecheck   # tipi del frontend (JSDoc) e del Worker
npm test            # regola del match (node:test) e test del Worker (vitest, runtime Workers)
npm run test:e2e    # partita a due in due browser isolati (Playwright, Google Chrome di sistema)
npm run smoke       # controllo breve; con BASE_URL=https://…/cinequorum/ prova un sito già pubblicato
```

I test nel browser avviano da soli `wrangler dev` e un TMDB simulato: non serve il token.

I test del Worker non chiamano TMDB: la fetch è simulata. Il limite di creazione (5 al minuto per IP) è attivo anche nei test.

## Deploy su Cloudflare

1. Accedi a Cloudflare, una volta sola:

   ```bash
   npx wrangler login
   ```

2. Imposta il token TMDB come segreto del Worker (non va in `wrangler.toml` né nel repo):

   ```bash
   npx wrangler secret put TMDB_READ_TOKEN
   ```

3. Pubblica:

   ```bash
   npx wrangler deploy
   ```

L'indirizzo è in `wrangler.toml` (`routes`): l'app sta sotto `/cinequorum`, il resto del dominio è di un altro Worker. Per un dominio diverso cambia `routes` prima del deploy; per un percorso diverso anche `base_path`, `run_worker_first` e i percorsi in `worker/index.ts`.

## Note

- Le stanze sono Durable Object con storage SQLite: non serve nessun database a parte.
- La cronologia delle serate resta nel browser (`localStorage`); niente account.
- Attribuzione TMDB: l'app la mostra nella sala e nel riepilogo, come richiesto da TMDB.
