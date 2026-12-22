import type { FilmTmdb } from "../tipi/modello";

const FINALISTI = 3;

/** I voti di un titolo che contano per lo spareggio. */
export interface VotiTitolo {
  movieId: number;
  si: number;
  veti: number;
}

/**
 * I film dello spareggio: i più votati con almeno un sì e nessun veto. A pari sì passa chi viene prima nel mazzo.
 * Escono in ordine di mazzo, non di voti: la classifica non deve trasparire.
 */
export function scegliFinalisti(mazzo: Pick<FilmTmdb, "id">[], voti: VotiTitolo[]): number[] {
  const posto = new Map(mazzo.map((film, i) => [film.id, i]));
  const perPosto = (a: number, b: number) => (posto.get(a) ?? 0) - (posto.get(b) ?? 0);
  return voti
    .filter(({ si, veti }) => si > 0 && veti === 0)
    .sort((a, b) => b.si - a.si || perPosto(a.movieId, b.movieId))
    .slice(0, FINALISTI)
    .map(({ movieId }) => movieId)
    .sort(perPosto);
}

/**
 * Il film più scelto. A parità si sorteggia fra i primi: decide il server, così l'esito è uno per tutti.
 * @param scelte un film per persona, almeno una
 * @param sorteggia un numero intero casuale da 0 a `n` escluso
 */
export function decidiVincitore(
  scelte: number[],
  sorteggia: (n: number) => number = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n,
): { vincitore: number; sorteggio: boolean } {
  const conteggi = new Map<number, number>();
  for (const film of scelte) conteggi.set(film, (conteggi.get(film) ?? 0) + 1);
  const massimo = Math.max(...conteggi.values());
  const primi = [...conteggi].filter(([, quanti]) => quanti === massimo).map(([film]) => film);
  return { vincitore: primi[primi.length === 1 ? 0 : sorteggia(primi.length)], sorteggio: primi.length > 1 };
}
