// @ts-check
// CineQuorum: il client. Il mazzo, i conteggi e i match arrivano dalla stanza (Worker + Durable Object)
// via WebSocket; il voto di ciascuno resta suo. Le animazioni usano GSAP (caricato da index.html).

/** @typedef {import("../tipi/modello").FilmMazzo} FilmMazzo */
/** @typedef {import("../tipi/modello").FilmTmdb} FilmTmdb */
/** @typedef {import("../tipi/modello").FiltriStanza} FiltriStanza */
/** @typedef {import("../tipi/modello").Conteggio} Conteggio */
/** @typedef {import("../tipi/modello").Modo} Modo */
/** @typedef {import("../tipi/modello").StatoFilm} StatoFilm */
/** @typedef {import("../tipi/modello").StatoSpareggio} StatoSpareggio */
/** @typedef {import("../tipi/modello").Serata} Serata */
/** @typedef {import("../tipi/modello").Decisione} Decisione */
/** @typedef {import("../tipi/modello").MessaggioClient} MessaggioClient */
/** @typedef {import("../tipi/modello").MessaggioServer} MessaggioServer */

const GENRES = ["azione", "commedia", "scifi", "drammatico", "animazione"];
/** @type {Record<string, string>} */
const GENRE_LABELS = { azione: "Azione", commedia: "Commedia", scifi: "Fantascienza", drammatico: "Drammatico", animazione: "Animazione" };
const PROVIDERS = ["Netflix", "Prime Video", "Disney+", "NOW"];
const MOODS = [
  { value: "leggero", label: "Leggero", genres: ["commedia", "animazione"] },
  { value: "intenso", label: "Intenso", genres: ["azione", "scifi"] },
  { value: "piangere", label: "Da piangere", genres: ["drammatico"] },
];
const RE_ID_STANZA = /^[0-9a-f]{64}$/;
const UID_STORAGE = "cinequorum_uid_v1";
const NOME_STORAGE = "cinequorum_nome_v1";
const STANZA_STORAGE = "cinequorum_stanza_v1"; // l'ultima stanza in cui siamo entrati da questo browser
const POSTER_BASE = "https://image.tmdb.org/t/p/w500";
const ENTITA = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** @param {unknown} valore */
const escapa = (valore) => String(valore).replace(/[&<>"']/g, (c) => ENTITA[/** @type {keyof typeof ENTITA} */ (c)]);

// ---------------------------------------------------------------
// L'aspetto di un film sullo schermo: due toni che sfumano nell'avorio
// e una forma astratta. Nessun poster vero finché non arriva TMDB;
// i titoli senza un aspetto proprio usano quello del genere.
// ---------------------------------------------------------------

/** @type {Record<string, [string, string]>} */
const FOTO_GENERE = {
  azione: ["#D4631F", "#F5C07A"], commedia: ["#D9952B", "#F3D08A"], scifi: ["#1F6F64", "#9AD1BF"],
  drammatico: ["#3F6274", "#B5CBD3"], animazione: ["#E2605F", "#F8C8A0"],
};
/** Il disegno astratto dei titoli senza poster, per genere. */
/** @type {Record<string, string>} */
const FORME = {
  "alien": `<circle cx="196" cy="132" r="92"/><rect x="40" y="250" width="220" height="6"/>`,
  "grande-lebowski": `<rect x="0" y="70" width="300" height="34"/><rect x="0" y="124" width="210" height="34"/><rect x="0" y="178" width="120" height="34"/>`,
  "whiplash": `<polygon points="300,20 300,300 40,300"/>`,
  "coco": `<g fill="none" stroke="currentColor" stroke-width="16"><path d="M40 260 A110 110 0 0 1 260 260"/><path d="M80 260 A70 70 0 0 1 220 260"/><path d="M120 260 A30 30 0 0 1 180 260"/></g>`,
  "kill-bill-1": `<polygon points="0,250 300,90 300,140 0,300"/>`,
};
/** @type {Record<string, string>} */
const FORME_GENERE = { azione: "kill-bill-1", commedia: "grande-lebowski", scifi: "alien", drammatico: "whiplash", animazione: "coco" };

/** @param {{ tag: string }} m */
function fotoDi(m) { return FOTO_GENERE[m.tag] || FOTO_GENERE.drammatico; }
/** @param {{ tag: string, posterPath: string | null }} m */
function formaDi(m) {
  // il poster TMDB se c'è (percorso controllato, niente HTML dentro l'attributo), altrimenti il disegno del genere
  if (m.posterPath && /^\/[\w.-]+\.jpg$/.test(m.posterPath)) {
    return `<img class="poster" src="${POSTER_BASE}${m.posterPath}" alt="" loading="lazy" />`;
  }
  const disegno = FORME[FORME_GENERE[m.tag]] || FORME.alien;
  return `<svg class="forma" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" fill="currentColor" color="#F3EEE4" aria-hidden="true">${disegno}</svg>`;
}
// una locandina che non arriva lascia il fondo colorato, non l'icona dell'immagine rotta
document.addEventListener("error", ({ target }) => {
  if (target instanceof HTMLImageElement && target.classList.contains("poster")) target.remove();
}, true);
/** @param {{ tag: string }} m */
function stileFoto(m) { const [a, b] = fotoDi(m); return `--a:${a};--b:${b}`; }

// ---------------------------------------------------------------
// Stato
// ---------------------------------------------------------------

/**
 * Un film come lo mostra il client: il dato TMDB più lo stato di chi guarda.
 * @param {FilmTmdb} film
 * @param {StatoFilm} status
 * @returns {FilmMazzo}
 */
function daFilmTmdb(film, status) {
  return { ...film, key: String(film.id), genre: GENRE_LABELS[film.tag] ?? "", status };
}

/** @type {{ roomId: string | null, uid: string, ws: WebSocket | null, deck: FilmMazzo[], matches: FilmMazzo[], conteggi: Record<string, Conteggio>, partecipanti: string[], people: number, participantName: string, filters: FiltriStanza, spareggio: StatoSpareggio | null, serata: Serata | null }} */
const state = {
  roomId: null,
  uid: identitaClient(),
  ws: null,
  deck: [],
  matches: [],
  conteggi: {},
  partecipanti: [],
  people: 0,
  participantName: "",
  spareggio: null,
  serata: null,          // il film confermato per tutti, e da chi
  filters: { genres: [], providers: [], yearFrom: 2000, yearTo: new Date().getFullYear(), mode: "maggioranza", mood: null },
};

/**
 * Un elemento che deve esistere: i selettori vengono da index.html o da markup generato qui.
 * @param {string} sel
 * @param {ParentNode} [root]
 * @returns {HTMLElement}
 */
const $ = (sel, root = document) => /** @type {HTMLElement} */ (root.querySelector(sel));
/**
 * @param {string} sel
 * @param {ParentNode} [root]
 * @returns {HTMLElement[]}
 */
const $$ = (sel, root = document) => /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll(sel)));
/** Un campo o una select: ha `.value`. @param {string} sel */
const $campo = (sel) => /** @type {HTMLInputElement | HTMLSelectElement} */ ($(sel));
/** @param {string} sel */
const $pulsante = (sel) => /** @type {HTMLButtonElement} */ ($(sel));
/** Il campo spuntato di un gruppo, se c'è. @param {string} sel */
const $spuntato = (sel) => /** @type {HTMLInputElement | null} */ (document.querySelector(sel));
const ridotto = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------
// Navigazione tra schermate
// ---------------------------------------------------------------

/** L'indirizzo di una schermata: solo quelle di una stanza portano il suo link. @param {string} id */
const indirizzo = (id) => (state.roomId && ["view-join", "view-room", "view-summary"].includes(id) ? `?stanza=${state.roomId}` : location.pathname);

/** Un passo della cronologia ricorda anche la stanza: con Indietro si può tornare a quella di prima. @param {string} schermata */
const passo = (schermata) => ({ schermata, stanza: state.roomId });

/** @param {string} id */
const schermataAttiva = (id) => $(`#${id}`).classList.contains("is-active");
/** Chi legge il riepilogo è ancora al suo posto: resta collegato, e sa se qualcuno conferma o riapre. */
const inStanza = () => schermataAttiva("view-room") || schermataAttiva("view-summary");

/**
 * @param {string} id
 * @param {boolean} [indietro] ci si arriva col tasto Indietro o Avanti: la cronologia è già a posto
 */
function showScreen(id, indietro = false) {
  const eraInStanza = inStanza();
  if (schermataAttiva("view-room") && id !== "view-room") lasciaSala();
  $$(".screen").forEach((el) => el.classList.toggle("is-active", el.id === id));
  document.body.classList.toggle("in-sala", id === "view-room");
  if (eraInStanza && !inStanza()) esciDallaStanza();
  if (!indietro) history.pushState(passo(id), "", indirizzo(id));
  window.scrollTo({ top: 0 });
  if (id === "view-landing") mostraHome();
  if (id === "view-join") $("#campo-link").hidden = !(/** @type {HTMLInputElement} */ ($("#join-link")).required = !state.roomId);
  if (id === "view-room") entraInSala();
  if (id === "view-summary") { renderSummary(); connettiStanza(); }
  if (id === "view-history") renderHistory();
}

// Il tasto Indietro del telefono torna alla schermata di prima, non fuori dall'app.
window.addEventListener("popstate", (e) => {
  if (document.body.classList.contains("programma-aperto")) { // prima chiude il biglietto
    chiudiProgramma();
    return history.pushState(passo("view-room"), "", indirizzo("view-room"));
  }
  const id = e.state?.schermata ?? "view-landing";
  const stanza = e.state?.stanza ?? null;
  const diStanza = ["view-room", "view-summary"].includes(id);
  // l'invito senza stanza chiede il link: non deve portare in quella di dopo
  if (stanza !== state.roomId && (id === "view-join" || (diStanza && stanza))) {
    if (inStanza()) { lasciaSala(); esciDallaStanza(); }
    cambiaStanza(stanza);
  }
  showScreen(diStanza && !stanza ? "view-landing" : id, true);
});

/** Si cambia stanza: niente di quella di prima deve restare. @param {string | null} id */
function cambiaStanza(id) {
  Object.assign(state, { roomId: id, people: 0, partecipanti: [], matches: [], deck: [], conteggi: {}, spareggio: null, serata: null });
  Object.assign(sala, { daInvitare: false, iniziata: false, ultimo: null, confermaInSospeso: false, ordine: "" });
}

/** Le serate passate compaiono in home solo se ce n'è almeno una. */
function mostraHome() { $("#btn-open-history").hidden = loadHistory().length === 0; }

$("#btn-open-room").addEventListener("click", () => showScreen("view-create"));
$("#btn-join-room").addEventListener("click", () => {
  if (state.roomId) $campo("#join-link").value = linkInvito(); // la stanza di prima è proposta, non imposta
  cambiaStanza(null);
  showScreen("view-join");
});
$("#btn-back-landing").addEventListener("click", () => showScreen("view-landing"));
$("#btn-create-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-join-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-end-session").addEventListener("click", () => { chiudiProgramma(); showScreen("view-summary"); });
$("#btn-summary-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-open-history").addEventListener("click", () => showScreen("view-history"));
$("#btn-history-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-history-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-summary-to-history").addEventListener("click", () => showScreen("view-history"));
$("#btn-back-to-room").addEventListener("click", () => {
  if (state.serata) { // ci ripensa: la scelta si riapre per tutti
    if (!sala.collegata) return avvisa(RETE_PERSA);
    invia({ tipo: "riapri", movieId: state.serata.movieId });
    state.serata = null;
  }
  showScreen("view-room");
});

// ---------------------------------------------------------------
// Join: chi arriva da un invito lascia solo il nome, nessun account
// ---------------------------------------------------------------

const joinNameInput = $campo("#join-name");
const hostNameInput = $campo("#host-name");
try { joinNameInput.value = hostNameInput.value = localStorage.getItem(NOME_STORAGE) ?? ""; } catch { /* navigazione privata: si riscrive */ }

/** Il nome vale per questa sala e resta scritto per la prossima. @param {string} nome */
function presentati(nome) {
  state.participantName = joinNameInput.value = hostNameInput.value = nome;
  try { localStorage.setItem(NOME_STORAGE, nome); } catch { /* navigazione privata: si riscrive */ }
}
$("#join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = joinNameInput.value.trim();
  if (!name) return joinNameInput.focus();
  if (!state.roomId) {
    const link = $campo("#join-link");
    const id = link.value.match(/[0-9a-f]{64}/)?.[0];
    $("#join-errore").textContent = id ? "" : "Questo link non è completo: fattelo rimandare.";
    if (!id) return link.focus();
    cambiaStanza(id);
  }
  presentati(name);
  showScreen("view-room");
});

// ---------------------------------------------------------------
// Creazione stanza: i filtri dell'host generano il mazzo
// ---------------------------------------------------------------

/**
 * @param {HTMLElement} container
 * @param {string} value
 * @param {string} label
 * @param {string} name
 * @param {"checkbox" | "radio"} [type]
 */
function buildChip(container, value, label, name, type = "checkbox") {
  const chipLabel = document.createElement("label");
  chipLabel.className = "chip";
  chipLabel.innerHTML = `<input type="${type}" name="${name}" value="${value}" /><span>${label}</span>`;
  container.appendChild(chipLabel);
}

/** @type {"genre" | "mood"} quale gruppo guida la selezione dei generi */
let filterMode = "genre";

function getEffectiveGenres() {
  if (filterMode === "mood") {
    const picked = $spuntato('input[name="mood"]:checked');
    return (picked && MOODS.find((m) => m.value === picked.value)?.genres) || [];
  }
  return $$('input[name="genre"]:checked').map((el) => /** @type {HTMLInputElement} */ (el).value);
}

function initCreateRoomForm() {
  const genreChips = $("#genre-chips");
  const moodChips = $("#mood-chips");
  const providerChips = $("#provider-chips");
  GENRES.forEach((g) => buildChip(genreChips, g, GENRE_LABELS[g], "genre"));
  MOODS.forEach((m) => buildChip(moodChips, m.value, m.label, "mood", "radio"));
  buildChip(providerChips, "", "Nessuna preferenza", "provider-nessuna");
  PROVIDERS.forEach((p) => buildChip(providerChips, p, p, "provider"));

  // "Nessuna preferenza" e le singole piattaforme si escludono; senza piattaforme resta spuntata lei
  const nessuna = /** @type {HTMLInputElement} */ ($('input[name="provider-nessuna"]'));
  nessuna.checked = true;
  providerChips.addEventListener("change", (e) => {
    const piattaforme = /** @type {HTMLInputElement[]} */ ($$('input[name="provider"]', providerChips));
    if (e.target === nessuna) piattaforme.forEach((p) => { p.checked = false; });
    nessuna.checked = !piattaforme.some((p) => p.checked);
  });

  $("#btn-mode-genre").addEventListener("click", () => setFilterMode("genre"));
  $("#btn-mode-mood").addEventListener("click", () => setFilterMode("mood"));

  /** @param {"genre" | "mood"} mode */
  function setFilterMode(mode) {
    filterMode = mode;
    genreChips.hidden = mode !== "genre";
    moodChips.hidden = mode !== "mood";
    $("#btn-mode-genre").classList.toggle("is-active", mode === "genre");
    $("#btn-mode-genre").setAttribute("aria-selected", String(mode === "genre"));
    $("#btn-mode-mood").classList.toggle("is-active", mode === "mood");
    $("#btn-mode-mood").setAttribute("aria-selected", String(mode === "mood"));
  }

  const annoCorrente = new Date().getFullYear();
  const years = CQMazzo.anniFiltro(annoCorrente);
  const fromSelect = $campo("#year-from");
  const toSelect = $campo("#year-to");
  years.forEach((y) => fromSelect.appendChild(new Option(String(y), String(y))));
  years.forEach((y) => toSelect.appendChild(new Option(String(y), String(y), false, y === annoCorrente)));
  fromSelect.value = "2000";
  // la riga chiusa dice già tutto: anni e soglia
  const aggiornaRiepilogo = () => {
    const soglia = $campo('input[name="match-mode"]:checked').value === "unanimita" ? "all'unanimità" : "a\u00a0maggioranza";
    $("#filtri-riepilogo").textContent = [CQMazzo.riepilogoAnni(Number(fromSelect.value), Number(toSelect.value), annoCorrente), soglia].join(" · ");
  };
  $(".altri-filtri").addEventListener("change", aggiornaRiepilogo);
  // "da" non può superare "a": gli anni impossibili non si possono scegliere
  const aggiornaAnni = () => {
    const [da, a] = [Number(fromSelect.value), Number(toSelect.value)];
    aggiornaRiepilogo();
    for (const voce of /** @type {HTMLOptionElement[]} */ ($$("option", fromSelect))) voce.disabled = Number(voce.value) > a;
    for (const voce of /** @type {HTMLOptionElement[]} */ ($$("option", toSelect))) voce.disabled = Number(voce.value) < da;
  };
  fromSelect.addEventListener("change", aggiornaAnni);
  toSelect.addEventListener("change", aggiornaAnni);
  aggiornaAnni();

  $("#create-room-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = hostNameInput.value.trim();
    if (!nome) return hostNameInput.focus();
    const submitBtn = $pulsante('#create-room-form button[type="submit"]');
    const nota = $("#create-room-count");
    const corpo = {
      genres: getEffectiveGenres(),
      providers: $$('input[name="provider"]:checked').map((el) => /** @type {HTMLInputElement} */ (el).value),
      yearFrom: Number(fromSelect.value),
      yearTo: Number(toSelect.value),
      mode: /** @type {Modo} */ ($campo('input[name="match-mode"]:checked').value),
      mood: filterMode === "mood" ? $spuntato('input[name="mood"]:checked')?.value ?? null : null,
      exclude: [...alreadyMatchedKeys()].map(Number).filter(Number.isSafeInteger).slice(0, 400), // i più recenti: il Worker ha un tetto
    };

    submitBtn.disabled = true;
    nota.classList.remove("is-warning");
    nota.textContent = "Preparo il mazzo…";
    try {
      const risposta = await fetch("api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) })
        .catch(() => { throw new Error("Non riesco ad aprire la stanza: controlla la rete e riprova."); });
      const esito = await risposta.json().catch(() => ({}));
      if (!risposta.ok) throw new Error(esito.errore ?? "Non riesco a creare la stanza: riprova.");
      cambiaStanza(esito.roomId);
      presentati(nome);
      sala.daInvitare = true;
      nota.textContent = "";
      showScreen("view-room");
    } catch (errore) {
      nota.textContent = errore instanceof Error ? errore.message : "Non riesco a creare la stanza: riprova.";
      nota.classList.add("is-warning");
    } finally {
      submitBtn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------
// Il motore dello swipe.
// Tracciamento 1:1 (transform scritto sul solo elemento trascinato),
// rilascio con la velocità del gesto, decisione su distanza O velocità,
// ritorno veloce con un filo di rimbalzo. Interrompibile: se riprendi
// la card mentre torna al centro, riparte da dov'è.
// ---------------------------------------------------------------

/**
 * @param {HTMLElement} card
 * @param {{ rotazione?: number, soglia?: number, velocita?: number, pesoY?: number, alTrascinamento?: (p: number, x: number) => void, alDecidere?: (si: boolean) => void }} opzioni
 */
function creaSwipe(card, opzioni) {
  const o = Object.assign({
    rotazione: 7,           // gradi a fine corsa: è uno schermo, ruota poco
    soglia: 0.3,            // frazione della larghezza per decidere
    velocita: 650,          // px/s per decidere con un colpo secco
    pesoY: 0.2,             // quanto segue il dito in verticale
    alTrascinamento: (/** @type {number} */ _p, /** @type {number} */ _x) => {},
    alDecidere: (/** @type {boolean} */ _si) => {},
  }, opzioni);

  let attivo = true;
  let premuto = false;
  let dito = -1;            // il pointerId che trascina: un secondo dito non deve spostare la card
  let inizio = { x: 0, y: 0 };
  /** @type {{ t: number, x: number, y: number }[]} */
  let campioni = [];
  const larghezza = () => card.offsetWidth || 300;
  /** La posizione corrente della card, in pixel. @param {"x" | "y"} asse */
  const dove = (asse) => Number(gsap.getProperty(card, asse));

  function avanzamento() {
    const x = dove("x");
    o.alTrascinamento(clamp(x / (larghezza() * o.soglia), -1, 1), x);
  }

  /** @param {PointerEvent} e */
  function giu(e) {
    if (!attivo || premuto || (e.pointerType === "mouse" && e.button !== 0)) return;
    // il pulsante e il testo aperto, che scorre, non trascinano la card
    if (/** @type {Element} */ (e.target).closest(".apri-trama, .trama")) return;
    premuto = true;
    dito = e.pointerId;
    gsap.killTweensOf(card);
    const x0 = dove("x");
    const y0 = dove("y");
    inizio = { x: e.clientX - x0, y: e.clientY - y0 / o.pesoY };
    campioni = [{ t: performance.now(), x: x0, y: y0 }];
    card.setPointerCapture(e.pointerId);
    card.classList.add("in-presa");
  }

  /** @param {PointerEvent} e */
  function muovi(e) {
    if (!premuto || e.pointerId !== dito) return;
    const x = e.clientX - inizio.x;
    const y = (e.clientY - inizio.y) * o.pesoY;
    gsap.set(card, { x, y, rotation: (x / larghezza()) * o.rotazione * 0.9 });
    avanzamento();
    const t = performance.now();
    campioni.push({ t, x, y });
    while (campioni.length > 2 && t - campioni[0].t > 90) campioni.shift();
  }

  /** @param {PointerEvent} e */
  function su(e) {
    if (!premuto || e.pointerId !== dito) return;
    premuto = false;
    card.classList.remove("in-presa");
    if (card.hasPointerCapture && card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
    const x = dove("x");
    const primo = campioni[0];
    const ultimo = campioni[campioni.length - 1];
    const dt = Math.max(16, ultimo.t - primo.t) / 1000;
    const vx = (ultimo.x - primo.x) / dt;
    const vy = (ultimo.y - primo.y) / dt;
    const perDistanza = Math.abs(x) > larghezza() * o.soglia;
    const perColpo = Math.abs(vx) > o.velocita && Math.sign(vx) === Math.sign(x) && Math.abs(x) > 16;
    if (perDistanza || perColpo) vola(Math.sign(x) || 1, vx, vy);
    else torna();
  }

  function torna() {
    gsap.to(card, {
      x: 0, y: 0, rotation: 0,
      duration: ridotto() ? 0.15 : 0.42,
      ease: ridotto() ? "power2.out" : "back.out(1.6)",
      onUpdate: avanzamento,
    });
  }

  /**
   * @param {number} dir
   * @param {number} [vx]
   * @param {number} [vy]
   */
  function vola(dir, vx = dir * 1500, vy = 0) {
    if (!attivo) return;
    attivo = false;
    gsap.killTweensOf(card);
    const x = dove("x");
    const y = dove("y");
    o.alDecidere(dir > 0);
    if (ridotto()) {
      gsap.to(card, { opacity: 0, duration: 0.18, ease: "power1.out", onComplete: () => card.remove() });
      return;
    }
    // la card esce alla velocità con cui il dito l'ha lanciata (minimo 1400 px/s)
    const fine = dir * (window.innerWidth * 0.6 + larghezza() * 1.1);
    const v = Math.max(Math.abs(vx), 1400);
    const durata = clamp((Math.abs(fine - x) / v) * 1.6, 0.22, 0.5);
    gsap.to(card, {
      x: fine,
      y: y + clamp(vy, -900, 900) * durata * 0.5,
      rotation: dir * (o.rotazione + 10),
      duration: durata,
      ease: "power1.out",
      onComplete: () => card.remove(),
    });
  }

  card.addEventListener("pointerdown", giu);
  card.addEventListener("pointermove", muovi);
  card.addEventListener("pointerup", su);
  card.addEventListener("pointercancel", su);
  card.addEventListener("lostpointercapture", su);

  return {
    // voto da pulsante o tastiera: nessun rimbalzo, nessuna forza applicata dal dito
    /** @param {boolean} si */
    decidi(si) { vola(si ? 1 : -1); },
    disattiva() { attivo = false; },
    get attivo() { return attivo; },
  };
}

// ---------------------------------------------------------------
// La sala: lo schermo con il mazzo, la fila di poltrone, i comandi
// ---------------------------------------------------------------

const schermo = $("#schermo");
/** @type {{ swipe: ReturnType<typeof creaSwipe> | null, corrente: FilmMazzo | null, ultimo: { film: FilmMazzo, match: boolean, dir: number } | null, matchAperto: boolean, sequenza: gsap.core.Timeline | null, timerFine: number | undefined, collegata: boolean, assente: boolean, daInvitare: boolean, iniziata: boolean, rimescolata: string | null, tentativi: number, timerRete: number | undefined, timerRisposta: number | undefined, timerElenco: number | undefined, timerComandi: number | undefined, confermaInSospeso: boolean, ordine: string }} */
const sala = {
  swipe: null,
  corrente: null,        // il film sullo schermo
  ultimo: null,          // l'ultimo voto, per poterlo riavvolgere
  matchAperto: false,
  sequenza: null,        // la sequenza luci in corso (spegnimento o riaccensione)
  timerFine: undefined,
  collegata: false,      // la stanza ci ha mandato il suo stato: si può votare
  daInvitare: false,     // in sala non è ancora entrato nessun altro: prima del mazzo si manda il link
  iniziata: false,       // l'invito è già stato chiuso: non si ripropone
  assente: false,        // il link porta a una stanza che non esiste
  rimescolata: null,     // la stanza in cui abbiamo rimescolato il mazzo
  tentativi: 0,          // riconnessioni fallite di fila
  timerRete: undefined,
  timerRisposta: undefined,  // aspettiamo che la stanza risponda all'ultimo messaggio
  confermaInSospeso: false,  // «Guardiamo questo» toccato, e la stanza non ha ancora risposto
  ordine: "",                // i film sul biglietto, nell'ordine in cui si vedono
  timerComandi: undefined,   // i pulsanti di fine mazzo sono appena comparsi: aspettano anche loro
  timerElenco: undefined,    // il biglietto è appena cambiato: i suoi pulsanti aspettano
};

// Finché un dito è giù le luci non si spengono: si cambierebbe quello che sta toccando.
let ditoGiu = false;
window.addEventListener("pointerdown", () => { ditoGiu = true; }, true);
for (const tipo of ["pointerup", "pointercancel"]) window.addEventListener(tipo, () => { ditoGiu = false; }, true);

// il film sullo schermo si vota comunque, anche se intanto è andato in programma: non cambia mai sotto il dito
const pendenti = () => CQMazzo.daVotare(state.deck, state.matches.filter((m) => m !== sala.corrente));
const cardSotto = () => /** @type {HTMLElement | null} */ (schermo.querySelector('.card[data-pos="sotto"]'));
const cardSopra = () => /** @type {HTMLElement | null} */ (schermo.querySelector('.card[data-pos="sopra"]'));

/** @param {(string | false)[]} pezzi */
const rigaDati = (...pezzi) => escapa(CQMazzo.rigaDati(...pezzi));

/**
 * @param {FilmMazzo} film
 * @param {"sopra" | "sotto"} pos
 */
function creaCard(film, pos) {
  const el = document.createElement("article");
  const voto = CQMazzo.votoAffidabile(film);
  const punteggio = voto
    ? `<p class="punteggio"><span class="sr">Voto TMDB </span><span aria-hidden="true">★</span> <b>${voto}</b></p>`
    : `<p class="punteggio">Pochi voti</p>`;
  el.className = "card riquadro";
  el.dataset.pos = pos;
  el.dataset.id = String(film.id);
  el.setAttribute("style", stileFoto(film));
  el.setAttribute("aria-label", `${film.title}, ${film.releaseYear}`);
  el.innerHTML = `
    <div class="foto">${formaDi(film)}</div>
    ${punteggio}
    <span class="etichetta etichetta-si" aria-hidden="true">Sì, lo guarderei</span>
    <span class="etichetta etichetta-no" aria-hidden="true">No, passo</span>
    <div class="card-testo">
      <h2 class="titolo">${escapa(film.title)}</h2>
      <p class="card-meta">${[film.genre, CQMazzo.doveBreve(film), film.releaseYear].filter(Boolean).map((dato) => `<span>${escapa(dato)}</span>`).join(" ")}</p>
    </div>
    ${film.overview ? `
    <div class="trama" tabindex="0" role="region" aria-label="Trama"><p class="trama-titolo">${escapa(film.title)}</p><p>${escapa(film.overview)}</p></div>
    <button type="button" class="apri-trama" aria-expanded="false">Trama</button>` : ""}
    <div class="velo" aria-hidden="true"></div>`;
  return el;
}

/** @param {HTMLElement} card */
function attiva(card) {
  card.dataset.pos = "sopra";
  card.removeAttribute("aria-hidden");
  card.inert = false;
  sala.corrente = state.deck.find((m) => m.id === Number(card.dataset.id)) ?? null;
  const trama = /** @type {HTMLElement | null} */ (card.querySelector(".apri-trama"));
  trama?.addEventListener("click", () => {
    const aperta = card.classList.toggle("aperta");
    trama.setAttribute("aria-expanded", String(aperta));
    trama.textContent = aperta ? "Chiudi" : "Trama";
  });
  const si = $(".etichetta-si", card);
  const no = $(".etichetta-no", card);
  sala.swipe = creaSwipe(card, {
    alTrascinamento(p, x) {
      // tutto deriva dallo stesso valore: etichette e card successiva che affiora
      schermo.classList.toggle("scopre", Math.abs(x) > 0.5);
      si.style.opacity = String(Math.max(0, p));
      no.style.opacity = String(Math.max(0, -p));
      const s = cardSotto();
      if (s) {
        gsap.set(s, { scale: 0.94 + 0.04 * Math.abs(p) });
        gsap.set(s.querySelector(".velo"), { opacity: 0.6 - 0.35 * Math.abs(p) });
      }
    },
    alDecidere: (si) => registra(si ? "rented" : "passed"),
  });
}

function aggiungiSotto() {
  const film = pendenti()[1];
  if (!film) return;
  const el = creaCard(film, "sotto");
  el.setAttribute("aria-hidden", "true");
  el.inert = true;
  schermo.prepend(el);
  gsap.set(el, { scale: 0.94 });
  gsap.set(el.querySelector(".velo"), { opacity: 0.6 });
}

function togliCard() {
  $$(".card", schermo).forEach((n) => { gsap.killTweensOf(n); n.remove(); });
}

// Monta lo schermo dallo stato: la prima card in attesa sopra, la seconda sotto.
function monta() {
  togliCard();
  sala.swipe?.disattiva(); // la card tolta può essere ancora sotto il dito
  schermo.classList.remove("scopre");
  sala.swipe = null;
  sala.corrente = null;
  $("#fine").hidden = $("#zona-fine").hidden = true;
  $("#spareggio").hidden = true;
  if (spareggioAperto()) { mostraSpareggio(); return null; }
  const film = pendenti()[0];
  if (!film) { mostraFine(); return null; }
  const el = creaCard(film, "sopra");
  schermo.append(el);
  aggiungiSotto();
  attiva(el);
  updateStats();
  descriviFila();
  return el;
}

// Un film vinto grazie ai voti degli altri esce dal mazzo, ma solo se è ancora coperto.
function togliVinti() {
  if (sala.matchAperto) return; // ci ripensa chiudiMatch
  if (spareggioAperto()) return;
  if (!$("#fine").hidden) return mostraFine(); // chi ha già finito scopre il match appena arriva
  const sotto = cardSotto();
  if (sotto && state.matches.some((m) => m.id === Number(sotto.dataset.id))) {
    gsap.killTweensOf(sotto);
    sotto.remove();
    aggiungiSotto();
  }
  updateStats();
}

// Un'entrata sola: la card sale al suo posto. Niente opacità da zero, il contenuto c'è subito.
/** @param {HTMLElement | null} el */
function entra(el) {
  if (el && !ridotto()) gsap.from(el, { y: 18, scale: 0.96, duration: 0.8, ease: "expo.out" });
}

/** Il codice corto della sala nella barra: le prime sei cifre dell'id, senza l'id intero. */
function mostraCodiceSala() {
  const codice = state.roomId ? state.roomId.slice(0, 6).toUpperCase() : "—";
  document.querySelectorAll("[data-codice-sala]").forEach((el) => { el.textContent = codice; });
}

function entraInSala() {
  mostraCodiceSala();
  renderFila();
  renderMatches();
  sala.assente = false;
  document.body.classList.remove("sala-assente");
  $("#fine").hidden = $("#zona-fine").hidden = true;
  $("#benvenuto").hidden = $("#zona-invito").hidden = !sala.daInvitare;
  sala.tentativi = 0;
  scollega(); // finché non arriva lo stato non si vota
  if (state.ws?.readyState === WebSocket.OPEN) presentatiInSala(); // dal riepilogo si è già collegati: basta richiedere lo stato
  else connettiStanza();
}

// Senza collegamento un voto andrebbe perso: schermo e comandi si fermano.
function scollega() {
  sala.collegata = false;
  schermo.inert = $("#zona-fine").inert = true;
  updateStats();
}

/** Un avviso visibile in alto; vuoto lo toglie. @param {string} testo */
function avvisa(testo) { $("#avviso").textContent = testo; }

const CONFERMA_PERSA = "La conferma non è partita: riprova.";
const RETE_PERSA = "Connessione persa: mi ricollego…";
/** @type {number | undefined} */
let timerAvviso;
/** Un avviso che se ne va da solo. @param {string} testo */
function avvisaBreve(testo, durata = 2600) {
  avvisa(testo);
  clearTimeout(timerAvviso);
  timerAvviso = setTimeout(() => {
    if ($("#avviso").textContent !== testo) return;
    const senzaRete = inStanza() && !sala.collegata && !sala.assente;
    avvisa(senzaRete ? RETE_PERSA : "");
  }, durata);
}

function chiudiBenvenuto() {
  sala.daInvitare = false;
  sala.iniziata = true;
  $("#benvenuto").hidden = $("#zona-invito").hidden = true;
}

function lasciaSala() {
  chiudiMatch(true);
  chiudiProgramma();
  clearTimeout(sala.timerFine);
  avvisa("");
}

function esciDallaStanza() {
  [sala.timerRete, sala.timerRisposta].forEach(clearTimeout);
  sala.timerRisposta = undefined;
  avvisa("");
  sala.collegata = false;
  const ws = state.ws;
  state.ws = null;
  ws?.close();
}

// Un voto (sì, no) o un veto sul film che è sullo schermo.
/** @param {Decisione} status */
function registra(status) {
  const film = sala.corrente;
  if (!film) return;
  const via = cardSopra();
  if (via) { via.dataset.pos = "via"; via.style.pointerEvents = "none"; }
  film.status = status;
  sala.ultimo = { film, match: state.matches.includes(film), dir: status === "rented" ? 1 : status === "passed" ? -1 : 0 };
  invia({ tipo: "swipe", movieId: film.id, decisione: status });

  const r = ridotto();
  const prossima = cardSotto();
  if (prossima) {
    gsap.to(prossima, { scale: 1, duration: r ? 0 : 0.5, ease: "expo.out" });
    gsap.to(prossima.querySelector(".velo"), { opacity: 0, duration: r ? 0.15 : 0.45, ease: "power2.out" });
    attiva(prossima);
    aggiungiSotto();
  } else {
    sala.swipe = null;
    sala.corrente = null;
    sala.timerFine = setTimeout(mostraFine, r ? 0 : 450);
  }
  updateStats();
}

const occupato = () => !sala.collegata || spareggioAperto() || sala.matchAperto || sala.daInvitare || document.body.classList.contains("programma-aperto");

/** @param {boolean} si */
function vota(si) {
  if (!occupato() && sala.swipe && sala.swipe.attivo) sala.swipe.decidi(si);
}

// Il veto esclude il film per tutta la sala, per questa serata: la card scende ed esce.
function vetoCurrent() {
  const card = cardSopra();
  const film = sala.corrente;
  if (occupato() || !sala.swipe || !sala.swipe.attivo || !card || !film || state.matches.includes(film)) return;
  sala.swipe.disattiva();
  gsap.killTweensOf(card);
  gsap.to(card, { y: 40, scale: 0.92, opacity: 0, duration: ridotto() ? 0.15 : 0.3, ease: "power2.out", onComplete: () => card.remove() });
  avvisaBreve(`«${film.title}» non può più vincere. Con Riavvolgi ci ripensi.`);
  registra("vetoed");
}

// Riavvolgi: annulla l'ultimo voto (o veto). Un match già scattato resta valido.
function riavvolgi() {
  if (occupato() || !sala.ultimo || sala.ultimo.match) return;
  const { film, dir } = sala.ultimo;
  sala.ultimo = null;
  clearTimeout(sala.timerFine);
  film.status = "pending";
  invia({ tipo: "annulla", movieId: film.id });
  const el = monta();
  if (el && !ridotto()) {
    // la card torna da dove era uscita
    if (dir) gsap.from(el, { x: dir * (window.innerWidth * 0.6 + el.offsetWidth), rotation: dir * 14, duration: 0.55, ease: "expo.out" });
    else gsap.from(el, { y: 40, scale: 0.92, duration: 0.45, ease: "expo.out" });
  }
  $("#annuncio").textContent = `Voto annullato: ${film.title} torna sullo schermo.`;
}

// ---------------------------------------------------------------
// La stanza è un WebSocket. Mandiamo il nostro join e i nostri voti; riceviamo il mazzo,
// i conteggi aggregati e i match. I voti degli altri non arrivano mai.
// ---------------------------------------------------------------

/** Un id client stabile per questo browser: chi vota resta riconoscibile anche dopo un ricaricamento. */
function identitaClient() {
  try {
    const salvato = localStorage.getItem(UID_STORAGE);
    if (salvato) return salvato;
    const nuovo = crypto.randomUUID();
    localStorage.setItem(UID_STORAGE, nuovo);
    return nuovo;
  } catch {
    return crypto.randomUUID();
  }
}

/** Il link che porta chiunque nella stanza. */
function linkInvito() {
  return `${location.origin}${location.pathname}?stanza=${state.roomId ?? ""}`;
}

const presentatiInSala = () => invia({ tipo: "join", uid: state.uid, nome: state.participantName });

function connettiStanza() {
  if (!state.roomId || state.ws || sala.assente) return;
  clearTimeout(sala.timerRete);
  const indirizzoWs = new URL(`api/rooms/${state.roomId}/ws`, location.href);
  indirizzoWs.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(indirizzoWs);
  state.ws = ws;
  ws.addEventListener("open", presentatiInSala);
  ws.addEventListener("message", (evento) => riceviMessaggio(/** @type {MessaggioServer} */ (JSON.parse(evento.data))));
  ws.addEventListener("close", () => perdiCollegamento(ws));
}

/** @param {WebSocket} ws */
async function perdiCollegamento(ws) {
  if (state.ws !== ws) return;
  state.ws = null;
  clearTimeout(sala.timerRisposta);
  sala.timerRisposta = undefined;
  const maiEntrati = !sala.collegata;
  scollega();
  avvisa(RETE_PERSA);
  sala.timerRete = setTimeout(connettiStanza, Math.min(15_000, 1000 * 2 ** sala.tentativi++));
  if (!maiEntrati) return;
  // un WebSocket rifiutato non dice perché: la stessa richiesta senza upgrade sì
  const risposta = await fetch(`api/rooms/${state.roomId}/ws`).catch(() => null);
  if (risposta?.status === 404 && document.body.classList.contains("in-sala")) mostraStanzaAssente();
}

function mostraStanzaAssente(titolo = "Questa sala non esiste", testo = "Il link non è completo o è sbagliato: fattelo rimandare.") {
  sala.assente = true;
  clearTimeout(sala.timerRete);
  avvisa("");
  togliCard();
  $("#spareggio").hidden = true;
  const fine = $("#fine");
  fine.innerHTML = `
    <h2>${titolo}</h2>
    <p>${testo}</p>`;
  $("#zona-fine").innerHTML = `
    <button class="btn btn-primario" id="btn-sala-nuova">Apri una stanza</button>
    <button class="link" id="btn-sala-assente">Torna alla home</button>`;
  document.body.classList.add("sala-assente");
  chiudiBenvenuto();
  cambiaStanza(null);
  history.replaceState(passo("view-room"), "", location.pathname);
  $("#btn-sala-nuova").addEventListener("click", () => showScreen("view-create"));
  $("#btn-sala-assente").addEventListener("click", () => showScreen("view-landing"));
  clearTimeout(sala.timerComandi);
  fine.hidden = $("#zona-fine").hidden = false;
  schermo.inert = $("#zona-fine").inert = false;
}

// Il telefono chiude la connessione quando l'app va in secondo piano: al ritorno non si aspetta il prossimo tentativo.
function ricollegaSubito() {
  if (document.visibilityState !== "visible" || !inStanza()) return;
  connettiStanza();
  if (sala.collegata) invia({ tipo: "presente" }); // il collegamento può essere morto in tasca: se nessuno risponde si rifà
}
document.addEventListener("visibilitychange", ricollegaSubito);
window.addEventListener("online", ricollegaSubito);
// senza rete il WebSocket può restare «aperto» per minuti: lo si chiude appena il telefono lo dice
window.addEventListener("offline", tagliaCollegamento);
function tagliaCollegamento() {
  const ws = state.ws;
  if (!ws) return;
  perdiCollegamento(ws);
  ws.close();
}

const ATTESA_RISPOSTA_MS = 5000;

/** La stanza risponde a ogni messaggio: se tace, la linea è morta anche se il telefono non lo dice. @param {MessaggioClient} messaggio */
function invia(messaggio) {
  if (state.ws?.readyState !== WebSocket.OPEN) return;
  state.ws.send(JSON.stringify(messaggio));
  sala.timerRisposta ??= setTimeout(tagliaCollegamento, ATTESA_RISPOSTA_MS);
}

/** @param {MessaggioServer} messaggio */
function riceviMessaggio(messaggio) {
  clearTimeout(sala.timerRisposta);
  sala.timerRisposta = undefined;
  if (messaggio.tipo === "stanza") {
    const mazzoPrima = state.deck; // vuoto al primo ingresso: allora non c'è niente da raccontare
    const matchPrima = new Set(state.matches.map((m) => m.id));
    const persi = mazzoPrima.filter((m) => m.status !== "pending" && !messaggio.tuoi[String(m.id)]).length;
    const confermaPersa = sala.confermaInSospeso && !messaggio.serata;
    sala.confermaInSospeso = false;
    state.filters = messaggio.filtri;
    state.conteggi = messaggio.conteggi;
    state.partecipanti = messaggio.partecipanti;
    state.people = messaggio.partecipanti.length;
    const locale = sala.rimescolata === state.roomId ? state.deck : []; // l'ordine rimescolato è solo nostro
    state.deck = messaggio.mazzo.map((film) => daFilmTmdb(film, messaggio.tuoi[String(film.id)] ?? "pending"));
    if (locale.length > 0) {
      const posto = new Map(locale.map((film, i) => [film.id, i]));
      state.deck.sort((a, b) => (posto.get(a.id) ?? 0) - (posto.get(b.id) ?? 0));
    }
    sala.collegata = true;
    sala.tentativi = 0;
    try { localStorage.setItem(STANZA_STORAGE, state.roomId ?? ""); } catch { /* navigazione privata: al rientro si riscrive il nome */ }
    // anche dopo una ricarica: chi è andato a mandare il link ritrova l'invito
    sala.daInvitare = !sala.iniziata && messaggio.spareggio?.fase === "solo" && Object.keys(messaggio.tuoi).length === 0;
    $("#benvenuto").hidden = $("#zona-invito").hidden = !sala.daInvitare;
    schermo.inert = $("#zona-fine").inert = false;
    avvisa("");
    const fasePrima = state.spareggio?.fase;
    state.spareggio = messaggio.spareggio;
    sala.ultimo = null; // era un film del mazzo di prima del rientro
    state.matches = [];
    for (const match of messaggio.match) {
      const film = state.deck.find((m) => m.id === match.movieId);
      if (film) {
        film.voteCount = match.si;
        state.matches.push(film);
      }
    }
    const vincitore = aggiungiVincitore();
    renderFila();
    renderMatches();
    saveHistorySession(); // i match scattati mentre non c'eri
    if (messaggio.serata || schermataAttiva("view-summary")) {
      riceviSerata(messaggio.serata);
      if (confermaPersa) avvisaBreve(CONFERMA_PERSA, 4000);
      return;
    }
    state.serata = null;
    const el = monta();
    if (!sala.matchAperto) entra(el); // a luci spente la card aspetta dietro la proiezione
    // lo aspettavamo ed è stato deciso mentre eravamo scollegati
    if (vincitore && (fasePrima === "attesa" || fasePrima === "scelta")) proiettaVincitore(vincitore, fasePrima === "scelta");
    const nuovo = mazzoPrima.length > 0 && messaggio.match.filter((m) => !matchPrima.has(m.movieId)).at(-1);
    if (nuovo) annunciaMatch(nuovo.movieId, `${nuovo.si} sì su ${nuovo.membri}. È successo mentre non c'eri.`);
    if (confermaPersa) avvisaBreve(CONFERMA_PERSA, 4000);
    else if (persi) avvisaBreve(persi === 1 ? "1 voto non è arrivato: il film torna nel mazzo." : `${persi} voti non sono arrivati: i film tornano nel mazzo.`, 4000);
    return;
  }
  if (messaggio.tipo === "aggiornamento") {
    sala.confermaInSospeso = false;
    state.conteggi = messaggio.conteggi;
    state.partecipanti = messaggio.partecipanti;
    state.people = messaggio.partecipanti.length;
    renderFila();
    riceviSpareggio(messaggio.spareggio);
    riceviSerata(messaggio.serata, messaggio.riapertaDa);
    return;
  }
  if (messaggio.tipo === "match") {
    riceviMatch(messaggio.movieId, messaggio.si, messaggio.membri);
    return;
  }
  if (messaggio.codice === "piena") {
    esciDallaStanza();
    return mostraStanzaAssente("Questa sala è piena", messaggio.motivo);
  }
  avvisa(messaggio.motivo);
}

/**
 * Un titolo ha raggiunto la soglia: va in programma e le luci si spengono per tutti.
 * Se era già in programma è arrivato un sì in ritardo: cambia solo il numero.
 * @param {number} movieId
 * @param {number} si
 * @param {number} membri
 */
function riceviMatch(movieId, si, membri) {
  const film = state.deck.find((m) => m.id === movieId);
  if (!film) return;
  film.voteCount = si;
  const nuovo = !state.matches.includes(film);
  if (nuovo) state.matches.push(film);
  renderMatches();
  saveHistorySession();
  if (!nuovo) return;
  if (sala.ultimo?.film === film) sala.ultimo.match = true;
  togliVinti();
  const usciti = membri > state.people ? ", contando chi è uscito" : ""; // sennò il numero non torna con le poltrone
  const esito = film.status === "passed" ? "Tu avevi detto no, ma la sala ha deciso così." : si === membri ? "Tutti d'accordo." : "Maggioranza raggiunta.";
  setTimeout(() => annunciaMatch(movieId, `${si} sì su ${membri}${usciti}. ${esito}`), ridotto() ? 0 : 220);
}

/**
 * Le luci si spengono, ma mai sotto il dito. A chi legge un biglietto, o ha già le luci spente su un altro film, basta un avviso.
 * @param {number} movieId
 * @param {string} voti
 */
function annunciaMatch(movieId, voti) {
  const film = state.matches.find((m) => m.id === movieId);
  if (!film || !inStanza() || state.serata) return;
  if (ditoGiu) { setTimeout(() => annunciaMatch(movieId, voti), 220); return; }
  const occupata = sala.matchAperto || sala.daInvitare || document.body.classList.contains("programma-aperto");
  if (schermataAttiva("view-room") && !occupata) apriMatch(film, voti);
  else avvisaBreve(`Match: «${film.title}». ${voti}`, 4000);
}

// ---------------------------------------------------------------
// Lo spareggio: tutti hanno finito il mazzo e nessun film ha vinto. Decide la stanza quando si apre,
// quali film ne fanno parte e chi vince; qui si mostra soltanto.
// ---------------------------------------------------------------

function spareggioAperto() { return state.spareggio?.fase === "scelta"; }

/** Il film dello spareggio va in programma come gli altri. Ritorna il film se è appena arrivato. */
function aggiungiVincitore() {
  const esito = state.spareggio;
  if (esito?.fase !== "deciso") return null;
  const film = state.deck.find((m) => m.id === esito.vincitore);
  if (!film || state.matches.some((m) => m.id === film.id)) return null;
  film.spareggio = true;
  state.matches.push(film);
  return film;
}

/**
 * @param {FilmMazzo} film
 * @param {boolean} conScelta si è scelto fra più film, non ne era rimasto uno solo
 */
function proiettaVincitore(film, conScelta) {
  const sorteggio = state.spareggio?.fase === "deciso" && state.spareggio.sorteggio;
  const come = sorteggio ? "Parità: ha deciso il sorteggio." : conScelta ? "Il più scelto allo spareggio." : "Il film dello spareggio.";
  apriMatch(film, come);
}

/**
 * Qualcuno ha confermato il film, o ci ha ripensato: vale per tutti, anche per chi si collega dopo.
 * @param {Serata | null} nuova
 * @param {string} [riapertaDa]
 */
function riceviSerata(nuova, riapertaDa) {
  const uguale = JSON.stringify(nuova) === JSON.stringify(state.serata);
  const nelRiepilogo = schermataAttiva("view-summary");
  if (uguale && (!nuova || nelRiepilogo)) return;
  state.serata = nuova;
  renderMatches();
  if (!nuova) return avvisaBreve(`${riapertaDa ? `${riapertaDa} ha riaperto la scelta` : "La scelta è riaperta"}: potete confermare un altro film.`, 4000);
  const film = state.matches.find((m) => m.id === nuova.movieId);
  $("#annuncio").textContent = `Stasera si guarda ${film?.title}. ${chiHaConfermato(nuova)}`;
  if (nelRiepilogo) return;
  // il riepilogo prende il posto della sala: con Indietro non si rientra in una sala chiusa
  history.replaceState(passo("view-summary"), "", indirizzo("view-summary"));
  showScreen("view-summary", true);
  $("#summary-titolo").focus({ preventScroll: true });
  // si apre mentre uno sta toccando altro: «Torna in sala» sotto il dito riaprirebbe la serata a tutti
  const azioni = $("#view-summary .pagina-azioni");
  azioni.inert = true;
  setTimeout(() => { azioni.inert = false; }, 1000);
}

/** @param {Serata} serata */
const chiHaConfermato = ({ da, tua }) => (tua ? "Confermato da te, per tutti." : `Confermato da ${da}, per tutti.`);

/** «Guardiamo questo»: il riepilogo si apre quando la stanza risponde, a tutti insieme. @param {number} movieId */
function conferma(movieId) {
  if (!sala.collegata) return avvisa(RETE_PERSA);
  sala.confermaInSospeso = true;
  invia({ tipo: "conferma", movieId });
}

/** @param {StatoSpareggio | null} nuovo */
function riceviSpareggio(nuovo) {
  if (JSON.stringify(nuovo) === JSON.stringify(state.spareggio)) return;
  const eraAperto = spareggioAperto();
  state.spareggio = nuovo;
  const vincitore = aggiungiVincitore();
  if (vincitore) {
    sala.ultimo = null;
    renderMatches();
    saveHistorySession();
    updateStats();
    proiettaVincitore(vincitore, eraAperto);
  } else if (spareggioAperto()) {
    if (eraAperto) return renderSpareggio();
    clearTimeout(sala.timerFine);
    sala.ultimo = null;
    updateStats();
    // l'ultima card finisce di uscire, poi si accendono i tre schermi
    sala.timerFine = setTimeout(() => entra(monta()), ridotto() ? 0 : 450);
  } else if (!$("#fine").hidden && !sala.matchAperto) {
    mostraFine();
  }
}

function mostraSpareggio() {
  if (state.spareggio?.fase !== "scelta") return;
  $("#finalisti").innerHTML = state.spareggio.film
    .map((id) => state.deck.find((m) => m.id === id))
    .filter((film) => film !== undefined)
    .map((film) => `
      <button type="button" class="finalista" data-id="${film.id}">
        <span class="finalista-schermo" style="${stileFoto(film)}">${formaDi(film)}</span>
        <span class="finalista-titolo"><span>${escapa(film.title)}</span></span>
      </button>`)
    .join("");
  $("#spareggio").hidden = false;
  renderSpareggio();
  updateStats();
  $("#annuncio").textContent = "Nessun match: c'è lo spareggio. Scegli uno dei film sullo schermo.";
  if (!ridotto()) gsap.from(".finalista", { y: 14, scale: 0.96, duration: 0.6, stagger: 0.07, ease: "expo.out", clearProps: "transform" });
}

function renderSpareggio() {
  if (state.spareggio?.fase !== "scelta") return;
  const { tua, mancano, procedibile } = state.spareggio;
  $("#finalisti").classList.toggle("scelto", tua !== null);
  $$(".finalista").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.id) === tua)));
  $("#spareggio-attesa").innerHTML = tua === null ? "Vince il più scelto. Nessuno vede la tua scelta." : `<span>${chiManca("scegliere", mancano, procedibile)}</span>${procedibile ? PROCEDI : ""}`;
}

/**
 * @param {string} cosa
 * @param {number} mancano
 * @param {boolean} procedibile mancano solo persone uscite: si può andare avanti senza
 */
function chiManca(cosa, mancano, procedibile) {
  const chi = mancano === 1 ? "Manca ancora 1 persona" : `Mancano ancora ${mancano} persone`;
  return procedibile ? `${chi}, ma ${mancano === 1 ? "è uscita" : "sono uscite"}.` : `${chi} a ${cosa}.`;
}
const PROCEDI = `<button type="button" class="btn btn-primario" data-procedi>Avanti senza</button>`;

$(".sala").addEventListener("click", (e) => {
  const bersaglio = /** @type {Element} */ (e.target);
  const finalista = /** @type {HTMLElement | null} */ (bersaglio.closest(".finalista"));
  const scelto = Number(finalista?.dataset.id);
  if (finalista && !(state.spareggio?.fase === "scelta" && state.spareggio.tua === scelto)) invia({ tipo: "scelta", movieId: scelto });
  if (bersaglio.closest("[data-procedi]")) invia({ tipo: "procedi" });
});
document.addEventListener("click", (e) => { // il pulsante c'è sul biglietto in sala e nel riepilogo
  const pulsante = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest("[data-conferma]"));
  if (pulsante) conferma(Number(pulsante.dataset.conferma));
});

/** La pagina TMDB con noleggio e streaming in Italia (dati JustWatch). @param {FilmMazzo} m */
const linkDove = (m) => `https://www.themoviedb.org/movie/${m.id}/watch?locale=IT`;

/** Come un film è finito in programma. @param {FilmMazzo} m */
const comeHaVinto = (m) => (m.spareggio ? "allo spareggio" : `${m.voteCount} sì`);

// La fila: una poltrona a testa, con qualcuno seduto dentro. L'aspetto dipende solo dal nome:
// Giulia ha la stessa faccia su tutti i telefoni.
const MAGLIE = ["#5E9FA3", "#E2A24A", "#D98A93", "#7C8FC4", "#8DA86B", "#B98BC0"];
const PELLI = ["#E9B48F", "#C98A62", "#F1C7A6", "#8A5637"];
const CAPELLI = ["#6E4A3A", "#C9CEDB", "#C4633A", "#2E2A33", "#E0B565"];
const CORTI = `<path d="M7.5-6A9.9 9.9 0 1 0-5 8.6C-3.5 4-4-1 0-3.5 3-4.5 6-4 7.5-6z"/>`;
const PETTINATURE = [
  CORTI,
  `<path d="M7.5-6A10 10 0 0 0-10-2C-11.5 6-11 13-8 18L0 17C-3 10-4-1 0-3.5 3-4.5 6-4 7.5-6z"/>`,
  `${CORTI}<circle cx="-7.5" cy="-9" r="4.2"/>`,
  `<circle cx="-7" cy="-6" r="5"/><circle cx="-1" cy="-9" r="5"/><circle cx="4.5" cy="-7.5" r="3.8"/><circle cx="-9.5" cy="0" r="4.5"/><circle cx="-7" cy="5.5" r="4"/>`,
];

/** @param {string} nome */
function ominoDi(nome) {
  let n = 7;
  for (const c of nome.toLowerCase()) n = (n * 31 + (c.codePointAt(0) ?? 0)) % 1_000_003;
  /** Ogni tratto prende cifre diverse dello stesso numero. @param {string[]} da @param {number} passo */
  const scegli = (da, passo) => da[Math.floor(n / passo) % da.length];
  const pelle = scegli(PELLI, 7);
  return `<svg class="omino" viewBox="0 0 54 74" aria-hidden="true">
    <path d="M11 50V37a11 11 0 0 1 11-11h10a11 11 0 0 1 11 11v13z" fill="${scegli(MAGLIE, 1)}"/>
    <g transform="translate(27 15) scale(${n % 2 ? 1 : -1} 1)"><circle r="9.5" fill="${pelle}"/><circle cx="9.6" cy="1.5" r="1.9" fill="${pelle}"/><g fill="${scegli(CAPELLI, 41)}">${scegli(PETTINATURE, 211)}</g><circle cx="5" cy="-1.5" r="1.1" fill="#1A2030"/><path d="M4 4.4q2 1.6 3.8 0" fill="none" stroke="#1A2030" stroke-width="1.1" stroke-linecap="round"/></g>
  </svg>`;
}

/** Chi è già seduto: arriva un aggiornamento a ogni voto, e la fila si rifà solo se cambia qualcuno. @type {string[]} */
let seduti = [];
function renderFila() {
  if (state.people > 1) chiudiBenvenuto();
  descriviFila();
  if (JSON.stringify(seduti) === JSON.stringify(state.partecipanti)) return;
  const prima = [...seduti];
  seduti = state.partecipanti;
  $$("#fila .poltrona").forEach((sedia) => sedia.remove());
  const io = seduti.indexOf(state.participantName); // due persone con lo stesso nome: una sola sono io
  $("#fila").insertAdjacentHTML("beforeend", seduti
    .map((nome, i) => `<li class="poltrona${i === io ? " tu" : ""}">${ominoDi(nome)}<span class="schienale"></span><span class="nome">${escapa(i === io ? "Tu" : nome)}</span></li>`)
    .join(""));
  if (ridotto()) return;
  // chi arriva si siede: spunta da dietro lo schienale
  const nuovi = $$("#fila .poltrona").filter((_, i) => {
    const posto = prima.indexOf(seduti[i]);
    if (posto >= 0) prima.splice(posto, 1);
    return posto < 0;
  });
  if (nuovi.length) gsap.from(nuovi.map((sedia) => $(".omino", sedia)), { yPercent: 32, opacity: 0, duration: 0.45, stagger: 0.06, ease: "power3.out", clearProps: "transform,opacity" });
}

function descriviFila() {
  const film = sala.corrente;
  const votanti = film ? state.conteggi[film.key]?.votanti ?? 0 : 0;
  $("#fila").setAttribute("aria-label", `In sala: ${state.people} persone. Hanno già votato questo film: ${votanti}.`);
}

/**
 * Le righe del biglietto, uguali in sala e nel riepilogo.
 * @param {FilmMazzo[]} film
 */
const vociBiglietto = (film) => film
  .map((m) => `<li style="${stileFoto(m)}"><span class="foto">${formaDi(m)}</span><span><b>${escapa(m.title)}</b><small>${rigaDati(comeHaVinto(m), m.genre, m.releaseYear)}</small><a class="dove" href="${linkDove(m)}" target="_blank" rel="noopener" aria-label="Dove vederlo, ${escapa(m.title)}: ${escapa(CQMazzo.testoDove(m))}">${escapa(CQMazzo.testoDove(m))}</a>${state.serata ? "" : `<button type="button" class="btn conferma" data-conferma="${m.id}" aria-label="Guardiamo questo: ${escapa(m.title)}">Guardiamo questo</button>`}</span></li>`)
  .join("");

function renderMatches() {
  $("#n-match").textContent = String(state.matches.length);
  $("#apri-programma").hidden = state.matches.length === 0;
  $("#match-list").innerHTML = vociBiglietto(perVoti());
  if (schermataAttiva("view-summary")) renderSummary();
  // le righe si sono spostate: per un attimo non si tocca, o si confermerebbe il film sbagliato
  const ordine = JSON.stringify([state.serata?.movieId, ...perVoti().map((m) => m.id)]);
  if (ordine === sala.ordine) return;
  sala.ordine = ordine;
  const elenchi = $$("#match-list, #summary-list");
  elenchi.forEach((el) => { el.inert = true; });
  clearTimeout(sala.timerElenco);
  sala.timerElenco = setTimeout(() => elenchi.forEach((el) => { el.inert = false; }), 1000);
}

function updateStats() {
  const daVotare = new Set(pendenti());
  $("#stat-remaining").textContent = String(daVotare.size);
  const annullabile = sala.collegata && !spareggioAperto() && sala.ultimo !== null && !sala.ultimo.match;
  $pulsante("#btn-rewind").disabled = !annullabile;
  const finito = daVotare.size === 0;
  $pulsante("#btn-rent").disabled = $pulsante("#btn-pass").disabled = $pulsante("#btn-veto").disabled = finito || !sala.collegata || spareggioAperto();
  if (sala.corrente && state.matches.includes(sala.corrente)) $pulsante("#btn-veto").disabled = true; // ha già vinto
}

function mostraFine() {
  togliCard();
  updateStats();
  const hasMatches = state.matches.length > 0;
  const { spareggio } = state;
  const aspetta = spareggio?.fase === "attesa" ? spareggio : null; // gli altri stanno ancora votando: non è finita per tutti
  const daSolo = spareggio?.fase === "solo";
  const testo = hasMatches ? (state.matches.length > 1 ? "Avete più di un film in programma: scegliete quello di stasera." : "Il film di stasera c'è.")
    : daSolo ? "I tuoi voti sono salvati. Per un match serve almeno un'altra persona."
    : aspetta ? "Se nessun film fa match, si va allo spareggio."
    : `Avete visto tutti i film, e nessun match è scattato.${spareggio?.fase === "niente" ? " Provate con altri filtri, o rivotate gli stessi." : ""}`;
  const daRimescolare = CQMazzo.rimescolabili(state.deck, state.matches).length > 0;
  const fine = $("#fine");
  fine.innerHTML = `
    ${hasMatches ? `<div class="fine-locandine">${state.matches.slice(0, 3).map((m) => `<span class="foto" style="${stileFoto(m)}">${formaDi(m)}</span>`).join("")}</div>` : ""}
    <h2>${aspetta || daSolo ? "Hai finito il mazzo" : "Fine del mazzo"}</h2>
    ${aspetta ? `<p class="fine-chi">${chiManca("finire", aspetta.mancano, aspetta.procedibile)}</p>` : ""}
    <p>${testo}</p>`;
  const niente = spareggio?.fase === "niente"; // rivotare film già scartati è il ripiego, non la via principale
  const principale = niente ? `<button class="btn btn-primario" id="btn-altri-filtri">Apri un'altra stanza</button>` : hasMatches ? `<button class="btn btn-primario" id="btn-view-summary">Vedi il riepilogo</button>` : aspetta?.procedibile ? PROCEDI : daSolo ? `<button class="btn btn-primario" id="btn-invita-fine">Invita il gruppo</button>` : "";
  const zona = $("#zona-fine");
  const comandi = () => [...zona.querySelectorAll("button")].map((b) => b.id).join();
  const prima = zona.hidden ? "" : comandi();
  zona.innerHTML = `
    ${principale}
    ${daRimescolare && !daSolo ? `<button class="${principale || aspetta ? "link" : "btn btn-primario"}" id="btn-new-deck">Rivota gli stessi film</button>` : ""}
    ${$pulsante("#btn-rewind").disabled || niente ? "" : `<button class="link" id="btn-ripensaci">Annulla l'ultimo voto</button>`}`;
  zona.hidden = false;
  zona.querySelector("#btn-ripensaci")?.addEventListener("click", riavvolgi);
  zona.querySelector("#btn-altri-filtri")?.addEventListener("click", () => showScreen("view-create"));
  zona.querySelector("#btn-invita-fine")?.addEventListener("click", invita);
  zona.querySelector("#btn-new-deck")?.addEventListener("click", openNewDeck);
  if (hasMatches) $("#btn-view-summary").addEventListener("click", () => showScreen("view-summary"));
  if (comandi() !== prima) {
    // nascono dove un attimo prima si votava: per un secondo non rispondono, o un tocco in più rivoterebbe tutto
    zona.inert = true;
    clearTimeout(sala.timerComandi);
    sala.timerComandi = setTimeout(() => {
      zona.inert = !sala.collegata;
      if (!zona.hidden && document.activeElement === document.body) zona.querySelector("button")?.focus({ preventScroll: true });
    }, 1000);
  }
  const primaVolta = fine.hidden;
  fine.hidden = false;
  if (primaVolta && !ridotto()) gsap.fromTo(fine, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.45, ease: "expo.out" });
}

// ---------------------------------------------------------------
// Nuovo mazzo: si riparte con i titoli non ancora matchati,
// in un ordine nuovo — i match trovati restano validi.
// ---------------------------------------------------------------

function shuffleDeck() {
  for (let i = state.deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.deck[i], state.deck[j]] = [state.deck[j], state.deck[i]];
  }
}

function openNewDeck() {
  // i match restano validi e i titoli vietati restano fuori: tutti gli altri tornano in gioco
  CQMazzo.rimescolabili(state.deck, state.matches).forEach((m) => { m.status = "pending"; });

  invia({ tipo: "rimescola" });
  shuffleDeck();
  sala.rimescolata = state.roomId;
  sala.ultimo = null;
  entra(monta());
}

// ---------------------------------------------------------------
// Il momento del match: le luci di sala si spengono piano, come
// quando parte il film. Resta acceso solo lo schermo, con il titolo
// scelto. "Continua a votare" riaccende le luci.
// ---------------------------------------------------------------

/**
 * @param {FilmMazzo} film
 * @param {string} voti come ha vinto
 */
function apriMatch(film, voti) {
  if (!$("#view-room").classList.contains("is-active")) return;
  sala.matchAperto = true;
  [sala.timerFine, sala.timerComandi].forEach(clearTimeout); // la fine del mazzo la mostra chiudiMatch
  chiudiProgramma();
  const pro = $("#proiezione");
  pro.setAttribute("style", stileFoto(film));
  $("#p-foto").innerHTML = formaDi(film);
  $("#btn-celebration-continue").textContent = pendenti().length ? "Continua a votare" : "Torna in sala";
  $("#p-titolo").textContent = film.title;
  $("#p-voti").textContent = voti;
  $("#p-dove").textContent = CQMazzo.testoDove(film);
  $("#annuncio").textContent = `Stasera si guarda ${film.title}. ${voti} ${CQMazzo.testoDove(film)}.`;

  const comandi = $$("#zona-voto, #zona-fine");
  const zonaMatch = $("#zona-match");
  const pulsante = $("#btn-guardiamo");
  pulsante.onclick = () => conferma(film.id);
  const card = $$(".card, .fine, .spareggio", schermo);
  const righe = [$("#p-occhiello"), $("#p-titolo"), $("#p-voti"), $("#p-dove")];
  comandi.forEach((c) => { c.inert = true; });
  card.forEach((c) => { c.inert = true; });
  pro.hidden = false;
  zonaMatch.hidden = false;
  // i pulsanti nascono dove un attimo prima c'era «Sì»: finché non si vedono bene non rispondono
  zonaMatch.inert = true;
  const pronti = () => { zonaMatch.inert = false; pulsante.focus({ preventScroll: true }); };
  if (sala.sequenza) sala.sequenza.kill();
  gsap.killTweensOf("#fine"); // se stava entrando non deve riaffiorare dietro la proiezione

  if (ridotto()) {
    gsap.set(card, { opacity: 0 });
    gsap.set(comandi, { opacity: 0 });
    gsap.set("#fila", { filter: "brightness(0.36)" });
    gsap.set(righe, { opacity: 1, y: 0 });
    gsap.set(pro, { scale: 1 });
    sala.sequenza = gsap.timeline({ onComplete: pronti })
      .fromTo(["#luci", pro, zonaMatch], { opacity: 0 }, { opacity: (i) => (i === 0 ? 0.9 : 1), duration: 0.2 })
      .to({}, { duration: 0.6 }); // il tempo di accorgersene
    return;
  }

  const LENTO = 2.2; // il tempo di un dimmer di sala
  sala.sequenza = gsap.timeline({ onComplete: pronti })
    // la sala: pareti, poltrone e comandi scendono insieme, piano
    .to("#luci", { opacity: 0.9, duration: LENTO, ease: "sine.inOut" }, 0)
    .to("#fila", { filter: "brightness(0.36)", duration: LENTO, ease: "sine.inOut" }, 0)
    .to(comandi, { opacity: 0, duration: 0.7, ease: "power1.out" }, 0)
    // lo schermo: il mazzo lascia il posto al film scelto, che resta acceso
    .to(card, { opacity: 0, duration: 0.4, ease: "power1.out" }, 0)
    .fromTo(pro, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.9, ease: "power2.out" }, 0.1)
    // i titoli: il titolo guida, le altre due righe lo seguono da vicino
    .fromTo(righe[1], { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out" }, 0.55)
    .fromTo(righe[0], { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.75)
    .fromTo(righe.slice(2), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.95)
    // mentre il buio si completa lo schermo si avvicina appena
    .to(pro, { scale: 1.035, duration: LENTO - 0.9, ease: "sine.inOut" }, 1.0)
    // a luci quasi spente arriva il comando per tornare a votare
    .fromTo(zonaMatch, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" }, 1.5);
}

function chiudiMatch(subito = false) {
  if (!sala.matchAperto) return;
  const pro = $("#proiezione");
  const comandi = $$("#zona-voto, #zona-fine");
  const zonaMatch = $("#zona-match");
  const card = $$(".card, .fine, .spareggio", schermo);
  if (sala.sequenza) sala.sequenza.kill();
  const fatto = () => {
    pro.hidden = true;
    zonaMatch.hidden = true;
    $("#zona-voto").inert = false;
    $("#zona-fine").inert = !sala.collegata;
    card.forEach((c) => { c.inert = c.dataset.pos === "sotto"; });
    $("#spareggio").hidden = true;
    gsap.set(["#luci", "#fila", pro, zonaMatch, ...comandi, ...card], { clearProps: "opacity,filter,transform" });
    const s = cardSotto();
    if (s) gsap.set(s, { scale: 0.94 }); // la card sotto tiene la sua scala ridotta
    sala.matchAperto = false;
    if (subito) return;
    if (pendenti().length === 0) mostraFine();
    else if (!cardSopra()) entra(monta()); // lo spareggio aveva preso il posto del mazzo
    else togliVinti();
    // il numero in alto fa un piccolo scatto: il film è arrivato in programma
    if (!ridotto()) gsap.fromTo("#n-match", { scale: 1.35 }, { scale: 1, duration: 0.45, ease: "back.out(2.5)" });
    const dopo = pendenti().length ? $("#btn-rent") : $("#zona-fine button");
    dopo?.focus({ preventScroll: true });
  };
  if (subito || ridotto()) return fatto();
  // le luci tornano su più in fretta di come sono scese
  sala.sequenza = gsap.timeline({ onComplete: fatto })
    .to("#luci", { opacity: 0, duration: 0.8, ease: "power2.out" }, 0)
    .to("#fila", { filter: "brightness(1)", duration: 0.8, ease: "power2.out" }, 0)
    .to([pro, zonaMatch], { opacity: 0, duration: 0.3, ease: "power1.out" }, 0)
    .to(card.filter((c) => c.id !== "spareggio"), { opacity: 1, duration: 0.45, ease: "power1.out" }, 0.2)
    .to(comandi, { opacity: 1, duration: 0.45, ease: "power1.out" }, 0.25);
}

// ---------------------------------------------------------------
// Il biglietto della serata (su telefono sale dal basso)
// ---------------------------------------------------------------

function apriProgramma() {
  if (sala.matchAperto) { // il tocco non si perde: le luci tornano su subito e si apre il biglietto
    chiudiMatch();
    sala.sequenza?.progress(1);
  }
  document.body.classList.add("programma-aperto");
  $("#chiudi-programma").focus({ preventScroll: true });
}

function chiudiProgramma() {
  if (!document.body.classList.contains("programma-aperto")) return;
  document.body.classList.remove("programma-aperto");
  $("#apri-programma").focus({ preventScroll: true });
}

$("#apri-programma").addEventListener("click", apriProgramma);
$("#chiudi-programma").addEventListener("click", chiudiProgramma);
$("#fondale").addEventListener("click", chiudiProgramma);

// ---------------------------------------------------------------
// Comandi della sala: pulsanti e tastiera (← no, → sì, Z riavvolgi)
// ---------------------------------------------------------------

$("#btn-rent").addEventListener("click", () => vota(true));
$("#btn-pass").addEventListener("click", () => vota(false));
$("#btn-veto").addEventListener("click", vetoCurrent);
$("#btn-rewind").addEventListener("click", riavvolgi);
$("#btn-celebration-continue").addEventListener("click", () => chiudiMatch());
$("#btn-inizia").addEventListener("click", chiudiBenvenuto);

document.addEventListener("keydown", (e) => {
  if (!$("#view-room").classList.contains("is-active")) return;
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; // un tasto tenuto giù vale un voto solo
  const bersaglio = /** @type {HTMLElement | null} */ (e.target);
  if (bersaglio && /^(INPUT|TEXTAREA|SELECT)$/.test(bersaglio.tagName)) return;
  if (e.key === "Escape") { chiudiMatch(); chiudiProgramma(); }
  if (e.key === "ArrowRight") { e.preventDefault(); vota(true); }
  if (e.key === "ArrowLeft") { e.preventDefault(); vota(false); }
  if (e.key === "z" || e.key === "Z" || e.key === "Backspace") riavvolgi();
});

/**
 * Su telefono il menu di condivisione, altrimenti si copia.
 * @param {{ text?: string, url?: string }} cosa
 * @param {string} copiato
 */
async function condividi(cosa, copiato) {
  const testo = [cosa.text, cosa.url].filter(Boolean).join(" ");
  try {
    if (navigator.maxTouchPoints > 0 && navigator.share) return await navigator.share(cosa);
    await navigator.clipboard.writeText(testo);
    avvisaBreve(copiato);
  } catch (errore) {
    if (errore instanceof DOMException && errore.name === "AbortError") return; // ha chiuso il menu
    prompt("Copia da qui:", testo);
  }
}

const invita = () => condividi({ url: linkInvito() }, "Link copiato: mandalo al gruppo.");
$$("[data-invita]").forEach((b) => b.addEventListener("click", invita));
$("#btn-condividi").addEventListener("click", () => {
  const [scelto, ...altri] = perVoti();
  condividi({ text: `Stasera si guarda ${scelto.title}. ${CQMazzo.testoDove(scelto)}.${altri.length ? ` In lista anche: ${altri.map((m) => m.title).join(", ")}.` : ""} Dettagli:`, url: linkDove(scelto) }, "Copiato: incollalo nel gruppo.");
});

const OGGI = new Date().toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
$$("[data-oggi]").forEach((el) => { el.textContent = OGGI; });

// ---------------------------------------------------------------
// Cronologia del gruppo — persistita in localStorage, per questo
// browser. Niente account né storico condiviso tra browser (README §4).
// ---------------------------------------------------------------

const HISTORY_KEY = "cinequorum_history_v1";

/** @typedef {{ id: string, date: string, matches: { key: string, title: string, genre: string, tag: string, voteCount?: number, posterPath?: string | null }[] }} SerataSalvata */

/** @returns {SerataSalvata[]} */
function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistorySession() {
  if (state.matches.length === 0 || !state.roomId) return;
  try {
    const history = loadHistory();
    const existing = history.find((s) => s.id === state.roomId);
    const record = {
      id: state.roomId,
      date: existing?.date ?? new Date().toISOString(),
      matches: state.matches.map((m) => ({ key: m.key, title: m.title, genre: m.genre, tag: m.tag, voteCount: m.voteCount, posterPath: m.posterPath })),
    };
    if (existing) {
      Object.assign(existing, record);
    } else {
      history.unshift(record);
    }
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // storage pieno o non disponibile (es. navigazione privata): la cronologia
    // resta solo in memoria per questa sessione, il resto dell'app funziona uguale
  }
}

function alreadyMatchedKeys() {
  return new Set(loadHistory().flatMap((s) => s.matches.map((m) => m.key)));
}

function renderHistory() {
  const history = loadHistory();
  const statsEl = $("#history-stats");
  const listEl = $("#history-list");

  const allMatches = history.flatMap((s) => s.matches);

  statsEl.hidden = history.length < 5; // con poche serate i numeri non dicono niente
  statsEl.innerHTML = `
    <div class="numero"><span class="value">${history.length}</span><span class="label">Serate registrate</span></div>
    <div class="numero"><span class="value">${allMatches.length}</span><span class="label">Film scelti in totale</span></div>
    <div class="numero"><span class="value">${escapa(CQMazzo.generePiuScelto(allMatches) ?? "Nessuno")}</span><span class="label">Genere più scelto</span></div>
  `;

  if (history.length === 0) {
    listEl.innerHTML = `<li class="vuoto"><p>Nessuna serata ancora registrata su questo browser. Apri una stanza e trova un match per iniziare la cronologia.</p></li>`;
    return;
  }

  listEl.innerHTML = history
    .map((s) => {
      const date = new Date(s.date).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
      return `
        <li class="serata">
          <p class="serata-data">${date}</p>
          <ul class="elenco">${s.matches.map((m) => `<li style="${stileFoto(m)}"><span class="foto">${formaDi({ tag: m.tag, posterPath: m.posterPath ?? null })}</span><b>${escapa(m.title)}</b></li>`).join("")}</ul>
        </li>`;
    })
    .join("");
}

// ---------------------------------------------------------------
// Riepilogo di fine serata — i match ordinati per popolarità,
// col numero di sì: un ordine che qui ha senso mostrare.
// ---------------------------------------------------------------

/** Prima il film confermato, poi per numero di sì. */
const perVoti = () => [...state.matches].sort((a, b) => Number(b.id === state.serata?.movieId) - Number(a.id === state.serata?.movieId) || (b.voteCount ?? 0) - (a.voteCount ?? 0));

function renderSummary() {
  const nessuno = state.matches.length === 0;
  const { serata } = state;
  $("#summary-titolo").textContent = nessuno ? "Nessun match, per ora" : serata ? "Stasera si guarda" : "In programma";
  $("#summary-chi").textContent = serata ? chiHaConfermato(serata) : nessuno ? "" : "Quando siete d'accordo, uno di voi conferma il film per tutti.";
  $("#btn-back-to-room").hidden = serata?.riapribile === false;
  $("#summary-nota").hidden = !serata;
  $("#summary-nota").textContent = serata?.riapribile === false ? "La scelta è stata fatta prima che entrassi. La può riaprire solo chi c'era." : "Tornando in sala la scelta si riapre per tutti.";
  $(".biglietto-grande").hidden = nessuno;
  $("#btn-condividi").hidden = !serata;
  // a serata decisa sul biglietto c'è un film solo
  const [primo, ...altri] = perVoti();
  $("#summary-list").innerHTML = vociBiglietto(serata ? [primo] : perVoti());
  $("#summary-altri").textContent = serata && altri.length ? `Vi piaceva anche ${altri.map((m) => `«${m.title}»`).join(", ")}.` : "";
}

// ---------------------------------------------------------------
// Init
// ---------------------------------------------------------------

// chi arriva da un invito trova la stessa compagnia in sala
$$("#home-fila .poltrona").forEach((sedia, i) => {
  const omino = $(".omino", sedia);
  if (omino) $$("#join-fila .poltrona")[i].prepend(omino.cloneNode(true));
});
initCreateRoomForm();
mostraHome();

history.replaceState({ schermata: "view-landing" }, "");
const stanzaDaLink = new URLSearchParams(location.search).get("stanza");
if (stanzaDaLink !== null) apriLink(stanzaDaLink);

/** Dal link si entra; chi c'era già rientra senza ripresentarsi. Un link sbagliato si dice prima di chiedere il nome. @param {string} id */
async function apriLink(id) {
  if (!RE_ID_STANZA.test(id)) return linkSbagliato();
  state.roomId = id;
  let ultima = "";
  try { ultima = localStorage.getItem(STANZA_STORAGE) ?? ""; } catch { /* navigazione privata */ }
  const conosciuto = ultima === id && joinNameInput.value !== "";
  if (conosciuto) state.participantName = joinNameInput.value;
  const schermata = conosciuto ? "view-room" : "view-join";
  history.replaceState(passo(schermata), "");
  showScreen(schermata, true);
  if (conosciuto) return; // se intanto la stanza è scaduta lo scopre la connessione
  const risposta = await fetch(`api/rooms/${id}/ws`).catch(() => null);
  if (risposta?.status === 404 && state.roomId === id && schermataAttiva("view-join")) linkSbagliato();
}

function linkSbagliato() {
  cambiaStanza(null);
  history.replaceState({ schermata: "view-landing" }, "", location.pathname);
  showScreen("view-room", true);
  mostraStanzaAssente();
}
