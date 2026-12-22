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

const TAG_PER_GENERE_TMDB = Object.fromEntries(Object.entries(GENERI_TMDB).map(([tag, id]) => [id, tag]));

/** Il fallimento di una chiamata a TMDB: la stanza non si crea, il mazzo non è stato generato. */
export class ErroreTmdb extends Error {}

/**
 * Il mazzo di una stanza: TMDB `discover/movie` coi filtri dell'host, come prima della migrazione.
 * I titoli già visti insieme (`esclusi`) si tolgono prima del taglio a 20.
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

  let corpo: TmdbDiscover;
  try {
    const risposta = await fetch(`${baseUrl}/discover/movie?${parametri}`, {
      // il token sta nell'header, non nell'indirizzo: gli indirizzi finiscono in log e tracce
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!risposta.ok) throw new ErroreTmdb(`TMDB ha risposto ${risposta.status}`);
    corpo = (await risposta.json()) as TmdbDiscover;
  } catch (errore) {
    if (errore instanceof ErroreTmdb) throw errore;
    throw new ErroreTmdb(`TMDB non raggiungibile: ${errore}`);
  }
  const escludi = new Set(esclusi);

  return (corpo.results ?? [])
    .filter((film) => !escludi.has(film.id))
    .slice(0, 20)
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
    vote_count: number;
  }>;
}
