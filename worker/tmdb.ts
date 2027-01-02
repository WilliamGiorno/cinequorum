import type { Disponibilita, FilmTmdb, FiltriStanza } from "../tipi/modello";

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
export class ErroreTmdb extends Error {
  constructor(messaggio: string, readonly stato?: number) {
    super(messaggio);
  }
}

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
  const idGeneri = filtri.genres.filter((tag) => Object.hasOwn(GENERI_TMDB, tag)).map((tag) => GENERI_TMDB[tag]);
  const oggi = new Date().toISOString().slice(0, 10);
  const finoA = `${filtri.yearTo}-12-31`;
  const parametri = new URLSearchParams({
    language: "it-IT",
    sort_by: "popularity.desc",
    "primary_release_date.gte": `${filtri.yearFrom}-01-01`,
    "primary_release_date.lte": finoA < oggi ? finoA : oggi, // niente film non ancora usciti
    include_adult: "false",
  });
  // "|" vuol dire OR: basta uno dei generi scelti, anche per i mood.
  if (idGeneri.length > 0) parametri.set("with_genres", idGeneri.join("|"));
  parametri.set("watch_region", "IT");
  // "|" vuol dire OR: basta che il film sia su una delle piattaforme scelte o, senza scelta, che si possa vedere a casa
  if (filtri.providers.length > 0) parametri.set("with_watch_providers", filtri.providers.map((nome) => PROVIDER_TMDB[nome]).join("|"));
  else parametri.set("with_watch_monetization_types", "flatrate|free|ads|rent|buy"); // via i film che sono solo al cinema

  const visti = new Set(esclusi); // anche i film già presi: TMDB può ripetere un titolo da una pagina all'altra
  const film: TmdbFilm[] = [];
  const scadenza = AbortSignal.timeout(10_000); // per tutte le pagine insieme
  for (let pagina = 1; pagina <= MAX_PAGINE && film.length < FILM_NEL_MAZZO; pagina++) {
    parametri.set("page", String(pagina));
    let corpo: TmdbDiscover;
    try {
      corpo = await leggi<TmdbDiscover>(`${baseUrl}/discover/movie?${parametri}`, token, scadenza);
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

  const scelti = film.slice(0, FILM_NEL_MAZZO);
  const attesa = AbortSignal.timeout(5_000); // sapere dove si vede è utile, ma la stanza nasce anche senza
  const dove = await Promise.all(scelti.map(({ id }) => cercaDove(id, filtri.providers, token, baseUrl, attesa)));
  return scelti.map((film, i) => ({
    id: film.id,
    title: film.title,
    overview: film.overview,
    posterPath: film.poster_path,
    releaseYear: (film.release_date || "").slice(0, 4),
    tag: film.genre_ids.map((id) => TAG_PER_GENERE_TMDB[id]).find(Boolean) ?? "",
    voteAverage: film.vote_average,
    voteTotal: film.vote_count,
    dove: dove[i],
  }));
}

/** Dove si vede un film in Italia, con le piattaforme del gruppo per prime. Senza risposta non si inventa niente. */
async function cercaDove(id: number, preferite: string[], token: string, baseUrl: string, signal: AbortSignal): Promise<Disponibilita | undefined> {
  try {
    const { results } = await leggi<TmdbProviders>(`${baseUrl}/movie/${id}/watch/providers`, token, signal);
    const { flatrate = [], free = [], ads = [], rent = [], buy = [] } = results?.IT ?? {};
    const primeLeNostre = (nomi: string[]) => [...nomi.filter((nome) => preferite.includes(nome)), ...nomi.filter((nome) => !preferite.includes(nome))];
    return { streaming: primeLeNostre(nomiPiattaforme([...flatrate, ...free, ...ads])), pagamento: nomiPiattaforme([...rent, ...buy]) };
  } catch (errore) {
    console.error(`Piattaforme del film ${id}: ${errore}`);
    return undefined;
  }
}

/** I nomi come li conosce chi guarda: niente doppioni con pubblicità, i canali dentro Prime Video detti per esteso. */
function nomiPiattaforme(piattaforme: { provider_name: string }[]): string[] {
  const nomi = piattaforme.map(({ provider_name }) => provider_name.replace(/( basic| Standard)? with Ads$/i, "").trim()).map((nome) => NOMI_PIATTAFORME[nome] ?? nome);
  const diretti = new Set(nomi.filter((nome) => !CANALE.test(nome)));
  const canali = nomi.map((nome) => nome.match(CANALE)?.[1]).filter((nome) => nome !== undefined && !diretti.has(nome));
  return [...new Set([...diretti, ...canali.map((nome) => `${nome} (canale Prime Video)`)])];
}
const CANALE = /^(.+) Amazon Channel$/;
const NOMI_PIATTAFORME: Record<string, string> = {
  "Amazon Prime Video": "Prime Video",
  "Disney Plus": "Disney+",
  "Now TV": "NOW",
  "Apple TV Store": "Apple TV",
  "Amazon Video": "Amazon",
};

async function leggi<T>(indirizzo: string, token: string, signal: AbortSignal): Promise<T> {
  try {
    // il token sta nell'header, non nell'indirizzo: gli indirizzi finiscono in log e tracce
    const risposta = await fetch(indirizzo, { headers: { authorization: `Bearer ${token}` }, signal });
    if (!risposta.ok) throw new ErroreTmdb(`TMDB ha risposto ${risposta.status}`, risposta.status);
    return (await risposta.json()) as T;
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

/** La parte di `movie/:id/watch/providers` che usiamo. */
interface TmdbProviders {
  results?: { IT?: Partial<Record<"flatrate" | "free" | "ads" | "rent" | "buy", { provider_name: string }[]>> };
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
