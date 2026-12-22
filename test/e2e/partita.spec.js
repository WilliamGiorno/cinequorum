const { expect, test } = require("@playwright/test");
const { apriGiocatore, creaStanza, entra, titolo, poltrone, vota, uid } = require("./ui.js");

/** Due giocatori isolati nella stessa sala: chi crea la stanza e chi entra dal link. */
async function salaPerDue(browser, opzioniOspite) {
  const host = await apriGiocatore(browser);
  const ospite = await apriGiocatore(browser, opzioniOspite);
  const link = await creaStanza(host);
  await entra(ospite, link, "Giulia");
  for (const { pagina } of [host, ospite]) await expect(poltrone(pagina)).toHaveCount(2);
  return { host, ospite, link };
}

const chiudi = (...giocatori) => Promise.all(giocatori.map((g) => g.contesto.close()));

test("due giocatori votano lo stesso film e arrivano al match insieme", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser, { viewport: { width: 390, height: 844 } });

  const punteggio = host.pagina.locator('.card[data-pos="sopra"] .punteggio');
  await expect(punteggio).toContainText("7,4");
  await vota(host.pagina, "Sì");
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect(punteggio, "solo tre voti su TMDB").toHaveText("Ancora pochi voti");
  await expect(ospite.pagina.locator("#fila")).toHaveAttribute("aria-label", /Hanno già votato questo film: 1/);
  await expect(ospite.pagina.locator("#proiezione"), "un sì su due non basta").toBeHidden();

  await vota(ospite.pagina, "Sì");
  for (const { pagina } of [host, ospite]) {
    await expect(pagina.locator("#p-titolo")).toHaveText("Alien");
    await expect(pagina.locator("#p-voti")).toHaveText("2 sì su 2. Maggioranza raggiunta.");
    await pagina.getByRole("button", { name: "Riaccendi le luci" }).click();
    await expect(pagina.locator("#match-list")).toContainText("Alien");
    await expect(titolo(pagina, "Il Grande Lebowski")).toBeVisible();
  }

  // agli altri arrivano solo i conteggi: mai l'identità né la decisione di un altro
  expect(ospite.ricevuti.join()).not.toContain(await uid(host.pagina));
  expect(ospite.ricevuti.join()).not.toMatch(/rented|passed|vetoed/);
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

test("riavvolgi ritira il voto, il veto resta dopo un ricaricamento", async ({ browser }) => {
  const { host, ospite, link } = await salaPerDue(browser);

  await vota(host.pagina, "Sì");
  await expect(ospite.pagina.locator("#fila")).toHaveAttribute("aria-label", /questo film: 1/);
  await expect(ospite.pagina.getByRole("button", { name: /Riavvolgi/ }), "non ha ancora votato").toBeDisabled();
  await host.pagina.getByRole("button", { name: /Riavvolgi/ }).click();
  await expect(titolo(host.pagina, "Alien")).toBeVisible();
  await expect(ospite.pagina.locator("#fila")).toHaveAttribute("aria-label", /questo film: 0/);

  await host.pagina.getByRole("button", { name: /Veto/ }).click();
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await entra(host, link, "Marco");
  for (const atteso of ["Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"]) {
    await expect(titolo(host.pagina, atteso)).toBeVisible();
    await vota(host.pagina, "No");
  }
  await host.pagina.getByRole("button", { name: "Rimescola il mazzo" }).click();
  await expect(host.pagina.locator("#stat-remaining"), "il film vietato non torna").toHaveText("5");
  await chiudi(host, ospite);
});

test("gli anni sono facoltativi e «da» non supera «a»", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Apri una stanza" }).click();
  await expect(page.getByText("Dal 2000 a oggi")).toBeVisible();
  await expect(page.locator("#year-from")).toBeHidden();
  await page.getByText("Cambia").click();
  await page.locator("#year-to").selectOption("2010");
  await expect(page.getByText("Dal 2000 al 2010")).toBeVisible();
  await expect(page.locator("#year-from").locator('option[value="2015"]')).toBeDisabled();
});

test("filtri troppo stretti: un messaggio chiaro e si può riprovare", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Apri una stanza" }).click();
  for (const genere of ["Azione", "Commedia", "Fantascienza", "Drammatico", "Animazione"]) await page.getByLabel(genere, { exact: true }).check();
  const apri = page.getByRole("button", { name: "Apri la stanza" });
  await apri.click();
  await expect(page.getByText("Nessun titolo TMDB corrisponde a questi filtri.")).toBeVisible();
  await expect(apri).toBeEnabled();
});
