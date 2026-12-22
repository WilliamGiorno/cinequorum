// La regola del match: maggioranza assoluta e unanimità, con 2, 3 e 4 persone.
const test = require("node:test");
const assert = require("node:assert/strict");
const { sogliaSi, isMatch } = require("../frontend/shared/match.js");

test("maggioranza: servono più della metà dei votanti", () => {
  assert.equal(sogliaSi("maggioranza", 2), 2);
  assert.equal(sogliaSi("maggioranza", 3), 2);
  assert.equal(sogliaSi("maggioranza", 4), 3);
});

test("unanimità: servono tutti i votanti", () => {
  assert.equal(sogliaSi("unanimita", 2), 2);
  assert.equal(sogliaSi("unanimita", 3), 3);
  assert.equal(sogliaSi("unanimita", 4), 4);
});

test("maggioranza con 2 persone: un sì solo non basta, due sì bastano", () => {
  assert.equal(isMatch({ modo: "maggioranza", si: 1, votanti: 2 }), false);
  assert.equal(isMatch({ modo: "maggioranza", si: 2, votanti: 2 }), true);
});

test("maggioranza con 3 persone: scatta al secondo sì", () => {
  assert.equal(isMatch({ modo: "maggioranza", si: 1, votanti: 3 }), false);
  assert.equal(isMatch({ modo: "maggioranza", si: 2, votanti: 3 }), true);
});

test("maggioranza con 4 persone: la metà esatta non basta", () => {
  assert.equal(isMatch({ modo: "maggioranza", si: 2, votanti: 4 }), false);
  assert.equal(isMatch({ modo: "maggioranza", si: 3, votanti: 4 }), true);
  assert.equal(isMatch({ modo: "maggioranza", si: 4, votanti: 4 }), true);
});

test("unanimità: basta un no per non fare match", () => {
  for (const votanti of [2, 3, 4]) {
    assert.equal(isMatch({ modo: "unanimita", si: votanti - 1, votanti }), false);
    assert.equal(isMatch({ modo: "unanimita", si: votanti, votanti }), true);
  }
});

test("senza votanti non c'è mai match", () => {
  assert.equal(isMatch({ modo: "maggioranza", si: 0, votanti: 0 }), false);
  assert.equal(isMatch({ modo: "unanimita", si: 0, votanti: 0 }), false);
});
