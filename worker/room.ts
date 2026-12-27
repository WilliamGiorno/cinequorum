import { DurableObject } from "cloudflare:workers";
import { isMatch } from "../frontend/shared/match.js";
import type { Conteggio, Decisione, FilmTmdb, FiltriStanza, MessaggioClient, MessaggioServer, Modo, Serata, StatoSpareggio } from "../tipi/modello";
import { decidiVincitore, scegliFinalisti } from "./spareggio";

/** Quello che la stanza tiene di una creazione: config e mazzo, scritti una volta sola. */
export interface ConfigurazioneStanza {
  mode: Modo;
  filtri: FiltriStanza;
  mazzo: FilmTmdb[];
}

/** Chi è collegato su un WebSocket: il suo id stabile per la sessione e il nome sulla poltrona. */
interface Partecipante {
  uid: string;
  nome: string;
}

/** Lo spareggio in corso o finito. `scelte` va dall'uid al film: non esce mai dalla stanza. */
interface Spareggio {
  film: number[];
  scelte: Record<string, number>;
  esito: { vincitore: number; sorteggio: boolean } | null;
}

/** La serata chiusa. Gli uid non escono mai dalla stanza. Le stanze più vecchie hanno solo film e nome. */
interface SerataSalvata {
  movieId: number;
  da: string;
  uid?: string;
  /** Chi era già entrato: chi arriva dopo la vede ma non la riapre. */
  presenti?: string[];
}

const LIMITE_MESSAGGIO = 2048;
const MIN_MEMBRI = 2; // da soli non si decide: niente match né spareggio
const MAX_MEMBRI = 20;
const MAX_CONNESSIONI = 40; // qualche scheda in più a testa
const MAX_MESSAGGI = 60; // per connessione, ogni FINESTRA_MS: nessuno vota così in fretta
const FINESTRA_MS = 10_000;
const GIORNO_MS = 24 * 60 * 60 * 1000;
const DURATA_STANZA_MS = 30 * GIORNO_MS;
const RE_UID = /^[A-Za-z0-9-]{8,64}$/;
const DECISIONI: readonly Decisione[] = ["rented", "passed", "vetoed"];

/**
 * Una stanza di CineQuorum: un Durable Object per stanza, con i voti in SQLite e i client
 * collegati via WebSocket (Hibernation API, così la stanza dorme quando nessuno swipa).
 *
 * Privacy (README §3): un client riceve solo i propri voti e i conteggi aggregati per titolo.
 * Il match si calcola qui, con la stessa regola di frontend/shared/match.js.
 */
export class Room extends DurableObject<Env> {
  /** Messaggi recenti per connessione. Sta in memoria: se la stanza dorme si azzera, ma allora nessuno sta scrivendo. */
  private readonly ritmo = new WeakMap<WebSocket, { inizio: number; quanti: number }>();

  /**
   * Salva config e mazzo della stanza. Si può fare una volta sola: il mazzo non si rigenera.
   * @param configurazione mode, filtri e film generati da TMDB
   */
  async inizializza(configurazione: ConfigurazioneStanza): Promise<void> {
    if (await this.ctx.storage.get("config")) throw new Error("Stanza già inizializzata");
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS votes (uid TEXT NOT NULL, movie_id INTEGER NOT NULL, decision TEXT NOT NULL, PRIMARY KEY (uid, movie_id))",
    );
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS matches (movie_id INTEGER PRIMARY KEY, si INTEGER NOT NULL, membri INTEGER NOT NULL)");
    // chi è entrato resta membro anche se si disconnette: un calo di rete non deve abbassare la soglia
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS members (uid TEXT PRIMARY KEY)");
    await this.ctx.storage.put("config", configurazione);
    await this.ctx.storage.setAlarm(Date.now() + DURATA_STANZA_MS);
  }

  /** La stanza è scaduta: si cancella tutto. Se c'è ancora qualcuno in sala si riprova il giorno dopo. */
  async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) return this.ctx.storage.setAlarm(Date.now() + GIORNO_MS);
    await this.ctx.storage.deleteAll();
  }

  /**
   * Il WebSocket di una stanza esistente. Senza config la stanza non esiste.
   * @param request richiesta di upgrade da `GET /cinequorum/api/rooms/:id/ws`
   */
  async fetch(request: Request): Promise<Response> {
    // prima l'esistenza: il client rifà la richiesta senza upgrade per distinguere una stanza assente da un calo di rete
    if (!(await this.ctx.storage.get("config"))) return new Response("Stanza non trovata", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response(null, { status: 204 }); // solo per sapere se la stanza esiste
    if (this.ctx.getWebSockets().length >= MAX_CONNESSIONI) return new Response("Troppe connessioni a questa stanza", { status: 503 });

    const coppia = new WebSocketPair();
    this.ctx.acceptWebSocket(coppia[1]);
    return new Response(null, { status: 101, webSocket: coppia[0] });
  }

  /**
   * Un messaggio dal client: `join` per entrare in sala, `swipe` per votare, `annulla` per ritirare un voto.
   * @param ws il WebSocket del client
   * @param messaggio il testo JSON ricevuto, da controllare
   */
  async webSocketMessage(ws: WebSocket, messaggio: string | ArrayBuffer): Promise<void> {
    if (this.troppiMessaggi(ws)) return ws.close(1008, "Troppi messaggi");
    const dati = leggiMessaggio(messaggio);
    if (!dati) return invia(ws, { tipo: "errore", motivo: "Messaggio non valido." });

    if (dati.tipo === "join") {
      if (!RE_UID.test(dati.uid) || dati.nome.trim().length === 0) {
        return invia(ws, { tipo: "errore", motivo: "Serve un nome e un id client valido." });
      }
      const giaEntrato = ws.deserializeAttachment() as Partecipante | null;
      if (giaEntrato && giaEntrato.uid !== dati.uid) {
        return invia(ws, { tipo: "errore", motivo: "Questa connessione è già entrata con un altro id." });
      }
      const { entrati, presente } = this.ctx.storage.sql
        .exec<{ entrati: number; presente: number }>("SELECT COUNT(*) AS entrati, COALESCE(SUM(uid = ?), 0) AS presente FROM members", dati.uid)
        .one();
      if (!presente && entrati >= MAX_MEMBRI) return invia(ws, { tipo: "errore", codice: "piena", motivo: `La sala è piena: al massimo ${MAX_MEMBRI} persone.` });
      ws.serializeAttachment({ uid: dati.uid, nome: dati.nome.trim().slice(0, 24) } satisfies Partecipante);
      this.ctx.storage.sql.exec("INSERT OR IGNORE INTO members (uid) VALUES (?)", dati.uid);
      return this.mandaStato(ws);
    }

    const partecipante = ws.deserializeAttachment() as Partecipante | null;
    if (!partecipante) return invia(ws, { tipo: "errore", motivo: "Entra in sala prima di votare." });
    const configurazione = await this.ctx.storage.get<ConfigurazioneStanza>("config");
    if (!configurazione) return;
    if (dati.tipo === "presente") return this.aggiornaTutti(undefined, false, undefined, ws);
    // il client aspetta sempre una risposta: se un messaggio non cambia niente lo si dice solo a lui.
    // Chi credeva di aver ritirato dei voti riceve lo stato completo.
    const senzaEffetto = () =>
      dati.tipo === "rimescola" || dati.tipo === "annulla" ? this.mandaStato(ws) : this.aggiornaTutti(undefined, false, undefined, ws);
    const serata = this.serata();
    if (dati.tipo === "conferma") {
      if (!this.haVinto(dati.movieId)) return invia(ws, { tipo: "errore", motivo: "Questo film non è in programma." });
      // due conferme quasi insieme: vale la prima, e chi arriva dopo riceve quella
      if (!serata) {
        const presenti = this.ctx.storage.sql.exec<{ uid: string }>("SELECT uid FROM members").toArray().map(({ uid }) => uid);
        this.ctx.storage.kv.put("serata", { movieId: dati.movieId, da: partecipante.nome, uid: partecipante.uid, presenti } satisfies SerataSalvata);
      }
      return this.aggiornaTutti();
    }
    if (dati.tipo === "riapri") {
      // intanto qualcuno può aver confermato un altro film: quello non si tocca
      if (serata?.movieId !== dati.movieId) return this.aggiornaTutti();
      if (!serataPer(serata, partecipante.uid)?.riapribile) return invia(ws, { tipo: "errore", motivo: "La scelta la riapre solo chi c'era." });
      this.ctx.storage.kv.delete("serata");
      return this.aggiornaTutti(undefined, false, partecipante.nome);
    }
    if (serata) return senzaEffetto(); // a serata chiusa non si vota: prima si riapre
    if (dati.tipo === "procedi") {
      this.avanzaSpareggio(configurazione.mazzo, true);
      return this.aggiornaTutti();
    }
    const spareggio = this.ctx.storage.kv.get<Spareggio>("spareggio");
    if (dati.tipo === "scelta") {
      if (spareggio?.esito) return senzaEffetto(); // un secondo tocco arrivato a cose fatte
      if (!spareggio || !spareggio.film.includes(dati.movieId)) {
        return invia(ws, { tipo: "errore", motivo: "Questa scelta non vale per lo spareggio." });
      }
      if (spareggio.scelte[partecipante.uid] === dati.movieId) return senzaEffetto();
      spareggio.scelte[partecipante.uid] = dati.movieId;
      this.ctx.storage.kv.put("spareggio", spareggio);
      this.avanzaSpareggio(configurazione.mazzo);
      return this.aggiornaTutti();
    }
    // il mazzo è chiuso finché lo spareggio non decide: niente match a sorpresa
    if (spareggio && !spareggio.esito) return senzaEffetto();
    if (dati.tipo === "rimescola") {
      this.ctx.storage.sql.exec(
        "DELETE FROM votes WHERE uid = ? AND decision != 'vetoed' AND movie_id NOT IN (SELECT movie_id FROM matches)",
        partecipante.uid,
      );
      return this.aggiornaTutti();
    }
    if (!Number.isSafeInteger(dati.movieId) || !configurazione.mazzo.some((film) => film.id === dati.movieId)) {
      return invia(ws, { tipo: "errore", motivo: "Questo titolo non è nel mazzo." });
    }
    if (dati.tipo === "annulla") {
      // un match già scattato resta valido, con i voti che l'hanno deciso
      this.ctx.storage.sql.exec(
        "DELETE FROM votes WHERE uid = ? AND movie_id = ? AND movie_id NOT IN (SELECT movie_id FROM matches)",
        partecipante.uid,
        dati.movieId,
      );
      this.provaMatch(dati.movieId, configurazione.mode); // ritirato un veto, i sì degli altri possono già bastare
      return this.aggiornaTutti();
    }
    if (!DECISIONI.includes(dati.decisione)) return invia(ws, { tipo: "errore", motivo: "Decisione non valida." });

    // un voto ripetuto non cambia niente: niente scritture né messaggi a tutta la sala
    const [prima] = this.ctx.storage.sql
      .exec<{ decision: Decisione }>("SELECT decision FROM votes WHERE uid = ? AND movie_id = ?", partecipante.uid, dati.movieId)
      .toArray();
    if (prima?.decision === dati.decisione) return senzaEffetto();

    this.ctx.storage.sql.exec(
      "INSERT INTO votes (uid, movie_id, decision) VALUES (?, ?, ?) ON CONFLICT (uid, movie_id) DO UPDATE SET decision = excluded.decision",
      partecipante.uid,
      dati.movieId,
      dati.decisione,
    );
    this.provaMatch(dati.movieId, configurazione.mode);
    this.avanzaSpareggio(configurazione.mazzo);
    this.aggiornaTutti();
  }

  /** Quando uno esce, la poltrona si libera per gli altri. */
  async webSocketClose(ws: WebSocket): Promise<void> {
    this.aggiornaTutti(ws, true);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.aggiornaTutti(ws, true);
  }

  private troppiMessaggi(ws: WebSocket): boolean {
    const ora = Date.now();
    const ritmo = this.ritmo.get(ws);
    if (!ritmo || ora - ritmo.inizio > FINESTRA_MS) {
      this.ritmo.set(ws, { inizio: ora, quanti: 1 });
      return false;
    }
    return ++ritmo.quanti > MAX_MESSAGGI;
  }

  /** Lo stato completo per chi è appena entrato: il mazzo, chi c'è, i conteggi, i match, i suoi voti. */
  private async mandaStato(ws: WebSocket): Promise<void> {
    const configurazione = await this.ctx.storage.get<ConfigurazioneStanza>("config");
    const partecipante = ws.deserializeAttachment() as Partecipante;
    if (!configurazione) return;
    const tuoi = this.ctx.storage.sql
      .exec<{ movie_id: number; decision: Decisione }>("SELECT movie_id, decision FROM votes WHERE uid = ?", partecipante.uid)
      .toArray();
    // in ordine di arrivo, uguale per tutti: la tabella li tiene in ordine di id
    const ordine = this.ctx.storage.kv.get<number[]>("ordineMatch") ?? [];
    const match = this.ctx.storage.sql
      .exec<{ movie_id: number; si: number; membri: number }>("SELECT movie_id, si, membri FROM matches")
      .toArray()
      .sort((a, b) => ordine.indexOf(a.movie_id) - ordine.indexOf(b.movie_id));
    invia(ws, {
      tipo: "stanza",
      mode: configurazione.mode,
      filtri: configurazione.filtri,
      mazzo: configurazione.mazzo,
      partecipanti: this.nomi(),
      conteggi: this.conteggi(),
      match: match.map((riga) => ({ movieId: riga.movie_id, si: riga.si, membri: riga.membri })),
      tuoi: Object.fromEntries(tuoi.map((riga) => [String(riga.movie_id), riga.decision])),
      spareggio: this.statoSpareggio(configurazione.mazzo)?.(partecipante.uid) ?? null,
      serata: serataPer(this.serata(), partecipante.uid),
    });
    this.aggiornaTutti(ws);
  }

  /** Se il titolo ha raggiunto la soglia e non ha veti lo registra e lo annuncia a tutti. Se è già un match, un sì in più cambia solo il conteggio. */
  private provaMatch(movieId: number, modo: Modo): void {
    const [vinto] = this.ctx.storage.sql.exec<{ si: number; membri: number }>("SELECT si, membri FROM matches WHERE movie_id = ?", movieId).toArray();
    const { si, veti } = this.ctx.storage.sql
      .exec<{ si: number; veti: number }>(
        "SELECT COUNT(CASE WHEN decision = 'rented' THEN 1 END) AS si, COUNT(CASE WHEN decision = 'vetoed' THEN 1 END) AS veti FROM votes WHERE movie_id = ?",
        movieId,
      )
      .one();
    if (vinto) {
      if (si <= vinto.si) return;
      const membri = Math.max(si, vinto.membri); // chi è entrato dopo può aver detto sì: mai «3 sì su 2»
      this.ctx.storage.sql.exec("UPDATE matches SET si = ?, membri = ? WHERE movie_id = ?", si, membri, movieId);
      return this.inviaATutti({ tipo: "match", movieId, si, membri });
    }
    if (veti > 0) return;
    const membri = this.membri();
    if (!isMatch({ modo, si, membri })) return;

    this.ctx.storage.sql.exec("INSERT INTO matches (movie_id, si, membri) VALUES (?, ?, ?)", movieId, si, membri);
    this.ctx.storage.kv.put("ordineMatch", [...(this.ctx.storage.kv.get<number[]>("ordineMatch") ?? []), movieId]);
    this.inviaATutti({ tipo: "match", movieId, si, membri });
  }

  /**
   * Chi non ha ancora finito il mazzo o, a spareggio aperto, non ha ancora scelto.
   * `procedibile` se mancano solo persone uscite: chi c'è può andare avanti senza aspettarle.
   */
  private chiManca(film: number, spareggio?: Spareggio, escludi?: WebSocket): { mancano: number; procedibile: boolean } {
    const presenti = new Set(this.presenti(escludi).keys());
    const mancanti = this.ctx.storage.sql
      .exec<{ uid: string; votati: number }>("SELECT uid, (SELECT COUNT(*) FROM votes WHERE votes.uid = members.uid) AS votati FROM members")
      .toArray()
      .filter(({ uid, votati }) => (spareggio ? !Object.hasOwn(spareggio.scelte, uid) : votati < film));
    const qualcunoHaFatto = !spareggio || Object.keys(spareggio.scelte).length > 0;
    return { mancano: mancanti.length, procedibile: mancanti.length > 0 && qualcunoHaFatto && !mancanti.some(({ uid }) => presenti.has(uid)) };
  }

  /**
   * Apre lo spareggio quando tutti hanno finito il mazzo senza match, e lo chiude quando tutti hanno scelto.
   * @param senzaChiEUscito chi è in sala ha chiesto di non aspettare le persone uscite
   */
  private avanzaSpareggio(mazzo: FilmTmdb[], senzaChiEUscito = false): void {
    let spareggio = this.ctx.storage.kv.get<Spareggio>("spareggio");
    if (spareggio?.esito || this.haMatch() || this.membri() < MIN_MEMBRI) return;
    const { mancano, procedibile } = this.chiManca(mazzo.length, spareggio);
    if (mancano > 0 && !(senzaChiEUscito && procedibile)) return;

    if (spareggio) {
      spareggio.esito = decidiVincitore(Object.values(spareggio.scelte));
    } else {
      const film = this.finalisti(mazzo);
      if (film.length === 0) return;
      spareggio = { film, scelte: {}, esito: film.length === 1 ? { vincitore: film[0], sorteggio: false } : null }; // uno solo ha già vinto
    }
    this.ctx.storage.kv.put("spareggio", spareggio);
  }

  private finalisti(mazzo: FilmTmdb[]): number[] {
    const voti = this.ctx.storage.sql
      .exec<{ movieId: number; si: number; veti: number }>(
        "SELECT movie_id AS movieId, SUM(decision = 'rented') AS si, SUM(decision = 'vetoed') AS veti FROM votes GROUP BY movie_id",
      )
      .toArray();
    return scegliFinalisti(mazzo, voti);
  }

  /** Il film confermato per stasera, o null finché la sala è aperta. */
  private serata(): SerataSalvata | null {
    return this.ctx.storage.kv.get<SerataSalvata>("serata") ?? null;
  }

  /** Il film è in programma: per un match, o per lo spareggio. */
  private haVinto(movieId: number): boolean {
    return (
      this.ctx.storage.kv.get<Spareggio>("spareggio")?.esito?.vincitore === movieId ||
      this.ctx.storage.sql.exec("SELECT 1 FROM matches WHERE movie_id = ?", movieId).toArray().length > 0
    );
  }

  /** Quante persone sono entrate, anche se poi sono uscite. */
  private membri(): number {
    return this.ctx.storage.sql.exec<{ membri: number }>("SELECT COUNT(*) AS membri FROM members").one().membri;
  }

  private haMatch(): boolean {
    return this.ctx.storage.sql.exec("SELECT 1 FROM matches LIMIT 1").toArray().length > 0;
  }

  /** Lo stato dello spareggio, da completare con l'uid di chi lo riceve: ognuno vede solo la propria scelta. */
  private statoSpareggio(mazzo: FilmTmdb[], escludi?: WebSocket): ((uid: string) => StatoSpareggio) | null {
    const spareggio = this.ctx.storage.kv.get<Spareggio>("spareggio");
    if (spareggio?.esito) {
      const { esito } = spareggio;
      return () => ({ fase: "deciso", ...esito });
    }
    if (this.haMatch()) return null;
    if (this.membri() < MIN_MEMBRI) return () => ({ fase: "solo" });
    const manca = this.chiManca(mazzo.length, spareggio, escludi);
    if (spareggio) return (uid) => ({ fase: "scelta", ...manca, film: spareggio.film, tua: Object.hasOwn(spareggio.scelte, uid) ? spareggio.scelte[uid] : null });
    // se manca solo chi è uscito e non c'è un film in gara, andare avanti senza non servirebbe
    const niente = manca.mancano === 0 || (manca.procedibile && this.finalisti(mazzo).length === 0);
    return () => (niente ? { fase: "niente" } : { fase: "attesa", ...manca });
  }

  /** Chi c'è, i conteggi e lo spareggio, a tutti quelli entrati. `esce`: `escludi` sta lasciando la sala. */
  private aggiornaTutti(escludi?: WebSocket, esce = false, riapertaDa?: string, solo?: WebSocket): void {
    const uscente = esce ? escludi : undefined;
    const partecipanti = this.nomi(uscente);
    const conteggi = this.conteggi();
    const mazzo = this.ctx.storage.kv.get<ConfigurazioneStanza>("config")?.mazzo ?? [];
    const spareggio = this.statoSpareggio(mazzo, uscente);
    const serata = this.serata();
    for (const socket of solo ? [solo] : this.ctx.getWebSockets()) {
      const partecipante = socket.deserializeAttachment() as Partecipante | null;
      if (socket !== escludi && partecipante) {
        invia(socket, {
          tipo: "aggiornamento",
          partecipanti,
          conteggi,
          spareggio: spareggio?.(partecipante.uid) ?? null,
          serata: serataPer(serata, partecipante.uid),
          riapertaDa,
        });
      }
    }
  }

  /** Quanti hanno votato ogni titolo. I sì non si mandano: in due rivelerebbero il voto dell'altro. */
  private conteggi(): Record<string, Conteggio> {
    const righe = this.ctx.storage.sql
      .exec<{ movie_id: number; votanti: number }>("SELECT movie_id, COUNT(*) AS votanti FROM votes GROUP BY movie_id")
      .toArray();
    return Object.fromEntries(righe.map((riga) => [String(riga.movie_id), { votanti: riga.votanti }]));
  }

  /** I nomi delle poltrone occupate, un nome per persona. `escludi` è il socket che sta uscendo. */
  private nomi(escludi?: WebSocket): string[] {
    return [...this.presenti(escludi).values()];
  }

  /** Chi è collegato adesso: uid e nome. */
  private presenti(escludi?: WebSocket): Map<string, string> {
    const persone = new Map<string, string>();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === escludi) continue;
      const partecipante = socket.deserializeAttachment() as Partecipante | null;
      if (partecipante) persone.set(partecipante.uid, partecipante.nome);
    }
    return persone;
  }

  /** Solo a chi è entrato in sala: una connessione che non ha fatto `join` non riceve niente. */
  private inviaATutti(messaggio: MessaggioServer, escludi?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== escludi && socket.deserializeAttachment()) invia(socket, messaggio);
    }
  }
}

/** La serata come la vede una persona, senza gli uid degli altri. */
function serataPer(serata: SerataSalvata | null, uid: string): Serata | null {
  return serata && { movieId: serata.movieId, da: serata.da, tua: serata.uid === uid, riapribile: serata.presenti?.includes(uid) ?? true };
}

/** Il messaggio del client, se ha la forma giusta. Il resto si scarta. */
function leggiMessaggio(messaggio: string | ArrayBuffer): MessaggioClient | null {
  if (typeof messaggio !== "string" || messaggio.length > LIMITE_MESSAGGIO) return null;
  let dati: Partial<MessaggioClient> & { tipo?: unknown; nome?: unknown; uid?: unknown; movieId?: unknown; decisione?: unknown };
  try {
    dati = JSON.parse(messaggio);
  } catch {
    return null;
  }
  if (typeof dati !== "object" || dati === null) return null;
  if (dati.tipo === "join" && typeof dati.uid === "string" && typeof dati.nome === "string") {
    return { tipo: "join", uid: dati.uid, nome: dati.nome };
  }
  if (dati.tipo === "swipe" && typeof dati.movieId === "number" && typeof dati.decisione === "string") {
    return { tipo: "swipe", movieId: dati.movieId, decisione: dati.decisione as Decisione };
  }
  if (dati.tipo === "scelta" && typeof dati.movieId === "number") return { tipo: "scelta", movieId: dati.movieId };
  if (dati.tipo === "procedi" || dati.tipo === "rimescola" || dati.tipo === "presente") return { tipo: dati.tipo };
  if ((dati.tipo === "annulla" || dati.tipo === "conferma" || dati.tipo === "riapri") && typeof dati.movieId === "number") {
    return { tipo: dati.tipo, movieId: dati.movieId };
  }
  return null;
}

function invia(ws: WebSocket, messaggio: MessaggioServer): void {
  try {
    ws.send(JSON.stringify(messaggio));
  } catch {
    // il socket è già chiuso: lo gestisce webSocketClose
  }
}
