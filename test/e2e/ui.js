// Passi comuni dei test nel browser: ogni giocatore ha un contesto isolato, quindi un'identità sua.
const { expect } = require("@playwright/test");

const byte = () => Math.floor(Math.random() * 256);
const RISORSE_ESTERNE = /fonts\.(googleapis|gstatic)\.com|image\.tmdb\.org/; // dipendono dalla rete, non dall'app

/** @param {import("@playwright/test").Browser} browser */
async function apriGiocatore(browser, { sigla = false, ...opzioni } = {}) {
  const contesto = await browser.newContext({ reducedMotion: "reduce", ...opzioni });
  if (!sigla) await contesto.addInitScript(() => sessionStorage.setItem("cinequorum_sigla", "1")); // la sigla ha il suo test
  const pagina = await contesto.newPage();
  const giocatore = { contesto, pagina, ricevuti: [], errori: [] };
  pagina.on("websocket", (ws) => ws.on("framereceived", (evento) => giocatore.ricevuti.push(String(evento.payload))));
  pagina.on("console", (m) => {
    if (m.type() === "error" && !RISORSE_ESTERNE.test(m.location().url)) giocatore.errori.push(m.text());
  });
  pagina.on("pageerror", (errore) => giocatore.errori.push(errore.message));
  return giocatore;
}

/** Il campo del nome: ce n'è uno nell'invito e uno in «Nuova stanza», se ne vede uno alla volta. */
const nome = (pagina) => pagina.getByRole("textbox", { name: "Il tuo nome" });

/** Home → crea stanza → sala. Ritorna il link di invito. */
async function creaStanza({ pagina }, { ricarica = true } = {}) {
  // in locale ogni stanza arriva da un indirizzo diverso: il limite di 5 al minuto resta salvato tra un giro e l'altro
  // online no: Cloudflare rifiuta chi manda quell'intestazione (errore 1000)
  if (!process.env.BASE_URL) await pagina.route("**/api/rooms", (rotta) => rotta.continue({ headers: { ...rotta.request().headers(), "cf-connecting-ip": `10.${byte()}.${byte()}.${byte()}` } }));
  if (ricarica) await pagina.goto("./");
  await pagina.getByRole("button", { name: "Apri una stanza" }).click();
  await nome(pagina).fill("Marco");
  await pagina.getByRole("button", { name: "Apri la stanza" }).click();
  await expect(pagina.getByRole("heading", { name: "La sala è aperta" })).toBeVisible(); // prima si invita, poi si vota
  await expect(poltrone(pagina)).toHaveCount(1);
  return pagina.url();
}

async function entra({ pagina }, link, chi) {
  await pagina.goto(link);
  await nome(pagina).fill(chi);
  await pagina.getByRole("button", { name: "Entra in sala" }).click();
}

/** Il titolo del film sullo schermo, o quello che ci aspettiamo. */
const titolo = (pagina, testo) => pagina.locator('.card[data-pos="sopra"]').getByRole("heading", testo ? { name: testo, exact: true } : {});
const poltrone = (pagina) => pagina.locator("#fila .poltrona");
const vota = (pagina, voto) => pagina.getByRole("button", { name: voto, exact: true }).click();
const uid = (pagina) => pagina.evaluate(() => localStorage.getItem("cinequorum_uid_v1"));

module.exports = { apriGiocatore, creaStanza, entra, titolo, poltrone, vota, uid, nome };
