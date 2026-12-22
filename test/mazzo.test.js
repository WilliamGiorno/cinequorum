// Quali film si ripropongono: mai quelli già vinti, mai quelli vietati.
const test = require("node:test");
const assert = require("node:assert/strict");
const { daVotare, rimescolabili } = require("../frontend/shared/mazzo.js");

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
