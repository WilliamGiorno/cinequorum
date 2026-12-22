# Setup — cosa manca per andare oltre il prototipo

Questo repo contiene due cose di natura diversa:

- **`frontend/`** — un prototipo statico, funziona aprendo `frontend/index.html` in un browser, nessun setup richiesto. Tutto lo stato è client-side e finto (vedi il commento in cima a `app.js`).
- **`firebase.json`, `firestore.rules`, `functions/`** — lo scaffolding dell'infrastruttura reale descritta in `README.md` §6, scritto ma **mai eseguito**: in questo ambiente non ci sono credenziali di un progetto Firebase né una chiave API TMDB, quindi il codice non è mai stato testato contro un backend vero.

## Stato al 13 novembre 2026

Fatto, sul progetto Firebase **`cinequorum-app`**:
- progetto creato e collegato (`.firebaserc`, copia di `.firebaserc.example`);
- **Firestore** creato in `eur3` (Europa), regole e indici pubblicati da `firestore.rules`;
- **accesso anonimo** attivo (`auth` in `firebase.json`, pubblicato con `npx firebase deploy --only auth`);
- **Hosting** pubblicato: https://cinequorum-app.web.app (per ora il prototipo client-side).

Manca, e lo puoi fare solo tu:
- passare il progetto al **piano Blaze** (a consumo, serve una carta) dalla console: senza, le Cloud Functions non si pubblicano;
- la **chiave API TMDB** (sezione 2 qui sotto).

Le sezioni che seguono restano come riferimento per rifare il setup da zero.

Per attivarlo davvero servono due cose che solo tu puoi fare (richiedono il tuo account):

## 1. Un progetto Firebase

```bash
npm install -g firebase-tools
firebase login
firebase projects:create cinequorum-<qualcosa-di-unico>   # o usane uno esistente
cp .firebaserc.example .firebaserc
# modifica .firebaserc con l'id del progetto appena creato
firebase deploy --only firestore:rules
```

Nella console Firebase, attiva:
- **Authentication → Sign-in method → Anonimo**
- **Firestore Database** (modalità produzione, le regole sono già in `firestore.rules`)

## 2. Una chiave API TMDB

Gratuita, si richiede su [themoviedb.org](https://www.themoviedb.org/settings/api) (serve un account TMDB). Una volta ottenuta:

```bash
firebase functions:secrets:set TMDB_API_KEY
# incolla la chiave quando richiesto
```

`functions/index.js` la legge tramite `defineSecret`, non va mai messa in chiaro nel repo o nel client — coerente con README §5 ("Entrambe le chiavi API vanno tenute lato server").

## 3. Deploy e verifica

```bash
npm install                        # strumenti del repo: TypeScript, CLI di Firebase (si usa con `npx firebase`)
npm --prefix functions install
npm --prefix functions run build   # le functions sono in TypeScript: gli emulatori leggono `functions/lib/`
npx firebase emulators:start       # per testare in locale prima del deploy vero
npx firebase deploy                # il build delle functions parte da solo (`predeploy` in firebase.json)
```

Prima di ogni commit: `npm run typecheck` (tipi di frontend e functions) e `npm test` (la regola del match). Il frontend non ha build: `frontend/` è servito così com'è, e i tipi si controllano con JSDoc e `// @ts-check`. Il modello dati condiviso è in `tipi/modello.d.ts`, la regola del match in `frontend/shared/match.js`.

Testa in ordine: `createRoom` (crea una stanza e verifica che `moviesCache` si popoli), poi uno swipe scritto a mano su `rooms/{roomId}/swipes/{uid}_{movieId}` per vedere `calcolaMatch` scattare quando la soglia è raggiunta.

## Cosa resta da collegare dopo

Il frontend in `frontend/app.js` oggi non chiama nessuna di queste funzioni — genera tutto localmente con `MOVIES` mock. Collegarlo è il lavoro tracciato nelle issue #5, #6, #8, #9: sostituire `state.deck`/`state.matches` con i dati reali letti da Firestore via SDK client, e le chiamate dirette a `decide()` con scritture su `rooms/{roomId}/swipes/...`.
