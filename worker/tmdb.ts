import type { FilmTmdb, FiltriStanza } from "../tipi/modello";

/** Tag dei generi dei filtri (vedi GENRES in frontend/app.js) con l'id genere TMDB. */
export const GENERI_TMDB: Record<string, number> = {
  azione: 28,
  commedia: 35,
  scifi: 878,
  drammatico: 18,
  animazione: 16,
};

/** Piattaforme dei filtri (vedi PROVIDERS in frontend/app.js) con l'id TMDB in Italia. */
export const PROVIDER_TMDB: Record<string, number> = {
  Netflix: 8,
  "Prime Video": 119,
  "Disney+": 337,
  NOW: 39,
};

const FILM_NEL_MAZZO = 20;
const MAX_PAGINE = 10; // 200 film guardati: oltre, l'host aspetterebbe troppo

const TAG_PER_GENERE_TMDB = Object.fromEntries(Object.entries(GENERI_TMDB).map(([tag, id]) => [id, tag]));

/** Il fallimento di una chiamata a TMDB: la stanza non si crea, il mazzo non è stato generato. */
export class ErroreTmdb extends Error {}

/**
 * Il mazzo di una stanza: TMDB `discover/movie` coi filtri dell'host, come prima della migrazione.
 * I titoli già visti insieme (`esclusi`) si tolgono; se ne restano meno di 20 si pesca nelle pagine successive.
 */
export async function cercaMazzo(
  filtri: Pick<FiltriStanza, "genres" | "providers" | "yearFrom" | "yearTo">,
  esclusi: number[],
  token: string,
  baseUrl: string,
): Promise<FilmTmdb[]> {
  const idGeneri = filtri.genres.map((tag) => GENERI_TMDB[tag]).filter(Boolean);
  const oggi = new Date().toISOString().slice(0, 10);
  const finoA = `${filtri.yearTo}-12-31`;
  const parametri = new URLSearchParams({
    language: "it-IT",
    sort_by: "popularity.desc",
    "primary_release_date.gte": `${filtri.yearFrom}-01-01`,
    "primary_release_date.lte": finoA < oggi ? finoA : oggi, // niente film non ancora usciti
    include_adult: "false",
  });
  if (idGeneri.length > 0) parametri.set("with_genres", idGeneri.join(","));
  if (filtri.providers.length > 0) {
    // "|" vuol dire OR: basta che il film sia su una delle piattaforme scelte
    parametri.set("with_watch_providers", filtri.providers.map((nome) => PROVIDER_TMDB[nome]).join("|"));
    parametri.set("watch_region", "IT");
  }

  const visti = new Set(esclusi); // anche i film già presi: TMDB può ripetere un titolo da una pagina all'altra
  const film: TmdbFilm[] = [];
  const scadenza = AbortSignal.timeout(10_000); // per tutte le pagine insieme
  for (let pagina = 1; pagina <= MAX_PAGINE && film.length < FILM_NEL_MAZZO; pagina++) {
    parametri.set("page", String(pagina));
    let corpo: TmdbDiscover;
    try {
      corpo = await leggiPagina(`${baseUrl}/discover/movie?${parametri}`, token, scadenza);
    } catch (errore) {
      if (film.length === 0) throw errore;
      console.error(`Mazzo più corto, pagina ${pagina}: ${errore}`);
      break; // meglio un mazzo corto di nessuna stanza
    }
    for (const trovato of corpo.results ?? []) {
      if (!visti.has(trovato.id)) film.push(trovato);
      visti.add(trovato.id);
    }
    if (pagina >= (corpo.total_pages ?? 1)) break;
  }

  return film
    .slice(0, FILM_NEL_MAZZO)
    .map((film) => ({
      id: film.id,
      title: film.title,
      overview: film.overview,
      posterPath: film.poster_path,
      releaseYear: (film.release_date || "").slice(0, 4),
      tag: film.genre_ids.map((id) => TAG_PER_GENERE_TMDB[id]).find(Boolean) ?? "",
      voteAverage: film.vote_average,
      voteTotal: film.vote_count,
    }));
}

async function leggiPagina(indirizzo: string, token: string, signal: AbortSignal): Promise<TmdbDiscover> {
  try {
    // il token sta nell'header, non nell'indirizzo: gli indirizzi finiscono in log e tracce
    const risposta = await fetch(indirizzo, { headers: { authorization: `Bearer ${token}` }, signal });
    if (!risposta.ok) throw new ErroreTmdb(`TMDB ha risposto ${risposta.status}`);
    return (await risposta.json()) as TmdbDiscover;
  } catch (errore) {
    if (errore instanceof ErroreTmdb) throw errore;
    throw new ErroreTmdb(`TMDB non raggiungibile: ${errore}`);
  }
}

/** La parte della risposta di TMDB `discover/movie` che usiamo. */
interface TmdbDiscover {
  results?: TmdbFilm[];
  total_pages?: number;
}

interface TmdbFilm {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  release_date?: string;
  genre_ids: number[];
  vote_average: number;
  vote_count: number;
}
