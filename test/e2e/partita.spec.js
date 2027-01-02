const { expect, test } = require("@playwright/test");
const { apriGiocatore, creaStanza, entra, titolo, poltrone, vota, uid, nome } = require("./ui.js");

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
  const rete = { giu: false, muta: false, cadi: () => {} }; // muta: il collegamento sembra aperto, ma non passa niente
  await pagina.routeWebSocket(/\/ws$/, (ws) => {
    if (rete.giu) return ws.close();
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (!rete.muta) server.send(m); });
    server.onMessage((m) => { if (!rete.muta) ws.send(m); });
    rete.cadi = () => { server.close(); ws.close(); };
  });
  return rete;
}

const chiudi = (...giocatori) => Promise.all(giocatori.map((g) => g.contesto.close()));

test("due giocatori votano lo stesso film e arrivano al match insieme", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser, { viewport: { width: 390, height: 844 } }, { reducedMotion: "no-preference" }); // l'host vede le animazioni vere

  const punteggio = host.pagina.locator('.card[data-pos="sopra"] .punteggio');
  await expect(punteggio).toContainText("7,4");
  const sopra = host.pagina.locator('.card[data-pos="sopra"]');
  await expect(sopra.getByText("Una trama abbastanza lunga")).toBeHidden();
  await sopra.getByRole("button", { name: "Trama" }).click();
  await expect(sopra.getByText("Una trama abbastanza lunga")).toBeVisible();
  await sopra.getByRole("button", { name: "Chiudi" }).click();
  await vota(host.pagina, "Sì");
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect(punteggio, "solo tre voti su TMDB").toHaveText("Pochi voti");
  await expect(ospite.pagina.locator("#fila")).toHaveAttribute("aria-label", /Hanno già votato questo film: 1/);
  await expect(ospite.pagina.locator("#proiezione"), "un sì su due non basta").toBeHidden();

  await vota(ospite.pagina, "Sì");
  for (const { pagina } of [host, ospite]) {
    await expect(pagina.locator("#p-titolo")).toHaveText("Alien");
    await expect(pagina.locator("#p-voti")).toHaveText("2 sì su 2. Tutti d'accordo.");
    await expect(pagina.locator("#p-dove")).toHaveText("Su Netflix o Prime Video");
    await pagina.getByRole("button", { name: "Continua a votare" }).click();
    await expect(titolo(pagina, "Il Grande Lebowski")).toBeVisible();
    await pagina.getByRole("button", { name: /In programma/ }).click();
    await expect(pagina.getByRole("dialog").getByText("Alien")).toBeVisible();
    await pagina.getByRole("dialog").getByRole("button", { name: "Chiudi", exact: true }).click();
  }

  // "Guardiamo questo" mette in testa al riepilogo proprio il film sullo schermo
  await vota(host.pagina, "Sì");
  await vota(ospite.pagina, "Sì");
  await host.pagina.getByRole("button", { name: "Guardiamo questo" }).click();
  await expect(host.pagina.locator("#summary-list li")).toHaveText([/Il Grande Lebowski/]);
  await expect(host.pagina.getByText("Vi piaceva anche «Alien».")).toBeVisible();
  await expect(host.pagina.getByRole("link", { name: "Dove vederlo, Il Grande Lebowski: A pagamento su Apple TV e altri" })).toHaveAttribute("href", /\/movie\/301\/watch/);
  await expect(host.pagina.locator("#view-summary .fonte")).toBeVisible();

  // agli altri arrivano solo i conteggi: mai l'identità né la decisione di un altro
  expect(ospite.ricevuti.join()).not.toContain(await uid(host.pagina));
  expect(ospite.ricevuti.join()).not.toMatch(/rented|passed|vetoed/);
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

test("da soli si vota ma non si decide: i voti contano quando entra qualcuno", async ({ browser }) => {
  const host = await apriGiocatore(browser);
  const ospite = await apriGiocatore(browser);
  const link = await creaStanza(host);
  await host.pagina.reload();
  await expect(host.pagina.getByRole("heading", { name: "La sala è aperta" }), "chi torna da WhatsApp ritrova l'invito").toBeVisible();
  await host.pagina.getByRole("button", { name: "Inizia a votare" }).click();
  for (let i = 0; i < 6; i++) await vota(host.pagina, "Sì");
  await expect(host.pagina.getByRole("heading", { name: "Hai finito il mazzo" })).toBeVisible();
  await expect(host.pagina.getByText("serve almeno un'altra persona")).toBeVisible();
  await expect(host.pagina.locator("#zona-fine").getByRole("button", { name: "Invita il gruppo" })).toBeVisible();
  await expect(host.pagina.locator("#apri-programma"), "nessun film in programma").toBeHidden();

  await entra(ospite, link, "Giulia");
  await expect(host.pagina.getByText("Manca ancora 1 persona a finire.")).toBeVisible();
  await vota(ospite.pagina, "Sì");
  await expect(ospite.pagina.locator("#p-voti")).toHaveText("2 sì su 2. Tutti d'accordo.");
  await host.pagina.getByRole("button", { name: "Torna in sala" }).click();
  await expect(host.pagina.getByRole("button", { name: "Vedi il riepilogo" }).first()).toBeVisible();
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

test("«Guardiamo questo» chiude la serata per tutti, «Torna in sala» la riapre", async ({ browser }) => {
  const { host, ospite, rete } = await salaPerDue(browser, { viewport: { width: 390, height: 844 } });
  const stasera = (pagina) => expect(pagina.getByRole("heading", { name: "Stasera si guarda", exact: true })).toBeVisible();
  for (const voto of ["Alien", "Il Grande Lebowski"]) {
    for (const { pagina } of [host, ospite]) {
      await expect(titolo(pagina, voto)).toBeVisible();
      await vota(pagina, "Sì");
    }
    for (const { pagina } of [host, ospite]) await pagina.getByRole("button", { name: "Continua a votare" }).click();
  }

  // Giulia conferma dal biglietto mentre Marco sta votando
  await ospite.pagina.getByRole("button", { name: /In programma/ }).click();
  await ospite.pagina.getByRole("button", { name: "Guardiamo questo: Alien" }).click();
  for (const { pagina } of [host, ospite]) {
    await stasera(pagina);
    await expect(pagina.locator("#summary-list li")).toHaveText([/Alien/]);
  }
  await expect(host.pagina.locator("#summary-chi")).toHaveText("Confermato da Giulia, per tutti.");
  await expect(ospite.pagina.locator("#summary-chi")).toHaveText("Confermato da te, per tutti.");

  // Marco ci ripensa: Giulia resta sul riepilogo, ma sa che la scelta è riaperta
  await host.pagina.getByRole("button", { name: "Torna in sala" }).click();
  await expect(titolo(host.pagina, "Whiplash")).toBeVisible();
  await expect(ospite.pagina.getByRole("heading", { name: "In programma", exact: true })).toBeVisible();
  await expect(ospite.pagina.getByText("Marco ha riaperto la scelta")).toBeVisible();

  // Marco perde la rete proprio quando Giulia sceglie l'altro film: lo trova al rientro
  rete.giu = true;
  rete.cadi();
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  await ospite.pagina.getByRole("button", { name: "Guardiamo questo: Il Grande Lebowski" }).click();
  await stasera(ospite.pagina);
  rete.giu = false;
  await stasera(host.pagina);
  await expect(host.pagina.locator("#summary-list li")).toHaveText([/Il Grande Lebowski/]);
  await host.pagina.goBack();
  await expect(host.pagina.getByRole("heading", { name: "Stasera si guarda", exact: true }), "Indietro non riapre la sala a tutti").toBeVisible();
  expect([...host.errori.filter((e) => !/WebSocket/.test(e)), ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

const FILM = ["Alien", "Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"];
const continua = (pagina) => pagina.getByRole("button", { name: "Continua a votare" }).click();
/** Tutti dicono sì al film che hanno davanti, e poi tornano a votare. */
async function match(film, ...giocatori) {
  for (const { pagina } of giocatori) {
    await expect(titolo(pagina, film)).toBeVisible();
    await vota(pagina, "Sì");
  }
  for (const { pagina } of giocatori) await continua(pagina);
}
const centro = async (elemento) => {
  const { x, y, width, height } = await elemento.boundingBox();
  return [x + width / 2, y + height / 2];
};

test("al match le luci si spengono per tutta la sala, e il film che stai guardando non cambia", async ({ browser }) => {
  const { host, ospite, link } = await salaPerDue(browser);
  const terzo = await apriGiocatore(browser);
  await entra(terzo, link, "Bea");
  await expect(poltrone(terzo.pagina)).toHaveCount(3);

  await vota(host.pagina, "Sì");
  await expect(titolo(host.pagina, "Il Grande Lebowski"), "Marco è già al film dopo").toBeVisible();
  await vota(ospite.pagina, "Sì");
  for (const { pagina } of [host, ospite, terzo]) {
    await expect(pagina.locator("#p-titolo")).toHaveText("Alien");
    await expect(pagina.locator("#p-voti")).toHaveText("2 sì su 3. Maggioranza raggiunta.");
    await continua(pagina);
  }
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect(titolo(terzo.pagina, "Alien"), "Bea lo stava guardando").toBeVisible();
  await expect(terzo.pagina.getByRole("button", { name: "Veto" }), "ha già vinto").toBeDisabled();
  await vota(terzo.pagina, "Sì");
  await expect(titolo(terzo.pagina, "Il Grande Lebowski"), "il sì è andato al film giusto").toBeVisible();
  await expect(terzo.pagina.getByRole("button", { name: "Riavvolgi" }), "un match non si annulla").toBeDisabled();
  await expect(host.pagina.locator("#match-list"), "il suo sì si aggiunge al conteggio").toContainText("3 sì");
  await expect(host.pagina.locator("#proiezione"), "ma non riaccende la scena").toBeHidden();

  // un film ancora coperto esce dal mazzo
  await expect(terzo.pagina.locator('.card[data-pos="sotto"] .titolo')).toHaveText("Whiplash");
  for (const { pagina } of [host, ospite]) await vota(pagina, "No");
  for (const { pagina } of [host, ospite]) await vota(pagina, "Sì");
  await expect(terzo.pagina.locator("#p-titolo")).toHaveText("Whiplash");
  await continua(terzo.pagina);
  await expect(titolo(terzo.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect(terzo.pagina.locator('.card[data-pos="sotto"] .titolo')).toHaveText("Coco");
  expect([...host.errori, ...ospite.errori, ...terzo.errori]).toEqual([]);
  await chiudi(host, ospite, terzo);
});

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`al match chi sta toccando Sì non conferma il film senza volerlo (movimento: ${reducedMotion})`, async ({ browser }) => {
    const { host, ospite } = await salaPerDue(browser, {}, { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion });
    await vota(host.pagina, "Sì");
    await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
    const si = await centro(host.pagina.getByRole("button", { name: "Sì", exact: true }));
    await vota(ospite.pagina, "Sì");
    await expect(host.pagina.locator("#proiezione")).toBeVisible();
    for (const attesa of reducedMotion === "reduce" ? [0, 200] : [0, 300, 400, 500]) {
      await host.pagina.waitForTimeout(attesa);
      await host.pagina.touchscreen.tap(...si);
    }
    await expect(ospite.pagina.locator("#p-titolo")).toHaveText("Alien");
    await continua(host.pagina);
    await expect(titolo(host.pagina, "Il Grande Lebowski"), "e non ha votato alla cieca").toBeVisible();
    await expect(ospite.pagina.getByText("Confermato da Marco"), "la serata è ancora aperta").toBeHidden();
    await chiudi(host, ospite);
  });
}

for (const voto of ["No", "Sì"]) {
  test(`a mazzo finito un tocco in più su ${voto} non rivota e non annulla`, async ({ browser }) => {
    const { host: { pagina }, host, ospite } = await salaPerDue(browser, {}, { viewport: { width: 390, height: 844 }, hasTouch: true });
    const punto = await centro(pagina.getByRole("button", { name: voto, exact: true }));
    for (const film of FILM) {
      await expect(titolo(pagina, film)).toBeVisible();
      await vota(pagina, voto);
    }
    await expect(pagina.locator("#zona-fine")).toBeVisible();
    for (const attesa of [0, 250, 250]) {
      await pagina.waitForTimeout(attesa);
      await pagina.touchscreen.tap(...punto);
    }
    await pagina.waitForTimeout(300);
    await expect(pagina.locator("#stat-remaining")).toHaveText("0");
    await expect(pagina.getByRole("heading", { name: "Hai finito il mazzo" })).toBeVisible();
    await pagina.getByRole("button", { name: "Rivota gli stessi film" }).click();
    await expect(titolo(pagina), "passato un secondo risponde").toBeVisible();
    await chiudi(host, ospite);
  });
}

test("il riepilogo che si apre perché un altro conferma non riapre la serata sotto il dito", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser, {}, { viewport: { width: 360, height: 640 }, hasTouch: true });
  await match("Alien", host, ospite);
  await ospite.pagina.getByRole("button", { name: /In programma/ }).click();
  await ospite.pagina.getByRole("button", { name: "Guardiamo questo: Alien" }).click();
  const torna = host.pagina.getByRole("button", { name: "Torna in sala", includeHidden: true });
  await torna.waitFor();
  await torna.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await host.pagina.touchscreen.tap(...await centro(torna));
  await host.pagina.waitForTimeout(400);
  for (const { pagina } of [host, ospite]) await expect(pagina.getByRole("heading", { name: "Stasera si guarda", exact: true })).toBeVisible();
  await torna.click();
  await expect(ospite.pagina.getByText("Marco ha riaperto la scelta"), "passato un secondo risponde").toBeVisible();
  await chiudi(host, ospite);
});

test("il match aspetta che si alzi il dito", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser, {}, { viewport: { width: 390, height: 844 } });
  await vota(host.pagina, "Sì");
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  const [x, y] = await centro(host.pagina.locator('.card[data-pos="sopra"]'));
  await host.pagina.mouse.move(x, y);
  await host.pagina.mouse.down();
  await host.pagina.mouse.move(x + 60, y);
  await vota(ospite.pagina, "Sì");
  await expect(ospite.pagina.locator("#p-titolo")).toHaveText("Alien");
  await host.pagina.waitForTimeout(600);
  await expect(host.pagina.locator("#proiezione"), "sta trascinando").toBeHidden();
  await host.pagina.mouse.move(x, y);
  await host.pagina.mouse.up();
  await expect(host.pagina.locator("#p-titolo")).toHaveText("Alien");
  await expect(host.pagina.locator("#proiezione")).toBeVisible();
  await chiudi(host, ospite);
});

test("un match nuovo non fa confermare il film sbagliato a chi legge il riepilogo", async ({ browser }) => {
  const { host, ospite, link } = await salaPerDue(browser);
  await match("Alien", host, ospite);
  await match("Il Grande Lebowski", host, ospite);
  const carla = await apriGiocatore(browser, { viewport: { width: 390, height: 844 } });
  await entra(carla, link, "Carla");
  await carla.pagina.getByRole("button", { name: /In programma/ }).click();
  await carla.pagina.getByRole("button", { name: "Vedi il riepilogo" }).click();
  const voci = carla.pagina.locator("#summary-list li");
  await expect(voci).toHaveText([/Alien/, /Il Grande Lebowski/]);
  const punti = [];
  for (const film of ["Alien", "Il Grande Lebowski"]) punti.push(await centro(carla.pagina.getByRole("button", { name: `Guardiamo questo: ${film}` })));

  for (const { pagina } of [host, ospite]) await vota(pagina, "Sì");
  await expect(voci).toHaveCount(3);
  await carla.pagina.mouse.click(...punti[1]);
  await carla.pagina.waitForTimeout(500);
  await expect(carla.pagina.getByRole("heading", { name: "In programma", exact: true }), "il tocco di quel momento non conta").toBeVisible();
  await expect(voci, "i nuovi vanno in fondo, uguali per tutti").toHaveText([/Alien/, /Il Grande Lebowski/, /Whiplash/]);
  await expect(host.pagina.locator("#match-list b")).toHaveText(["Alien", "Il Grande Lebowski", "Whiplash"]);
  await carla.pagina.getByRole("button", { name: "Guardiamo questo: Il Grande Lebowski" }).click();
  await expect(host.pagina.locator("#summary-chi", { hasText: "Confermato da Carla, per tutti." })).toBeVisible();
  await chiudi(host, ospite, carla);
});

test("se la linea muore in silenzio lo si dice, e un voto o una conferma persi non passano per buoni", async ({ browser }) => {
  const { host, ospite, rete } = await salaPerDue(browser);
  await match("Alien", host, ospite);
  rete.muta = true;
  await vota(host.pagina, "Sì");
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  rete.muta = false;
  await expect(host.pagina.getByText("1 voto non è arrivato: il film torna nel mazzo.")).toBeVisible();
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();

  await host.pagina.getByRole("button", { name: /In programma/ }).click();
  rete.muta = true;
  await host.pagina.getByRole("button", { name: "Guardiamo questo: Alien" }).click();
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  rete.muta = false;
  await expect(host.pagina.getByText("La conferma non è partita: riprova.")).toBeVisible();

  await host.pagina.evaluate(() => showScreen("view-summary"));
  rete.muta = true;
  await host.pagina.locator("#view-summary").getByRole("button", { name: /Guardiamo questo/ }).click();
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  rete.muta = false;
  await expect(host.pagina.getByText("La conferma non è partita: riprova."), "anche dal riepilogo").toBeVisible();
  await chiudi(host, ospite);
});

test("tornando sull'app una linea morta si rifà, e il match arriva", async ({ browser }) => {
  const { host, ospite, rete } = await salaPerDue(browser);
  await vota(host.pagina, "Sì");
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect.poll(() => host.pagina.evaluate(() => sala.timerRisposta)).toBeUndefined();
  rete.muta = true;
  await vota(ospite.pagina, "Sì");
  await expect(ospite.pagina.locator("#p-titolo")).toHaveText("Alien");
  await host.pagina.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  rete.muta = false;
  await expect(host.pagina.locator("#p-titolo")).toHaveText("Alien");
  await chiudi(host, ospite);
});

test("Indietro fino a un invito porta nella stanza dell'invito", async ({ browser }) => {
  const host = await apriGiocatore(browser);
  const ospite = await apriGiocatore(browser);
  const invito = await creaStanza(host);
  await ospite.pagina.goto(invito);
  await ospite.pagina.getByRole("button", { name: "CineQuorum" }).or(ospite.pagina.locator("#btn-join-back")).first().click();
  expect(await creaStanza(ospite, { ricarica: false })).not.toBe(invito);
  for (let i = 0; i < 3; i++) await ospite.pagina.goBack();
  await expect(ospite.pagina).toHaveURL(invito);
  await nome(ospite.pagina).fill("Giulia");
  await ospite.pagina.getByRole("button", { name: "Entra in sala" }).click();
  await expect(poltrone(host.pagina)).toHaveCount(2);
  await expect(ospite.pagina).toHaveURL(invito);
  await chiudi(host, ospite);
});

test("a sala piena lo si dice, con una via d'uscita", async ({ browser }) => {
  const host = await apriGiocatore(browser);
  const link = await creaStanza(host);
  const { pagina, contesto } = await apriGiocatore(browser);
  await pagina.routeWebSocket(/\/ws$/, (ws) => ws.onMessage(() => ws.send(JSON.stringify({ tipo: "errore", codice: "piena", motivo: "La sala è piena: al massimo 20 persone." }))));
  await entra({ pagina }, link, "Zoe");
  await expect(pagina.getByRole("heading", { name: "Questa sala è piena" })).toBeVisible();
  await pagina.getByRole("button", { name: "Torna alla home" }).click();
  await expect(pagina.getByRole("button", { name: "Apri una stanza" })).toBeVisible();
  await chiudi(host, { contesto });
});

test("un indirizzo sbagliato riporta alla home", async ({ page }) => {
  await page.goto("./invito/?x=1");
  await expect(page).toHaveURL(/\/cinequorum\/\?x=1$/);
  await expect(page.getByRole("button", { name: "Apri una stanza" })).toBeVisible();
});

test("chi si era scollegato vede il match al rientro", async ({ browser }) => {
  const { host, ospite, rete } = await salaPerDue(browser);
  await vota(host.pagina, "Sì");
  await expect(ospite.pagina.locator("#fila")).toHaveAttribute("aria-label", /Hanno già votato questo film: 1/);
  rete.giu = true;
  rete.cadi();
  await expect(host.pagina.getByText("Connessione persa")).toBeVisible();
  await vota(ospite.pagina, "Sì");
  await expect(ospite.pagina.locator("#p-titolo")).toHaveText("Alien");
  rete.giu = false;
  await expect(host.pagina.locator("#p-voti")).toHaveText("2 sì su 2. È successo mentre non c'eri.");
  await continua(host.pagina);
  await host.pagina.reload();
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await expect(host.pagina.locator("#proiezione"), "una ricarica non rifà la scena").toBeHidden();
  await chiudi(host, ospite);
});

test("dopo «Rivota» la fine del mazzo non compare con film ancora da votare", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  await match(FILM[0], host, ospite);
  for (const film of FILM.slice(1)) {
    await expect(titolo(host.pagina, film)).toBeVisible();
    await vota(host.pagina, film === FILM[5] ? "Sì" : "No");
  }
  await host.pagina.getByRole("button", { name: "Vedi il riepilogo" }).last().click();
  for (const film of FILM.slice(1)) {
    await expect(titolo(ospite.pagina, film)).toBeVisible();
    await vota(ospite.pagina, "Sì");
  }
  await expect(host.pagina.locator("#summary-list li")).toHaveCount(2);
  await host.pagina.getByRole("button", { name: "Torna in sala" }).click();
  await host.pagina.getByRole("button", { name: "Rivota gli stessi film" }).click();
  await vota(host.pagina, "Sì");
  await continua(host.pagina);
  await expect(titolo(host.pagina)).toBeVisible();
  await expect(host.pagina.locator("#stat-remaining")).toHaveText("3");
  await expect(host.pagina.getByText("Fine del mazzo")).toBeHidden();
  await chiudi(host, ospite);
});

test("con Indietro l'indirizzo e la sala restano la stessa stanza", async ({ browser }) => {
  const { pagina, contesto, errori } = await apriGiocatore(browser);
  const giocatore = { pagina };
  const prima = await creaStanza(giocatore);
  await pagina.getByRole("button", { name: "CineQuorum" }).click();
  const seconda = await creaStanza(giocatore, { ricarica: false });
  expect(seconda).not.toBe(prima);
  const collegata = () => pagina.evaluate(() => `${location.origin}/cinequorum/?stanza=${state.ws && sala.collegata ? state.roomId : ""}`);
  for (let i = 0; i < 3; i++) await pagina.goBack();
  await expect(pagina).toHaveURL(prima);
  await expect.poll(collegata).toBe(prima);
  for (let i = 0; i < 3; i++) await pagina.goForward();
  await expect(pagina).toHaveURL(seconda);
  await expect.poll(collegata).toBe(seconda);
  expect(errori).toEqual([]);
  await contesto.close();
});

test("chi arriva a serata chiusa la vede ma non la riapre, e chi la riapre ha un nome", async ({ browser }) => {
  const { host, ospite, link } = await salaPerDue(browser);
  await match("Alien", host, ospite);
  await host.pagina.getByRole("button", { name: /In programma/ }).click();
  await host.pagina.getByRole("button", { name: "Guardiamo questo: Alien" }).click();
  const omonimo = await apriGiocatore(browser);
  await entra(omonimo, link, "Marco");
  await expect(omonimo.pagina.locator("#summary-chi"), "un altro Marco").toHaveText("Confermato da Marco, per tutti.");
  await expect(omonimo.pagina.getByRole("button", { name: "Torna in sala" })).toBeHidden();
  await expect(omonimo.pagina.getByText("La può riaprire solo chi c'era.")).toBeVisible();
  await ospite.pagina.getByRole("button", { name: "Torna in sala" }).click();
  await expect(host.pagina.getByText("Giulia ha riaperto la scelta")).toBeVisible();
  await expect(omonimo.pagina.getByRole("button", { name: "Torna in sala" })).toBeVisible();
  await chiudi(host, ospite, omonimo);
});

test("senza rete lo si dice subito, in sala e aprendo una stanza", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  await ospite.contesto.setOffline(true);
  await expect(ospite.pagina.getByText("Connessione persa")).toBeVisible();
  await expect(ospite.pagina.getByRole("button", { name: "Sì", exact: true })).toBeDisabled();
  await ospite.contesto.setOffline(false);
  await expect(ospite.pagina.getByRole("button", { name: "Sì", exact: true })).toBeEnabled();
  await expect(ospite.pagina.getByText("Connessione persa")).toBeHidden();
  await chiudi(host, ospite);

  const solo = await apriGiocatore(browser);
  await solo.pagina.goto("./");
  await solo.pagina.getByRole("button", { name: "Apri una stanza" }).click();
  await nome(solo.pagina).fill("Marco");
  await solo.contesto.setOffline(true);
  await solo.pagina.getByRole("button", { name: "Apri la stanza" }).click();
  await expect(solo.pagina.getByText("Non riesco ad aprire la stanza: controlla la rete e riprova.")).toBeVisible();
  await chiudi(solo);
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
  await host.pagina.goto(link); // stesso browser, stessa stanza: si rientra senza riscrivere il nome
  for (const atteso of ["Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"]) {
    await expect(titolo(host.pagina, atteso)).toBeVisible();
    await vota(host.pagina, "No");
  }
  await host.pagina.getByRole("button", { name: "Rivota gli stessi film" }).click();
  await expect(host.pagina.locator("#stat-remaining"), "il film vietato non torna").toHaveText("5");
  await chiudi(host, ospite);
});

test("gli anni sono facoltativi e «da» non supera «a»", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Apri una stanza" }).click();
  await expect(page.getByText("Dal 2000 a oggi")).toBeVisible();
  await expect(page.locator("#year-from")).toBeHidden();
  await page.getByText("Cambia").click();
  await page.locator("#year-to").selectOption("2010");
  await expect(page.getByText("Dal 2000 al 2010")).toBeVisible();
  await expect(page.locator("#year-from").locator('option[value="2015"]')).toBeDisabled();
});

test("con tutti e cinque i generi si apre la stanza con sei film", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Apri una stanza" }).click();
  for (const genere of ["Azione", "Commedia", "Fantascienza", "Drammatico", "Animazione"]) await page.getByLabel(genere, { exact: true }).check();
  await nome(page).fill("Marco");
  await page.getByRole("button", { name: "Apri la stanza" }).click();
  await page.getByRole("button", { name: "Inizia a votare" }).click();
  await expect(titolo(page, "Alien")).toBeVisible();
  await expect(page.locator("#stat-remaining")).toHaveText("6");
});

test("filtri troppo stretti: un messaggio chiaro e si può riprovare", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Apri una stanza" }).click();
  await page.getByText("Cambia").click();
  await page.locator("#year-from").selectOption("2010");
  await nome(page).fill("Marco");
  const apri = page.getByRole("button", { name: "Apri la stanza" });
  await apri.click();
  await expect(page.getByText("Nessun titolo TMDB corrisponde a questi filtri.")).toBeVisible();
  await expect(apri).toBeEnabled();
});

test("se la connessione cade non si vota a vuoto, poi si riprende da dove si era", async ({ browser }) => {
  const host = await apriGiocatore(browser);
  const rete = await controllaRete(host.pagina);
  await creaStanza(host);
  await host.pagina.getByRole("button", { name: "Inizia a votare" }).click();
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

test("si invita copiando il link, e chi lo incolla dalla home entra", async ({ browser }) => {
  const host = await apriGiocatore(browser, { permissions: ["clipboard-read", "clipboard-write"] });
  const ospite = await apriGiocatore(browser);
  await creaStanza(host);
  await host.pagina.getByRole("button", { name: "Invita il gruppo" }).click();
  await expect(host.pagina.getByText("Link copiato")).toBeVisible();
  const link = await host.pagina.evaluate(() => navigator.clipboard.readText());

  await ospite.pagina.goto("./");
  await ospite.pagina.getByRole("button", { name: "Ho un invito" }).click();
  await nome(ospite.pagina).fill("Giulia");
  await ospite.pagina.getByLabel("Link di invito").fill("https://esempio.it/");
  await ospite.pagina.getByRole("button", { name: "Entra in sala" }).click();
  await expect(ospite.pagina.getByText("Questo link non è completo")).toBeVisible();
  await ospite.pagina.getByLabel("Link di invito").fill(link);
  await ospite.pagina.getByRole("button", { name: "Entra in sala" }).click();
  for (const { pagina } of [host, ospite]) await expect(titolo(pagina, "Alien"), "arrivato qualcuno, si vota").toBeVisible();
  await chiudi(host, ospite);
});

test("una stanza nuova riparte da capo, e «Ho un invito» chiede sempre il link", async ({ browser }) => {
  const { host, ospite, link } = await salaPerDue(browser, { reducedMotion: "no-preference" });
  for (const { pagina } of [host, ospite]) await vota(pagina, "Sì");
  await host.pagina.getByRole("button", { name: "Continua a votare" }).click();
  await expect(host.pagina.locator("#proiezione")).toBeHidden();
  await host.pagina.getByRole("button", { name: /In programma/ }).click();
  await expect(host.pagina.getByRole("dialog").getByRole("button", { name: "Chiudi", exact: true }), "il fuoco entra nel biglietto").toBeFocused();
  await host.pagina.keyboard.press("Escape");

  await host.pagina.getByRole("button", { name: "CineQuorum" }).click();
  await creaStanza(host, { ricarica: false }); // controlla che si veda di nuovo l'invito
  await expect(host.pagina.getByRole("button", { name: /In programma/ })).toBeHidden();

  await host.pagina.getByRole("button", { name: "CineQuorum" }).click();
  await host.pagina.getByRole("button", { name: "Ho un invito" }).click();
  await host.pagina.getByLabel("Link di invito").fill(link);
  await nome(host.pagina).fill("Marco");
  await host.pagina.getByRole("button", { name: "Entra in sala" }).click();
  await expect(titolo(host.pagina, "Il Grande Lebowski"), "di nuovo nella prima sala").toBeVisible();
  await chiudi(host, ospite);
});

test("chi apre la stanza ha un nome, uguale per tutti, e Indietro non butta fuori dall'app", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  await expect(ospite.pagina.locator("#fila .poltrona", { hasText: "Marco" })).toHaveCount(1);
  const faccia = (pagina, chi) => pagina.locator("#fila .poltrona", { hasText: chi }).locator(".omino").innerHTML();
  expect(await faccia(host.pagina, "Tu"), "la stessa faccia su ogni telefono").toBe(await faccia(ospite.pagina, "Marco"));

  await vota(host.pagina, "Sì");
  await vota(ospite.pagina, "Sì");
  await host.pagina.getByRole("button", { name: "Continua a votare" }).click();
  await host.pagina.getByRole("button", { name: /In programma/ }).click();
  await host.pagina.goBack();
  await expect(host.pagina.getByRole("dialog"), "prima si chiude il biglietto").toBeHidden();
  await expect(titolo(host.pagina, "Il Grande Lebowski")).toBeVisible();
  await host.pagina.goBack();
  await expect(host.pagina.getByRole("heading", { name: "Cosa vi va di vedere?" })).toBeVisible();
  await host.pagina.goForward();
  await expect(titolo(host.pagina, "Il Grande Lebowski"), "e avanti si torna in sala").toBeVisible();
  await host.pagina.reload();
  await expect(titolo(host.pagina, "Il Grande Lebowski"), "dopo una ricarica si è ancora in sala").toBeVisible();
  await host.pagina.goto("./");
  await host.pagina.getByRole("button", { name: "Ho un invito" }).click();
  await expect(nome(host.pagina), "il nome resta scritto").toHaveValue("Marco");
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

test("un secondo dito non sposta la card", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  const x = await host.pagina.evaluate(() => {
    const card = /** @type {HTMLElement} */ (document.querySelector('.card[data-pos="sopra"]'));
    card.setPointerCapture = () => {}; // gli eventi finti non hanno un puntatore da catturare
    const dito = (tipo, pointerId, clientX) => card.dispatchEvent(new PointerEvent(tipo, { pointerId, clientX, clientY: 300, pointerType: "touch", bubbles: true }));
    dito("pointerdown", 1, 100);
    dito("pointermove", 1, 120);
    dito("pointerdown", 2, 300);
    dito("pointermove", 2, 20);
    return new DOMMatrix(getComputedStyle(card).transform).m41;
  });
  expect(Math.round(x)).toBe(20);
  await chiudi(host, ospite);
});

test("un link sbagliato lo dice", async ({ page }) => {
  for (const id of ["0".repeat(64), "troncato"]) { // prima di chiedere il nome
    await page.goto(`./?stanza=${id}`);
    await expect(page.getByRole("heading", { name: "Questa sala non esiste" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Torna alla home" }).click();
  await expect(page.getByRole("button", { name: "Apri una stanza" })).toBeVisible();
});

test("chi ha finito il mazzo vede arrivare il match degli altri", async ({ browser }) => {
  const { host, ospite } = await salaPerDue(browser);
  for (const atteso of ["Alien", "Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"]) {
    await expect(titolo(host.pagina, atteso)).toBeVisible();
    await vota(host.pagina, "Sì");
  }
  await expect(host.pagina.getByRole("heading", { name: "Hai finito il mazzo" })).toBeVisible();
  await vota(ospite.pagina, "Sì");
  await expect(host.pagina.locator("#p-titolo")).toHaveText("Alien");
  await host.pagina.getByRole("button", { name: "Torna in sala" }).click();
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
  await host.pagina.getByRole("button", { name: "Alien" }).click(); // di nuovo: il collegamento è sano
  await host.pagina.waitForTimeout(5500);
  await expect(host.pagina.getByText("Connessione persa")).toBeHidden();
  rete.giu = true;
  rete.cadi(); // l'host non c'è quando si decide: lo scopre al rientro
  await expect(ospite.pagina.locator("#fila .poltrona")).toHaveCount(1);
  await ospite.pagina.getByRole("button", { name: "Coco" }).click();
  await expect(ospite.pagina.locator("#p-voti")).toBeVisible();
  rete.giu = false;

  for (const { pagina } of [host, ospite]) await expect(pagina.locator("#p-voti")).toHaveText("Parità: ha deciso il sorteggio.");
  const vincitore = await host.pagina.locator("#p-titolo").textContent();
  await expect(ospite.pagina.locator("#p-titolo")).toHaveText(vincitore ?? "");
  await host.pagina.getByRole("button", { name: "Torna in sala" }).click();
  await expect(host.pagina.locator("#match-list")).toContainText("allo spareggio");
  await host.pagina.getByRole("button", { name: "Vedi il riepilogo" }).click();
  await expect(host.pagina.locator("#summary-list")).toContainText(vincitore ?? "");
  expect([...host.errori, ...ospite.errori]).toEqual([]);
  await chiudi(host, ospite);
});

test("la sigla parte all'apertura, si salta con un tocco e non torna ricaricando", async ({ browser }) => {
  const { pagina, contesto, errori } = await apriGiocatore(browser, { sigla: true, reducedMotion: "no-preference" });
  const sigla = pagina.locator("#sigla");
  await pagina.goto("./");
  await expect(sigla).toBeVisible();
  await expect(sigla, "finisce da sola").toHaveCount(0);
  await pagina.reload();
  await expect(pagina.getByRole("button", { name: "Apri una stanza" })).toBeVisible();
  await expect(sigla).toHaveCount(0);

  const altra = await contesto.newPage(); // un'altra apertura la rivede
  await altra.goto("./");
  await altra.locator("#sigla").click();
  await expect(altra.locator("#sigla")).toHaveCount(0, { timeout: 1500 });
  await altra.getByRole("button", { name: "Ho un invito" }).click();
  await expect(altra.locator("#join-fila .omino")).toHaveCount(3);
  expect(errori).toEqual([]);
  await contesto.close();
});
