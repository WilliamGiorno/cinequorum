// @ts-check
// Le funzioni pure del client sui film: quali restano da votare e come si descrivono.
// Le usa app.js, le prova test/mazzo.test.js.
(function () {
  "use strict";

  /** @typedef {import("../../tipi/modello").FilmMazzo} FilmMazzo */

  /**
   * I film ancora da votare: un film già in programma non si ripropone, nemmeno a chi non l'ha votato.
   * @param {FilmMazzo[]} mazzo
   * @param {FilmMazzo[]} match
   */
  function daVotare(mazzo, match) {
    return mazzo.filter((film) => film.status === "pending" && !match.some((m) => m.id === film.id));
  }

  /**
   * I film che "Rimescola il mazzo" rimette in gioco: né vinti né vietati.
   * @param {FilmMazzo[]} mazzo
   * @param {FilmMazzo[]} match
   */
  function rimescolabili(mazzo, match) {
    return mazzo.filter((film) => film.status !== "vetoed" && !match.some((m) => m.id === film.id));
  }

  /**
   * I dati di un film su una riga, saltando quelli che mancano: un film TMDB può non avere uno dei nostri generi.
   * @param {(string | false)[]} pezzi
   */
  function rigaDati(...pezzi) {
    return pezzi.filter(Boolean).join(" · ");
  }

  /**
   * Il genere più scelto, o null. I film senza genere non contano.
   * @param {{ genre: string }[]} film
   * @returns {string | null}
   */
  function generePiuScelto(film) {
    /** @type {Record<string, number>} */
    const conteggi = {};
    for (const { genre } of film) if (genre) conteggi[genre] = (conteggi[genre] ?? 0) + 1;
    return Object.entries(conteggi).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  /**
   * Gli anni dei filtri: ogni 5 dal 1970, più l'anno in corso.
   * @param {number} annoCorrente
   */
  function anniFiltro(annoCorrente) {
    const anni = [];
    for (let anno = 1970; anno < annoCorrente; anno += 5) anni.push(anno);
    return [...anni, annoCorrente];
  }

  /**
   * Il riepilogo degli anni scelti.
   * @param {number} da
   * @param {number} a
   * @param {number} annoCorrente
   */
  function riepilogoAnni(da, a, annoCorrente) {
    if (da === a) return `Solo il ${da}`;
    return a === annoCorrente ? `Dal ${da} a oggi` : `Dal ${da} al ${a}`;
  }

  const VOTI_MINIMI = 50; // con meno voti la media di TMDB dice poco: bastano pochi entusiasti per un 10

  /**
   * Il voto da mostrare sulla card ("8,4"), o null se i voti sono troppo pochi per fidarsi.
   * @param {{ voteAverage: number, voteTotal?: number }} film
   */
  function votoAffidabile({ voteAverage, voteTotal = 0 }) {
    return voteTotal >= VOTI_MINIMI && voteAverage > 0 ? voteAverage.toFixed(1).replace(".", ",") : null;
  }

  const api = { daVotare, rimescolabili, rigaDati, generePiuScelto, anniFiltro, riepilogoAnni, votoAffidabile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else /** @type {any} */ (globalThis).CQMazzo = api;
})();
