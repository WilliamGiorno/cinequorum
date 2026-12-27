// @ts-check
// La regola del match, in un solo punto. La usa il Durable Object della stanza
// (worker/room.ts). Nessun'altra parte del codice deve ricalcolare la soglia per conto suo.
//
// Contano tutti i membri della stanza, anche chi non ha ancora votato il titolo (issue #7):
// il match scatta appena i sì bastano, senza aspettare gli altri.
(function () {
  "use strict";

  /** @typedef {import("../../tipi/modello").Modo} Modo */

  /**
   * Quanti sì servono perché scatti il match in una stanza di `membri` persone.
   * Maggioranza assoluta: più della metà (2 su 2, 2 su 3, 3 su 4). Unanimità: tutti.
   * Da soli non c'è soglia raggiungibile: si decide almeno in due.
   * @param {Modo} modo
   * @param {number} membri
   * @returns {number}
   */
  function sogliaSi(modo, membri) {
    if (!Number.isInteger(membri) || membri < 2) return Infinity;
    return modo === "unanimita" ? membri : Math.floor(membri / 2) + 1;
  }

  /**
   * @param {{ modo: Modo, si: number, membri: number }} voto
   * @returns {boolean}
   */
  function isMatch({ modo, si, membri }) {
    return si >= sogliaSi(modo, membri);
  }

  const api = { sogliaSi, isMatch };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else /** @type {any} */ (globalThis).CQMatch = api;
})();
