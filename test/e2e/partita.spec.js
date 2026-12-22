const { expect, test } = require("@playwright/test");
const { apriGiocatore, creaStanza, entra, titolo, poltrone, vota, uid } = require("./ui.js");

/** Due giocatori isolati nella stessa sala: chi crea la stanza e chi entra dal link. */
async function salaPerDue(browser, opzioniOspite, opzioniHost) {
  const host = await apriGiocatore(browser, opzioniHost);
  const ospite = await apriGiocatore(browser, opzioniOspite);
  const rete = await controllaRete(host.pagina);
  const link = await creaStanza(host);
  await entra(ospite, link, "Giulia");
  for (const { pagina } of [host, ospite]) await expect(poltrone(pagina)).toHaveCount(2);
  return { host, ospite, link, rete };
}

/** Il collegamento alla stanza, da far cadere a comando. Va chiesto prima di entrare. */
async function controllaRete(pagina) {
  const rete = { giu: false, cadi: () => {} };
  await pagina.routeWebSocket(/\/ws$/, (ws) => {
    if (rete.giu) return ws.close();
    const server = ws.connectToServer();
    rete.cadi = () => { server.close(); ws.close(); };
  });
  return rete;
}

const chiudi = (...giocatori) => Promise.all(giocatori.map((g) => g.contesto.close()));

test("due giocatori votano lo stesso film e arrivano al match insieme", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser, { viewport: { width: 390, height: 844 } }, { reducedMotion: "no-preference" }); // l'host vede le animazioni vere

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

test("se la connessione cade non si vota a vuoto, poi si riprende da dove si era", async ({ browser }) => {
  const host = await apriGiocatore(browser);
  const rete = await controllaRete(host.pagina);
  await creaStanza(host);
  await vota(host.pagina, "No");
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();

  rete.giu = true;
  rete.cadi();
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  await expect(host.pagina.getByRole("button", { name: "Sì", exact: true })).toBeDisabled();
  rete.giu = false;
  await expect(host.pagina.getByText("Connessione persa")).toBeHidden();
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await vota(host.pagina, "No");
  await expect(titolo(host.pagina, "Whiplash")).toBeVisible();
  await chiudi(host);
});

test("un link sbagliato lo dice", async ({ page }) => {
  await entra({ pagina: page }, `/?stanza=${"0".repeat(64)}`, "Ugo");
  await expect(page.getByRole("heading", { name: "Questa sala non esiste" })).toBeVisible();
  await page.getByRole("button", { name: "Torna alla home" }).click();
  await expect(page.getByRole("button", { name: "Apri una stanza" })).toBeVisible();
});

test("chi ha finito il mazzo vede arrivare il match degli altri", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  for (const atteso of ["Alien", "Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"]) {
    await expect(titolo(host.pagina, atteso)).toBeVisible();
    await vota(host.pagina, "Sì");
  }
  await expect(host.pagina.getByText("nessun match è scattato")).toBeVisible();
  await vota(ospite.pagina, "Sì");
  await expect(host.pagina.getByRole("button", { name: "Vedi il riepilogo" })).toBeVisible();
  await chiudi(host, ospite);
});

test("a mazzo finito senza match lo spareggio dà a tutti lo stesso film", async ({ browser }) => {
  const { host, ospite, rete } = await salaPerDue(browser, { viewport: { width: 390, height: 844 } }, { reducedMotion: "no-preference" });
  const film = ["Alien", "Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"];
  /** Un sì solo a testa, su film diversi. */
  const finisci = async ({ pagina }, preferito) => {
    for (const atteso of film) {
      await expect(titolo(pagina, atteso)).toBeVisible();
      await vota(pagina, atteso === preferito ? "Sì" : "No");
    }
  };
  await finisci(host, "Alien");
  await expect(host.pagina.getByText("Manca ancora 1 persona a finire.")).toBeVisible();
  await finisci(ospite, "Coco");

  for (const { pagina } of [host, ospite]) {
    await expect(pagina.getByRole("heading", { name: "Lo spareggio" })).toBeVisible();
    await expect(pagina.locator(".finalista")).toHaveText([/Alien/, /Coco/]);
    await expect(pagina.getByRole("button", { name: "Sì", exact: true }), "i comandi di voto spariscono").toBeHidden();
  }
  await host.pagina.getByRole("button", { name: "Alien" }).click();
  await expect(host.pagina.getByRole("button", { name: "Alien" })).toHaveAttribute("aria-pressed", "true");
  await expect(host.pagina.getByText("Manca ancora 1 persona a scegliere.")).toBeVisible();
  rete.giu = true;
  rete.cadi(); // l'host non c'è quando si decide: lo scopre al rientro
  await expect(ospite.pagina.locator("#fila .poltrona")).toHaveCount(1);
  await ospite.pagina.getByRole("button", { name: "Coco" }).click();
  await expect(ospite.pagina.locator("#p-voti")).toBeVisible();
  rete.giu = false;

  for (const { pagina } of [host, ospite]) await expect(pagina.locator("#p-voti")).toHaveText("Parità: ha deciso il sorteggio.");
  const vincitore = await host.pagina.locator("#p-titolo").textContent();
  await expect(ospite.pagina.locator("#p-titolo")).toHaveText(vincitore ?? "");
  await host.pagina.getByRole("button", { name: "Riaccendi le luci" }).click();
  await expect(host.pagina.locator("#match-list")).toContainText("allo spareggio");
  await host.pagina.getByRole("button", { name: "Vedi il riepilogo" }).click();
  await expect(host.pagina.locator("#summary-list")).toContainText(vincitore ?? "");
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});
