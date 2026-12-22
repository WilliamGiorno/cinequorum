// @ts-check
// La regola del match, in un solo punto. La usano il frontend (script classico: espone
// `CQMatch`) e la Cloud Function `calcolaMatch` (Node: `require`). Nessun'altra parte del
// codice deve ricalcolare la soglia per conto suo.
//
// La funzione decide SE i sì bastano, dato il numero di persone che contano per quel titolo.
// CHI conta (tutti i presenti in sala, o solo chi ha già votato) lo decide chi la chiama:
// vedi la issue #7 (commento del 30 ottobre 2026).
(function () {
  "use strict";

  /** @typedef {import("../../tipi/modello").Modo} Modo */

  /**
   * Quanti sì servono perché scatti il match, su `votanti` persone che contano per quel titolo.
   * Maggioranza assoluta: più della metà (2 su 2, 2 su 3, 3 su 4). Unanimità: tutti.
   * Senza votanti non c'è soglia raggiungibile.
   * @param {Modo} modo
   * @param {number} votanti
   * @returns {number}
   */
  function sogliaSi(modo, votanti) {
    if (!Number.isInteger(votanti) || votanti < 1) return Infinity;
    return modo === "unanimita" ? votanti : Math.floor(votanti / 2) + 1;
  }

  /**
   * @param {{ modo: Modo, si: number, votanti: number }} voto
   * @returns {boolean}
   */
  function isMatch({ modo, si, votanti }) {
    return si >= sogliaSi(modo, votanti);
  }

  const api = { sogliaSi, isMatch };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else /** @type {any} */ (globalThis).CQMatch = api;
})();
