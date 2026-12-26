// Il modello dati di CineQuorum, condiviso tra frontend e Worker (README §6).
// Solo tipi: questo file non finisce né nel browser né nel deploy.

/** Come si decide un match: i sì di più della metà dei membri della stanza, oppure di tutti. */
export type Modo = "maggioranza" | "unanimita";

/** Il voto su un titolo. "rented" è sì, "passed" è no, "vetoed" lo esclude per tutta la sala. */
export type Decisione = "rented" | "passed" | "vetoed";

/** I filtri scelti dall'host quando crea la stanza. */
export interface FiltriStanza {
  genres: string[];
  providers: string[];
  yearFrom: number;
  yearTo: number;
  mode: Modo;
  mood: string | null;
}

/** Un film del mazzo, come arriva da TMDB e come lo conosce il client. */
export interface FilmTmdb {
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  releaseYear: string;
  /** Tag del genere dei filtri (chiave di GENRES in frontend/app.js), "" se nessuno. */
  tag: string;
  voteAverage: number;
  /** Quante persone hanno votato su TMDB. */
  voteTotal: number;
  /** Dove si vede in Italia (dati JustWatch, via TMDB) quando è nata la stanza. Manca se TMDB non ha risposto. */
  dove?: Disponibilita;
}

/** Le piattaforme di un film in Italia. Tutte e due vuote: non risulta da nessuna parte. */
export interface Disponibilita {
  /** Compreso nell'abbonamento, o gratis. */
  streaming: string[];
  /** A noleggio o in vendita. */
  pagamento: string[];
}

/** Stato di un film per il client: quello che ha deciso chi guarda. */
export type StatoFilm = "pending" | Decisione;

/** Un film del mazzo nel client. */
export interface FilmMazzo extends FilmTmdb {
  key: string;
  genre: string;
  status: StatoFilm;
  voteCount?: number;
  /** Scelto allo spareggio, non con un match. */
  spareggio?: boolean;
}

/**
 * A che punto è lo spareggio, per chi lo riceve. C'è solo se non è scattato nessun match.
 * Non dice mai chi ha scelto cosa né quanti sì ha un film.
 */
export type StatoSpareggio =
  /** È entrata una persona sola: i suoi voti restano, ma non si decide niente finché non arriva qualcun altro. */
  | { fase: "solo" }
  /** Qualcuno deve finire il mazzo, o scegliere. `procedibile`: mancano solo persone uscite, si può andare avanti senza. */
  | { fase: "attesa"; mancano: number; procedibile: boolean }
  | { fase: "scelta"; mancano: number; procedibile: boolean; film: number[]; tua: number | null }
  | { fase: "deciso"; vincitore: number; sorteggio: boolean }
  /** Tutti hanno finito, ma nessun film ha un sì senza veti. */
  | { fase: "niente" };

/** Conteggio di un titolo: solo quanti hanno votato. I sì si scoprono con il match. */
export interface Conteggio {
  votanti: number;
}

/** Un match: il titolo ha raggiunto la soglia, con `si` voti a favore su `membri` persone nella stanza. */
export interface Match {
  movieId: number;
  si: number;
  membri: number;
}

/** La serata è chiusa: qualcuno ha confermato il film, per tutti. `da` è il nome di chi l'ha fatto. */
export interface Serata {
  movieId: number;
  da: string;
  /** L'ha confermato chi riceve il messaggio: il nome non basta, in sala possono esserci due Marco. */
  tua: boolean;
  /** Chi riceve era già in sala quando è stata chiusa: solo lui può riaprirla. */
  riapribile: boolean;
}

/** Messaggi dal client alla stanza (WebSocket). */
export type MessaggioClient =
  | { tipo: "join"; uid: string; nome: string }
  | { tipo: "swipe"; movieId: number; decisione: Decisione }
  | { tipo: "annulla"; movieId: number }
  /** Ritira i propri voti, tranne i veti e i film già vinti: il mazzo si rivota. */
  | { tipo: "rimescola" }
  | { tipo: "scelta"; movieId: number }
  | { tipo: "procedi" }
  /** Al ritorno sull'app: la stanza risponde solo a chi chiede, così si scopre una linea morta. */
  | { tipo: "presente" }
  /** «Guardiamo questo»: vale la prima, e chiude la serata per tutti. */
  | { tipo: "conferma"; movieId: number }
  /** «Torna in sala» a serata chiusa: si riapre per tutti, se c'eri quando è stata chiusa e il film è ancora quello. */
  | { tipo: "riapri"; movieId: number };

/** Messaggi dalla stanza al client (WebSocket). */
export type MessaggioServer =
  | {
      tipo: "stanza";
      mode: Modo;
      filtri: FiltriStanza;
      mazzo: FilmTmdb[];
      partecipanti: string[];
      conteggi: Record<string, Conteggio>;
      match: Match[];
      /** I voti di questo client soltanto: mai quelli degli altri. */
      tuoi: Record<string, Decisione>;
      spareggio: StatoSpareggio | null;
      serata: Serata | null;
    }
  | {
      tipo: "aggiornamento";
      partecipanti: string[];
      conteggi: Record<string, Conteggio>;
      spareggio: StatoSpareggio | null;
      serata: Serata | null;
      /** Il nome di chi ha appena riaperto la scelta. */
      riapertaDa?: string;
    }
  /** Un film ha fatto match, o a un film già vinto si è aggiunto un sì. */
  | { tipo: "match"; movieId: number; si: number; membri: number }
  | { tipo: "errore"; motivo: string; codice?: "piena" };
