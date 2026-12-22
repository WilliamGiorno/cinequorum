import { DurableObject } from "cloudflare:workers";
import { isMatch } from "../frontend/shared/match.js";
import type { Conteggio, Decisione, FilmTmdb, FiltriStanza, MessaggioClient, MessaggioServer, Modo } from "../tipi/modello";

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

const LIMITE_MESSAGGIO = 2048;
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
   * @param request richiesta di upgrade da `GET /api/rooms/:id/ws`
   */
  async fetch(request: Request): Promise<Response> {
    // prima l'esistenza: il client rifà la richiesta senza upgrade per distinguere una stanza assente da un calo di rete
    if (!(await this.ctx.storage.get("config"))) return new Response("Stanza non trovata", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Atteso WebSocket", { status: 426 });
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
      if (!presente && entrati >= MAX_MEMBRI) return invia(ws, { tipo: "errore", motivo: `La sala è piena: al massimo ${MAX_MEMBRI} persone.` });
      ws.serializeAttachment({ uid: dati.uid, nome: dati.nome.trim().slice(0, 24) } satisfies Partecipante);
      this.ctx.storage.sql.exec("INSERT OR IGNORE INTO members (uid) VALUES (?)", dati.uid);
      return this.mandaStato(ws);
    }

    const partecipante = ws.deserializeAttachment() as Partecipante | null;
    if (!partecipante) return invia(ws, { tipo: "errore", motivo: "Entra in sala prima di votare." });
    const configurazione = await this.ctx.storage.get<ConfigurazioneStanza>("config");
    if (!configurazione) return;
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
      return this.inviaATutti({ tipo: "aggiornamento", partecipanti: this.nomi(), conteggi: this.conteggi() });
    }
    if (!DECISIONI.includes(dati.decisione)) return invia(ws, { tipo: "errore", motivo: "Decisione non valida." });

    // un voto ripetuto non cambia niente: niente scritture né messaggi a tutta la sala
    const [prima] = this.ctx.storage.sql
      .exec<{ decision: Decisione }>("SELECT decision FROM votes WHERE uid = ? AND movie_id = ?", partecipante.uid, dati.movieId)
      .toArray();
    if (prima?.decision === dati.decisione) return;

    this.ctx.storage.sql.exec(
      "INSERT INTO votes (uid, movie_id, decision) VALUES (?, ?, ?) ON CONFLICT (uid, movie_id) DO UPDATE SET decision = excluded.decision",
      partecipante.uid,
      dati.movieId,
      dati.decisione,
    );
    this.provaMatch(dati.movieId, configurazione.mode);
    this.inviaATutti({ tipo: "aggiornamento", partecipanti: this.nomi(), conteggi: this.conteggi() });
  }

  /** Quando uno esce, la poltrona si libera per gli altri. */
  async webSocketClose(ws: WebSocket): Promise<void> {
    this.inviaATutti({ tipo: "aggiornamento", partecipanti: this.nomi(ws), conteggi: this.conteggi() }, ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.inviaATutti({ tipo: "aggiornamento", partecipanti: this.nomi(ws), conteggi: this.conteggi() }, ws);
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
    const match = this.ctx.storage.sql.exec<{ movie_id: number; si: number; membri: number }>("SELECT movie_id, si, membri FROM matches").toArray();
    invia(ws, {
      tipo: "stanza",
      mode: configurazione.mode,
      filtri: configurazione.filtri,
      mazzo: configurazione.mazzo,
      partecipanti: this.nomi(),
      conteggi: this.conteggi(),
      match: match.map((riga) => ({ movieId: riga.movie_id, si: riga.si, membri: riga.membri })),
      tuoi: Object.fromEntries(tuoi.map((riga) => [String(riga.movie_id), riga.decision])),
    });
    this.inviaATutti({ tipo: "aggiornamento", partecipanti: this.nomi(), conteggi: this.conteggi() }, ws);
  }

  /** Se il titolo ha raggiunto la soglia e non è già un match, lo registra e lo annuncia a tutti. */
  private provaMatch(movieId: number, modo: Modo): void {
    const giaMatch = this.ctx.storage.sql.exec("SELECT 1 FROM matches WHERE movie_id = ?", movieId).toArray().length > 0;
    if (giaMatch) return;
    const { si } = this.ctx.storage.sql
      .exec<{ si: number }>("SELECT COUNT(*) AS si FROM votes WHERE movie_id = ? AND decision = 'rented'", movieId)
      .one();
    const { membri } = this.ctx.storage.sql.exec<{ membri: number }>("SELECT COUNT(*) AS membri FROM members").one();
    if (!isMatch({ modo, si, membri })) return;

    this.ctx.storage.sql.exec("INSERT INTO matches (movie_id, si, membri) VALUES (?, ?, ?)", movieId, si, membri);
    this.inviaATutti({ tipo: "match", movieId, si, membri });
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
    const persone = new Map<string, string>();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === escludi) continue;
      const partecipante = socket.deserializeAttachment() as Partecipante | null;
      if (partecipante) persone.set(partecipante.uid, partecipante.nome);
    }
    return [...persone.values()];
  }

  /** Solo a chi è entrato in sala: una connessione che non ha fatto `join` non riceve niente. */
  private inviaATutti(messaggio: MessaggioServer, escludi?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== escludi && socket.deserializeAttachment()) invia(socket, messaggio);
    }
  }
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
  if (dati.tipo === "annulla" && typeof dati.movieId === "number") return { tipo: "annulla", movieId: dati.movieId };
  return null;
}

function invia(ws: WebSocket, messaggio: MessaggioServer): void {
  try {
    ws.send(JSON.stringify(messaggio));
  } catch {
    // il socket è già chiuso: lo gestisce webSocketClose
  }
}
