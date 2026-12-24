// Quali film si ripropongono (mai quelli già vinti o vietati) e come si descrivono.
const test = require("node:test");
const assert = require("node:assert/strict");
const { daVotare, rimescolabili, rigaDati, generePiuScelto, anniFiltro, riepilogoAnni, votoAffidabile, testoDove, doveBreve } = require("../frontend/shared/mazzo.js");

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

test("il riepilogo degli anni dice «a oggi» solo se arriva all'anno in corso", () => {
  assert.equal(riepilogoAnni(2000, 2026, 2026), "Dal 2000 a oggi");
  assert.equal(riepilogoAnni(1980, 1995, 2026), "Dal 1980 al 1995");
  assert.equal(riepilogoAnni(1995, 1995, 2026), "Solo il 1995");
});

test("il voto si mostra solo se abbastanza persone hanno votato", () => {
  assert.equal(votoAffidabile({ voteAverage: 8.44, voteTotal: 50 }), "8,4");
  assert.equal(votoAffidabile({ voteAverage: 10, voteTotal: 49 }), null);
  assert.equal(votoAffidabile({ voteAverage: 0, voteTotal: 0 }), null);
  assert.equal(votoAffidabile({ voteAverage: 8 }), null, "stanza creata prima che il dato esistesse");
});

test("dove si vede: prima l'abbonamento, poi il noleggio, e se non si sa lo si dice", () => {
  const casi = [
    [{ streaming: ["Netflix"], pagamento: ["Apple TV"] }, "Su Netflix", "Netflix"],
    [{ streaming: ["Netflix", "NOW"], pagamento: [] }, "Su Netflix o NOW", "Netflix"],
    [{ streaming: ["Netflix", "NOW", "HBO Max"], pagamento: [] }, "Su Netflix, NOW e altri", "Netflix"],
    [{ streaming: [], pagamento: ["Apple TV"] }, "A pagamento su Apple TV", "A pagamento"],
    [{ streaming: [], pagamento: ["Apple TV", "CHILI"] }, "A pagamento su Apple TV e altri", "A pagamento"],
    [{ streaming: [], pagamento: [] }, "Non risulta su nessuna piattaforma", "Non si sa dove"],
    [undefined, "Non sappiamo dove si vede", "Non si sa dove"],
  ];
  for (const [dove, frase, breve] of casi) {
    assert.equal(testoDove({ dove }), frase);
    assert.equal(doveBreve({ dove }), breve);
  }
});
