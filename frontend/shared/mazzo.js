// @ts-check
// Quali film del mazzo restano da votare. Funzioni pure, usate da app.js e provate in test/mazzo.test.js.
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

  const api = { daVotare, rimescolabili };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else /** @type {any} */ (globalThis).CQMazzo = api;
})();
