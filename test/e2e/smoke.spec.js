const { expect, test } = require("@playwright/test");
const { apriGiocatore, creaStanza, entra, titolo, poltrone } = require("./ui.js");

// Smoke: pagina, file, creazione della stanza e WebSocket. Con BASE_URL gira anche sul sito vero:
// lì crea una stanza sola e non vota.
test("smoke: la pagina si apre e due browser si vedono nella stessa sala", async ({ browser, request }) => {
  const html = await (await request.get("./")).text();
  for (const [, percorso] of html.matchAll(/(?:src|href)="([\w/]+\.(?:js|css))"/g)) {
    // un file mancante risponde comunque 200, con la home: conta il tipo
    expect((await request.get(percorso)).headers()["content-type"], percorso).toMatch(/javascript|css/);
  }

  const senzaBarra = await request.get("../cinequorum");
  expect(senzaBarra.url(), "senza la barra finale i file non si troverebbero").toMatch(/\/cinequorum\/$/);

  const host = await apriGiocatore(browser);
  const ospite = await apriGiocatore(browser);
  await entra(ospite, await creaStanza(host), "Giulia");
  for (const { pagina } of [host, ospite]) {
    await expect(poltrone(pagina)).toHaveCount(2);
    await expect(titolo(pagina)).toBeVisible();
  }
  expect(await titolo(ospite.pagina).textContent(), "stesso mazzo per tutti").toBe(await titolo(host.pagina).textContent());
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await Promise.all([host.contesto.close(), ospite.contesto.close()]);
});
