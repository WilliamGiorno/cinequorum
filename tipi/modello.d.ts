// Il modello dati di CineQuorum, condiviso tra frontend e Cloud Functions (README §6).
// Solo tipi: questo file non finisce né nel browser né nel deploy.

/** Come si decide un match: più della metà dei votanti, oppure tutti. */
export type Modo = "maggioranza" | "unanimita";

/** Il voto su un titolo. I nomi vengono dal prototipo: "rented" è sì, "passed" è no. */
export type Decisione = "rented" | "passed";

/** I filtri scelti dall'host quando crea la stanza. */
export interface FiltriStanza {
  genres: string[];
  providers: string[];
  yearFrom: number;
  yearTo: number;
  mode: Modo;
  mood?: string | null;
}

/** `rooms/{roomId}` */
export interface Stanza {
  hostUid: string;
  filters: FiltriStanza;
  mode: Modo;
  createdAt: unknown;
}

/** `rooms/{roomId}/deck/deck`: il mazzo, generato una volta sola, uguale per tutti. */
export interface Mazzo {
  movieIds: number[];
  createdAt: unknown;
}

/** `moviesCache/{movieId}`: la scheda di un film come arriva da TMDB. */
export interface FilmTmdb {
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  releaseYear: string;
  genreIds: number[];
  voteAverage: number;
}

/** `rooms/{roomId}/swipes/{uid_movieId}`: privato, lo legge solo chi l'ha scritto. */
export interface Voto {
  uid: string;
  movieId: number;
  decision: Decisione;
}

/** `rooms/{roomId}/matches/{movieId}`: lo scrive solo la Cloud Function. */
export interface Match {
  movieId: number;
  voteCount: number;
  totalSwiped: number;
  matchedAt: unknown;
}

// ---- Prototipo client-side (frontend/app.js), finché il mazzo non arriva da Firestore ----

export type StatoFilm = "pending" | "passed" | "rented" | "vetoed";

export interface FilmCatalogo {
  key: string;
  title: string;
  genre: string;
  tag: string;
  year: number;
  runtime: string;
  synopsis: string;
}

export interface FilmMazzo extends FilmCatalogo {
  id: number;
  status: StatoFilm;
  /** Quanti degli altri in sala dicono sì: simulato. */
  othersYes: number;
  /** I sì raccolti, valorizzato quando scatta il match. */
  voteCount?: number;
}
