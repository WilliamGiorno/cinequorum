// Cloud Functions per CineQuorum.
//
// NON TESTATO dal vivo: scritto senza un progetto Firebase reale collegato
// (nessuna credenziale disponibile in questo ambiente). La logica è completa
// e coerente con le regole in ../../firestore.rules e col modello dati in
// README.md §6, ma va verificata con `firebase emulators:start` prima del
// primo deploy reale. Vedi ../../SETUP.md per i passaggi mancanti (login,
// collegamento progetto, chiave TMDB).

import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { isMatch } from "../../frontend/shared/match.js";
import type { FilmTmdb, FiltriStanza, Match, Mazzo, Modo, Stanza, Voto } from "../../tipi/modello";

initializeApp();
const db = getFirestore();

const TMDB_API_KEY = defineSecret("TMDB_API_KEY");

// Mappa i tag genere usati in frontend/app.js (GENRES) agli id genere TMDB reali.
const GENRE_TO_TMDB_ID: Record<string, number> = {
  azione: 28,
  commedia: 35,
  scifi: 878,
  drammatico: 18,
  animazione: 16,
};

const MODI: readonly Modo[] = ["maggioranza", "unanimita"];

// ---------------------------------------------------------------
// createRoom — issue #2 (metà backend) + #4 (integrazione TMDB)
// ---------------------------------------------------------------
//
// Riceve i filtri scelti nella schermata di creazione stanza
// (frontend/index.html #create-room-form), interroga TMDB una sola volta,
// salva il mazzo condiviso e la config della stanza, e mette in cache i
// dettagli dei film così il client non deve richiamare TMDB per ogni card.
export const createRoom = onCall<Partial<FiltriStanza> | undefined>({ secrets: [TMDB_API_KEY] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Serve l'auth anonima per creare una stanza.");
  }

  const { genres = [], yearFrom = 1970, yearTo = new Date().getFullYear(), providers = [], mode = "maggioranza" } = request.data ?? {};

  if (!MODI.includes(mode)) {
    throw new HttpsError("invalid-argument", "mode dev'essere 'maggioranza' o 'unanimita'.");
  }

  const movies = await discoverMovies({ genres, yearFrom, yearTo, apiKey: TMDB_API_KEY.value() });
  if (movies.length === 0) {
    throw new HttpsError("failed-precondition", "Nessun titolo TMDB corrisponde a questi filtri.");
  }

  const roomRef = db.collection("rooms").doc();
  const batch = db.batch();

  const stanza: Stanza = {
    hostUid: request.auth.uid,
    filters: { genres, yearFrom, yearTo, providers, mode },
    mode,
    createdAt: FieldValue.serverTimestamp(),
  };
  batch.set(roomRef, stanza);

  const mazzo: Mazzo = {
    movieIds: movies.map((m) => m.id),
    createdAt: FieldValue.serverTimestamp(),
  };
  batch.set(roomRef.collection("deck").doc("deck"), mazzo);

  // cache dei dettagli film: il client legge da qui, mai da TMDB direttamente
  movies.forEach((m) => {
    batch.set(db.collection("moviesCache").doc(String(m.id)), m, { merge: true });
  });

  await batch.commit();
  return { roomId: roomRef.id, deckSize: movies.length };
});

/** La parte della risposta di TMDB `discover/movie` che usiamo. */
interface TmdbDiscover {
  results?: Array<{
    id: number;
    title: string;
    overview: string;
    poster_path: string | null;
    release_date?: string;
    genre_ids: number[];
    vote_average: number;
  }>;
}

async function discoverMovies({ genres, yearFrom, yearTo, apiKey }: { genres: string[]; yearFrom: number; yearTo: number; apiKey: string }): Promise<FilmTmdb[]> {
  const genreIds = genres.map((g) => GENRE_TO_TMDB_ID[g]).filter(Boolean);
  const params = new URLSearchParams({
    api_key: apiKey,
    language: "it-IT",
    sort_by: "popularity.desc",
    "primary_release_date.gte": `${yearFrom}-01-01`,
    "primary_release_date.lte": `${yearTo}-12-31`,
    include_adult: "false",
  });
  if (genreIds.length > 0) params.set("with_genres", genreIds.join(","));

  const res = await fetch(`https://api.themoviedb.org/3/discover/movie?${params}`);
  if (!res.ok) {
    throw new HttpsError("unavailable", `TMDB ha risposto ${res.status}`);
  }
  const body = (await res.json()) as TmdbDiscover;

  return (body.results ?? []).slice(0, 20).map((m) => ({
    id: m.id,
    title: m.title,
    overview: m.overview,
    posterPath: m.poster_path,
    releaseYear: (m.release_date || "").slice(0, 4),
    genreIds: m.genre_ids,
    voteAverage: m.vote_average,
  }));
}

// ---------------------------------------------------------------
// calcolaMatch — issue #7 (logica di match lato server)
// ---------------------------------------------------------------
//
// Si attiva a ogni scrittura di uno swipe. La regola (maggioranza o unanimità)
// è quella di frontend/shared/match.js, la stessa che usa il client.
//
// ATTENZIONE, issue #7 (commento del 30 ottobre 2026): qui i "votanti" sono le persone che hanno già detto
// sì o no a questo film (README §3), non le persone in sala. Con questo
// denominatore il primo sì fa scattare il match. Va deciso chi conta come
// votante prima del primo deploy reale.
export const calcolaMatch = onDocumentWritten("rooms/{roomId}/swipes/{swipeId}", async (event) => {
  const { roomId } = event.params;
  const after = event.data?.after?.data() as Voto | undefined;
  if (!after) return; // swipe cancellato: non gestiamo la revoca del match, vedi nota sotto

  const { movieId } = after;

  const roomSnap = await db.collection("rooms").doc(roomId).get();
  if (!roomSnap.exists) return;
  const { mode } = roomSnap.data() as Stanza;

  const matchRef = db.collection("rooms").doc(roomId).collection("matches").doc(String(movieId));
  const alreadyMatched = (await matchRef.get()).exists;
  if (alreadyMatched) return; // un match trovato resta valido, non si ricalcola (README §3)

  const swipesForTitle = await db
    .collection("rooms")
    .doc(roomId)
    .collection("swipes")
    .where("movieId", "==", movieId)
    .get();

  const total = swipesForTitle.size;
  const yes = swipesForTitle.docs.filter((d) => (d.data() as Voto).decision === "rented").length;

  if (isMatch({ modo: mode, si: yes, votanti: total })) {
    const match: Match = {
      movieId,
      voteCount: yes,
      totalSwiped: total,
      matchedAt: FieldValue.serverTimestamp(),
    };
    await matchRef.set(match);
  }

  // Nota: se uno swipe viene cambiato (rewind, stretch goal README §4) da "sì" a "no"
  // DOPO che il match è già scattato, il match resta comunque valido per design —
  // vedi "Partecipanti in ritardo" in README §3, stesso principio si applica qui.
});
