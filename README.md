# 🎬 CineQuorum — Tinder per le serate film di gruppo

Crea una stanza, invita gli amici con un link, tutti swipano sugli stessi film in stile Tinder. Quando abbastanza persone sono d'accordo, scatta il match e la serata è decisa.

---

## 1. Perché questo progetto (e perché non è banale)

Il problema che risolve — "un gruppo di amici non riesce a decidere cosa guardare" — è già affrontato da moltissimi prodotti (Reelgood *Swipe with Friends*, MovieZang, Stream Vote, WatchPick, e diversi progetti open source come KinoSwipe e Cineswipe). Questo progetto non punta a competere su scala con quei prodotti, ma a essere:

1. **Su misura per un gruppo fisso e ricorrente** (non utenti anonimi una tantum) → storico delle serate, statistiche di gruppo, niente frizione di registrazione.
2. **Un pezzo di portfolio tecnico completo**: gestione realtime multi-utente, integrazione API esterne, logica di consenso distribuito — problemi genuinamente interessanti da progettare bene, a prescindere dalla saturazione del mercato consumer.

Il README qui sotto documenta le decisioni di design necessarie a rendere l'idea originale implementabile senza ambiguità.

---

## 2. Come funziona (flusso utente)

1. **Host** crea una stanza: sceglie filtri iniziali (generi, servizi streaming disponibili, anno, eventualmente attori/registi) e la modalità di match.
2. L'host ottiene un **link di invito** univoco (nessuna registrazione richiesta per partecipare — solo un nome).
3. Ogni partecipante che apre il link entra nella stanza e inizia a swipare sullo **stesso mazzo di film**, mostrato nello stesso ordine per tutti.
4. Swipe a destra = interesse, sinistra = pass. Gli swipe individuali **non sono visibili agli altri partecipanti** (solo il conteggio aggregato, per evitare imbarazzo sociale — "perché hai rifiutato quel film che piace a me?").
5. Quando un titolo raggiunge la soglia di match configurata, tutti i partecipanti vengono notificati in tempo reale.
6. A fine sessione: riepilogo dei match trovati, ordinabili per popolarità, con link diretto alla piattaforma di streaming dove guardarli.

---

## 3. Decisioni di design (le ambiguità risolte)

Questi sono i punti che nella formulazione originale dell'idea erano sottospecificati — ogni scelta è motivata:

| Punto | Decisione | Motivazione |
|---|---|---|
| **Soglia di match** | Configurabile dall'host: *maggioranza assoluta* (default: `sì > membri / 2`) o *unanimità* (i sì di tutti i membri). Il denominatore sono tutti i membri della stanza, anche chi non ha ancora votato il titolo: in 4 bastano 3 sì, 2 no. Un film con un veto non fa match. Finché in sala è entrata una persona sola non c'è né match né spareggio: i suoi voti restano salvati e contano quando entra la seconda. | Contando solo chi ha già votato, il primo sì farebbe subito match. Contando i membri il film vince appena la maggioranza è certa, senza aspettare gli ultimi. |
| **Deck condiviso** | Generato **una sola volta** alla creazione della stanza (query TMDB con i filtri dell'host), stesso ordine per tutti. Non rigenerato per chi entra in ritardo. Sono 20 film: se togliendo quelli già visti insieme ne mancano, si pesca nelle pagine successive di TMDB (al massimo 10). | Senza un mazzo condiviso e ordinato, due persone potrebbero non vedere mai lo stesso film nello stesso momento, rendendo il match improbabile. |
| **Partecipanti in ritardo** | Vedono tutto il mazzo, tranne i film già in programma; i match già scattati restano validi. Se un film va in programma mentre qualcuno lo sta guardando, resta sul suo schermo finché non lo vota: il suo sì si aggiunge al conteggio, ma non cambia il risultato. Il denominatore della soglia li include dal loro ingresso in poi. | Evita di invalidare match già trovati quando qualcuno entra tardi. |
| **Chi si disconnette** | Resta membro della stanza: conta nella soglia e i suoi voti valgono. Rientrando dallo stesso browser è la stessa persona. Non c'è un'uscita definitiva: se qualcuno se ne va senza votare, all'unanimità serve una stanza nuova. | Un calo di rete o uno schermo spento non devono abbassare la soglia e far scattare un match con pochi sì. |
| **Spareggio** | Quando tutti i membri hanno finito il mazzo e non c'è nessun match, si sceglie fra i 3 film con più sì (a pari sì, chi viene prima nel mazzo), mostrati in ordine di mazzo e senza numeri. Vince il più scelto; a parità sorteggia il server. Un film con un veto resta fuori, uno solo in gara vince subito, con nessuno lo si dice. Se mancano solo persone uscite, chi c'è può andare avanti senza. «Rivota gli stessi film» ritira i voti di chi lo usa (non i veti), che deve rifinire il mazzo prima dello spareggio. Vale anche con l'unanimità: è un ripiego dichiarato, il film risulta scelto «allo spareggio» e non come match. | Una serata non deve finire senza film. L'attesa si salta solo a mano: uno schermo spento per un minuto non toglie il voto a nessuno. |
| **Privacy degli swipe** | I "no" e i "sì" individuali sono privati; solo l'host (opzionale) o nessuno vede chi ha votato cosa. Visibile solo il match aggregato. | Pattern standard nei prodotti esistenti, riduce l'attrito sociale dello swipe. |
| **Disponibilità streaming** | Scelta in fase di creazione stanza (via watch-provider di TMDB/JustWatch, regione Italia): una o più piattaforme, e basta che il film sia su una di queste, oppure «Nessuna preferenza», che toglie solo i film che si vedono esclusivamente al cinema. Alla creazione la stanza chiede a TMDB dove si vede ogni film (dati JustWatch): il nome della piattaforma compare sulla card, al match e sul biglietto. Se TMDB non risponde, l'app dice che non lo sa. | Senza filtro un match può risultare "introvabile" su qualsiasi piattaforma del gruppo — la lamentela più comune nei prodotti simili. |
| **Fine della serata** | «Guardiamo questo» conferma un film in programma e porta tutti sullo stesso riepilogo, col nome di chi ha confermato; anche chi si ricollega o entra dopo. Vale la prima conferma. «Torna in sala» riapre la scelta per tutti, e gli altri leggono chi l'ha fatto. Chi entra a serata già chiusa vede la scelta ma non la riapre. A serata chiusa non si vota. | Se ognuno conferma solo sul suo telefono, il gruppo può credere di aver scelto film diversi. |
| **Film già visti insieme** | Esclusi automaticamente dal deck se già "matchati" in una sessione precedente dello stesso gruppo ricorrente (vedi §4, cronologia). | Specifico per un gruppo fisso settimanale: senza, si ripropongono gli stessi titoli. |

---

## 4. Feature set

### MVP (necessario per una demo funzionante)
- Creazione stanza + link di invito, join senza account (solo nome)
- Filtri: genere, anno, servizio streaming
- Swipe realtime su deck condiviso
- Logica di match (maggioranza/unanimità) con notifica realtime
- Scheda film: poster, sinossi, rating (cast principale e trailer ancora da fare)
- Riepilogo match a fine sessione

### V1 — differenzianti (quello che rende il progetto "da portfolio")
- **Cronologia serate**: ogni gruppo ricorrente ha uno storico di sessioni passate e match trovati
- **Esclusione automatica** dei film già visti insieme (da cronologia)
- **Statistiche di gruppo**: generi più matchati, "gusti" per membro, chi è più selettivo
- **Modalità mood** oltre ai filtri classici (es. "leggero", "intenso", "da piangere") mappata su combinazioni di generi/parole chiave TMDB
- **Veto**: esclude il film per tutta la sala, anche se i sì basterebbero. L'app non lo dice agli altri, che possono ancora votarlo (dopo che si rivota si può intuire dal numero di votanti). Chi l'ha messo può ritirarlo con «Riavvolgi» finché è il suo ultimo voto: se i sì bastano già, il match scatta. Un match già scattato resta valido

### Stretch goals
- PWA installabile (icona su home screen, funziona offline per la UI statica)
- Integrazione calendario per programmare automaticamente la prossima serata ricorrente
- Modalità "solo io" per scoperta personale fuori sessione di gruppo
- Rewind per swipe accidentali

---

## 5. Fonti dati

**IMDb non espone un'API pubblica gratuita.** I suoi dataset ufficiali sono scaricabili come file TSV per uso strettamente personale/non commerciale e non possono essere usati per alimentare un'app condivisa con altri; l'accesso via API è solo un prodotto commerciale a pagamento (AWS Data Exchange). Va quindi escluso come fonte diretta, nonostante l'idea originale.

Scelta effettiva:

- **TMDB (The Movie Database)** — fonte primaria. Gratuita per uso non commerciale, rate limit generoso (~40-50 req/s), copre poster, sinossi, cast, generi, trailer, e — tramite l'integrazione con JustWatch — la disponibilità streaming per regione. Richiede solo attribuzione visibile in UI ("Questo prodotto usa l'API TMDB ma non è approvato o certificato da TMDB").
- **OMDb** — fonte secondaria, solo per mostrare esplicitamente il voto IMDb accanto a quello TMDB (dato che OMDb aggrega anche i rating IMDb). Tier gratuito limitato a 1.000 richieste/giorno: da usare con cache aggressiva sul backend, mai chiamata diretta dal client per ogni card.

Entrambi i segreti vanno tenuti lato server (il Worker), mai esposti al client. Qui il Worker chiama TMDB solo alla creazione della stanza, con il token di lettura nell'header `Authorization`: non compare mai nell'indirizzo, nelle risposte né nel frontend.

---

## 6. Architettura tecnica

Tutto gira su Cloudflare, nel piano gratuito (vedi sotto, costo zero):

- **Worker con Static Assets** (`worker/index.ts`): serve `frontend/` così com'è (single-page application) e risponde a `/cinequorum/api/*`. L'app vive sotto `williamgiorno.dev/cinequorum/`: nel frontend gli indirizzi sono relativi alla pagina. Niente build: il frontend è JavaScript statico.
- **`POST /cinequorum/api/rooms`**: valida i filtri (`worker/filtri.ts`), chiama TMDB solo in quel momento (`worker/tmdb.ts`: `discover/movie` per il mazzo, poi `movie/:id/watch/providers` per ogni film, al massimo 30 chiamate), crea una stanza e le consegna config e mazzo. Il limite di creazione è per IP, con il binding Rate Limiting.
- **Durable Object `Room`** (`worker/room.ts`), una per stanza, con storage SQLite: config, mazzo, voti, match e film confermato. I client sono collegati via WebSocket con la Hibernation API (`GET /cinequorum/api/rooms/:id/ws`), quindi la stanza dorme quando nessuno vota.
- **Privacy**: un client riceve i propri voti e quante persone hanno votato ogni titolo, mai i voti degli altri né quanti sì ci sono prima del match. Lo spareggio dice solo quali film hanno avuto almeno un sì (in due si può intuire di chi) e quante persone devono ancora scegliere, mai chi ha scelto cosa. Il match lo calcola solo la stanza, con la regola unica di `frontend/shared/match.js`.
- **Identità**: un id casuale per browser, in `localStorage`, senza account.
- **Cronologia**: resta in `localStorage`, per browser (non condivisa tra browser).

## 7. Roadmap

1. **Fase 1 — MVP funzionante**: stanza, invito, swipe, match, integrazione TMDB
2. **Fase 2 — differenzianti**: cronologia, statistiche, mood, veto
3. **Fase 3 — rifinitura portfolio**: PWA, design system coerente, case study scritto (perché è utile documentare le decisioni di design sopra anche nella presentazione finale del progetto)

---

## 8. Riferimenti (prior art)

Utili da studiare per pattern UI/architetturali già validati:
- Reelgood *Swipe with Friends* — filtri per servizio streaming, nessuna registrazione
- KinoSwipe (github.com/Bergasha/kino-swipe) — self-hosted, integrazione TMDB, notifiche match con haptic feedback
- Cineswipe — open source, TMDB + JustWatch
- MovieMatch per Plex (github.com/LukeChannings/moviematch) — match ordinati per popolarità invece che soglia fissa

---

## Sviluppo, deploy, attribuzione, licenza

- Sviluppo locale e deploy su Cloudflare: vedi [SETUP.md](SETUP.md).
- Attribuzione: questo prodotto usa l'API TMDB ma non è approvato o certificato da TMDB. La stessa nota è in fondo alla sala e al riepilogo.
- Licenza: MIT, vedi [LICENSE](LICENSE).
- Fuori dalla MIT: [GSAP](https://gsap.com/community/standard-license/) (licenza gratuita «no charge» di Webflow, si installa da npm e non è nel repo), il carattere [Jost](https://fonts.google.com/specimen/Jost) (SIL Open Font License, da Google Fonts), dati e locandine di TMDB.
