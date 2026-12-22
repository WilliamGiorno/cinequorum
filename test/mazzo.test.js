// Quali film si ripropongono (mai quelli già vinti o vietati) e come si descrivono.
const test = require("node:test");
const assert = require("node:assert/strict");
const { daVotare, rimescolabili, rigaDati, generePiuScelto, anniFiltro } = require("../frontend/shared/mazzo.js");

const film = (id, status) => ({ id, status });
const ids = (lista) => lista.map((f) => f.id);
const mazzo = [film(1, "pending"), film(2, "pending"), film(3, "passed"), film(4, "rented"), film(5, "vetoed")];

test("un film vinto grazie agli altri non resta da votare", () => {
  assert.deepEqual(ids(daVotare(mazzo, [])), [1, 2]);
  assert.deepEqual(ids(daVotare(mazzo, [mazzo[0]])), [2]);
});

test("rimescolare non riporta né i film vinti né quelli vietati", () => {
  assert.deepEqual(ids(rimescolabili(mazzo, [mazzo[0], mazzo[3]])), [2, 3]);
  assert.deepEqual(rimescolabili([film(1, "rented"), film(5, "vetoed")], [film(1, "rented")]), []);
});

test("un film senza genere non lascia puntini orfani né vince come genere", () => {
  assert.equal(rigaDati("", "2026", "★ 7.9"), "2026 · ★ 7.9");
  assert.equal(rigaDati("Commedia", "2006", false), "Commedia · 2006");
  assert.equal(generePiuScelto([{ genre: "" }, { genre: "" }, { genre: "Azione" }]), "Azione");
  assert.equal(generePiuScelto([{ genre: "" }]), null);
});

test("gli anni arrivano sempre a quello in corso, senza doppioni", () => {
  assert.deepEqual(anniFiltro(2026).slice(-3), [2020, 2025, 2026]);
  assert.deepEqual(anniFiltro(2025).slice(-2), [2020, 2025]);
});
