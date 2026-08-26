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
| **Soglia di match** | Configurabile dall'host: *maggioranza assoluta* (default, >50% arrotondato per eccesso) o *unanimità*. Calcolata solo sui partecipanti che hanno effettivamente swipato quel titolo, non su tutti gli iscritti alla stanza. | Con 2 persone "più della metà" = 1, che è troppo permissivo; serve arrotondamento esplicito e un denominatore chiaro. |
| **Deck condiviso** | Generato **una sola volta** alla creazione della stanza (query TMDB con i filtri dell'host), stesso ordine per tutti. Non rigenerato per chi entra in ritardo. | Senza un mazzo condiviso e ordinato, due persone potrebbero non vedere mai lo stesso film nello stesso momento, rendendo il match improbabile. |
| **Partecipanti in ritardo** | Vedono il deck dal titolo corrente in avanti; i match già scattati restano validi. Il denominatore della soglia si ricalcola includendoli solo per gli swipe successivi al loro ingresso. | Evita di invalidare match già trovati quando qualcuno entra tardi. |
| **Privacy degli swipe** | I "no" e i "sì" individuali sono privati; solo l'host (opzionale) o nessuno vede chi ha votato cosa. Visibile solo il match aggregato. | Pattern standard nei prodotti esistenti, riduce l'attrito sociale dello swipe. |
| **Disponibilità streaming** | Filtro obbligatorio in fase di creazione stanza (via watch-provider di TMDB/JustWatch), non opzionale. | Senza, un match può risultare "introvabile" su qualsiasi piattaforma del gruppo — la lamentela più comune nei prodotti simili. |
| **Film già visti insieme** | Esclusi automaticamente dal deck se già "matchati" in una sessione precedente dello stesso gruppo ricorrente (vedi §4, cronologia). | Specifico per un gruppo fisso settimanale: senza, si ripropongono gli stessi titoli. |

---

## 4. Feature set

### MVP (necessario per una demo funzionante)
- Creazione stanza + link di invito, join senza account (solo nome)
- Filtri: genere, anno, servizio streaming
- Swipe realtime su deck condiviso
- Logica di match (maggioranza/unanimità) con notifica realtime
- Scheda film: poster, sinossi, rating, cast principale, trailer
- Riepilogo match a fine sessione

### V1 — differenzianti (quello che rende il progetto "da portfolio")
- **Cronologia serate**: ogni gruppo ricorrente ha uno storico di sessioni passate e match trovati
- **Esclusione automatica** dei film già visti insieme (da cronologia)
- **Statistiche di gruppo**: generi più matchati, "gusti" per membro, chi è più selettivo
- **Modalità mood** oltre ai filtri classici (es. "leggero", "intenso", "da piangere") mappata su combinazioni di generi/parole chiave TMDB
- **Veto**: un partecipante può escludere definitivamente un titolo dal deck della sessione corrente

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

Entrambe le chiavi API vanno tenute lato server (Cloud Function), mai esposte al client.

---

## 6. Architettura tecnica (proposta)

Stack suggerito, riusando l'esperienza già maturata su Taskira (Firebase + invito via link):

- **Firestore** — collezioni: `rooms/{roomId}`, `rooms/{roomId}/participants/{uid}`, `rooms/{roomId}/deck` (lista ordinata di ID TMDB), `rooms/{roomId}/swipes/{uid_movieId}`, `rooms/{roomId}/matches/{movieId}`
- **Auth anonima** per partecipante (nessuna registrazione, ma identità stabile per sessione)
- **Cloud Functions**: proxy verso TMDB/OMDb (nasconde le API key, applica cache), calcolo del match lato server (mai fidarsi del client per determinare se un match è scattato)
- **Firestore realtime listeners** per notificare gli swipe e i match a tutti i partecipanti connessi
- **Hosting** su Firebase Hosting, come già fatto per Taskira

---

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