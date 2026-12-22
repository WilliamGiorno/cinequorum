// @ts-check
// CineQuorum — prototipo di design, stato interamente client-side (nessun backend collegato).
// Le animazioni usano GSAP (caricato da index.html). I voti degli altri sono simulati.

/** @typedef {import("../tipi/modello").FilmCatalogo} FilmCatalogo */
/** @typedef {import("../tipi/modello").FilmMazzo} FilmMazzo */
/** @typedef {import("../tipi/modello").FiltriStanza} FiltriStanza */
/** @typedef {import("../tipi/modello").Modo} Modo */
/** @typedef {import("../tipi/modello").StatoFilm} StatoFilm */

/** @type {FilmCatalogo[]} */
const MOVIES = [
  { key: "kill-bill-1", title: "Kill Bill Vol. 1", genre: "Azione", tag: "azione", year: 2003, runtime: "111 min",
    synopsis: "Un'assassina esce dal coma con un'unica idea in testa: la lista di chi l'ha tradita." },
  { key: "grande-lebowski", title: "Il Grande Lebowski", genre: "Commedia", tag: "commedia", year: 1998, runtime: "117 min",
    synopsis: "Un tappeto rovinato trascina Drugo in un caso di rapimento che non voleva risolvere." },
  { key: "alien", title: "Alien", genre: "Fantascienza", tag: "scifi", year: 1979, runtime: "117 min",
    synopsis: "L'equipaggio della Nostromo risponde a un segnale che avrebbe fatto meglio a ignorare." },
  { key: "whiplash", title: "Whiplash", genre: "Drammatico", tag: "drammatico", year: 2014, runtime: "106 min",
    synopsis: "Un batterista e un insegnante spietato, in una stanza sola, fino a chi cede per primo." },
  { key: "amelie", title: "Amélie", genre: "Commedia", tag: "commedia", year: 2001, runtime: "122 min",
    synopsis: "Una cameriera di Montmartre decide di sistemare la vita di chi le sta intorno, di nascosto." },
  { key: "mad-max-fury-road", title: "Mad Max: Fury Road", genre: "Azione", tag: "azione", year: 2015, runtime: "120 min",
    synopsis: "Un inseguimento lungo un intero film, nel deserto, senza mai davvero rallentare." },
  { key: "coco", title: "Coco", genre: "Animazione", tag: "animazione", year: 2017, runtime: "105 min",
    synopsis: "Un ragazzino attraversa il regno dei morti per capire perché la sua famiglia odia la musica." },
  { key: "parasite", title: "Parasite", genre: "Drammatico", tag: "drammatico", year: 2019, runtime: "132 min",
    synopsis: "Due famiglie, una casa sola, e un piano che funziona fin troppo bene." },
  { key: "scott-pilgrim", title: "Scott Pilgrim", genre: "Commedia", tag: "commedia", year: 2010, runtime: "112 min",
    synopsis: "Per uscire con lei deve battere i suoi sette ex. Livello dopo livello." },
  { key: "arrival", title: "Arrival", genre: "Fantascienza", tag: "scifi", year: 2016, runtime: "116 min",
    synopsis: "Una linguista prova a parlare con chi è arrivato senza dire perché." },
];

const GENRES = ["azione", "commedia", "scifi", "drammatico", "animazione"];
/** @type {Record<string, string>} */
const GENRE_LABELS = { azione: "Azione", commedia: "Commedia", scifi: "Fantascienza", drammatico: "Drammatico", animazione: "Animazione" };
const PROVIDERS = ["Netflix", "Prime Video", "Disney+", "NOW"];
const MOODS = [
  { value: "leggero", label: "Leggero", genres: ["commedia", "animazione"] },
  { value: "intenso", label: "Intenso", genres: ["azione", "scifi"] },
  { value: "piangere", label: "Da piangere", genres: ["drammatico"] },
];
const ALTRI_IN_SALA = ["Giulia", "Marco", "Sara"];

// ---------------------------------------------------------------
// L'aspetto di un film sullo schermo: due toni che sfumano nell'avorio
// e una forma astratta. Nessun poster vero finché non arriva TMDB;
// i titoli senza un aspetto proprio usano quello del genere.
// ---------------------------------------------------------------

/** @type {Record<string, [string, string]>} */
const FOTO = {
  "alien": ["#1F6F64", "#9AD1BF"], "grande-lebowski": ["#D9952B", "#F3D08A"], "whiplash": ["#C63B2E", "#F0A58E"],
  "amelie": ["#4E8E3A", "#CFE0A0"], "mad-max-fury-road": ["#D4631F", "#F5C07A"], "coco": ["#E2605F", "#F8C8A0"],
  "parasite": ["#3F6274", "#B5CBD3"], "scott-pilgrim": ["#D9486E", "#F5B8C4"], "arrival": ["#6F8088", "#CED6D6"],
  "kill-bill-1": ["#E5B81F", "#F6E08C"],
};
/** @type {Record<string, [string, string]>} */
const FOTO_GENERE = {
  azione: ["#D4631F", "#F5C07A"], commedia: ["#D9952B", "#F3D08A"], scifi: ["#1F6F64", "#9AD1BF"],
  drammatico: ["#3F6274", "#B5CBD3"], animazione: ["#E2605F", "#F8C8A0"],
};
/** @type {Record<string, string>} */
const FORME = {
  "alien": `<circle cx="196" cy="132" r="92"/><rect x="40" y="250" width="220" height="6"/>`,
  "grande-lebowski": `<rect x="0" y="70" width="300" height="34"/><rect x="0" y="124" width="210" height="34"/><rect x="0" y="178" width="120" height="34"/>`,
  "whiplash": `<polygon points="300,20 300,300 40,300"/>`,
  "amelie": `<circle cx="96" cy="128" r="58"/><circle cx="206" cy="184" r="30" fill="none" stroke="currentColor" stroke-width="10"/>`,
  "mad-max-fury-road": `<path d="M60 220 A90 90 0 0 1 240 220 Z"/><rect x="0" y="232" width="300" height="10"/>`,
  "coco": `<g fill="none" stroke="currentColor" stroke-width="16"><path d="M40 260 A110 110 0 0 1 260 260"/><path d="M80 260 A70 70 0 0 1 220 260"/><path d="M120 260 A30 30 0 0 1 180 260"/></g>`,
  "parasite": `<polygon points="0,280 0,230 70,230 70,180 140,180 140,130 210,130 210,80 300,80 300,280"/>`,
  "scott-pilgrim": `<rect x="40" y="60" width="60" height="60"/><rect x="120" y="140" width="60" height="60"/><rect x="200" y="220" width="60" height="60"/>`,
  "arrival": `<circle cx="150" cy="160" r="96" fill="none" stroke="currentColor" stroke-width="22" stroke-dasharray="470 133" transform="rotate(-70 150 160)"/>`,
  "kill-bill-1": `<polygon points="0,250 300,90 300,140 0,300"/>`,
};
/** @type {Record<string, string>} */
const FORME_GENERE = { azione: "kill-bill-1", commedia: "grande-lebowski", scifi: "alien", drammatico: "whiplash", animazione: "coco" };

/** @param {FilmCatalogo} m */
function fotoDi(m) { return FOTO[m.key] || FOTO_GENERE[m.tag] || FOTO_GENERE.drammatico; }
/** @param {FilmCatalogo} m */
function formaDi(m) {
  const disegno = FORME[m.key] || FORME[FORME_GENERE[m.tag]] || FORME.alien;
  return `<svg class="forma" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" fill="currentColor" color="#F3EEE4" aria-hidden="true">${disegno}</svg>`;
}
/** @param {FilmCatalogo} m */
function stileFoto(m) { const [a, b] = fotoDi(m); return `--a:${a};--b:${b}`; }

// ---------------------------------------------------------------
// Stato
// ---------------------------------------------------------------

// Quanti degli altri in sala dicono sì a un titolo: finto, finché non c'è il backend.
function simulaAltriSi() {
  const r = Math.random();
  return r < 0.3 ? 0 : r < 0.6 ? 1 : r < 0.9 ? 2 : 3;
}
/**
 * @param {FilmCatalogo[]} film
 * @returns {FilmMazzo[]}
 */
function creaMazzo(film) {
  return film.map((m, i) => ({ ...m, id: i, status: /** @type {StatoFilm} */ ("pending"), othersYes: simulaAltriSi() }));
}

/** @type {{ deck: FilmMazzo[], matches: FilmMazzo[], threshold: number, people: number, participantName: string, filters: FiltriStanza, sessionId: string | null }} */
const state = {
  deck: creaMazzo(MOVIES),
  matches: [],
  threshold: CQMatch.sogliaSi("maggioranza", 4),
  people: 4,
  participantName: "Host",
  filters: { genres: [], providers: [], yearFrom: 1970, yearTo: 2025, mode: "maggioranza" },
  sessionId: null,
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

/** @param {string} id */
function showScreen(id) {
  const eraInSala = $("#view-room").classList.contains("is-active");
  if (eraInSala && id !== "view-room") lasciaSala();
  $$(".screen").forEach((el) => el.classList.toggle("is-active", el.id === id));
  document.body.classList.toggle("in-sala", id === "view-room");
  window.scrollTo({ top: 0 });
  if (id === "view-room") entraInSala();
  if (id === "view-summary") renderSummary();
  if (id === "view-history") renderHistory();
}

$("#btn-open-room").addEventListener("click", () => showScreen("view-create"));
$("#btn-join-room").addEventListener("click", () => showScreen("view-join"));
$("#btn-back-landing").addEventListener("click", () => showScreen("view-landing"));
$("#btn-create-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-join-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-end-session").addEventListener("click", () => { chiudiProgramma(); showScreen("view-summary"); });
$("#btn-summary-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-open-history").addEventListener("click", () => showScreen("view-history"));
$("#btn-history-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-history-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-summary-to-history").addEventListener("click", () => showScreen("view-history"));
$("#btn-back-to-room").addEventListener("click", () => showScreen("view-room"));

// ---------------------------------------------------------------
// Home: lo schermo in piccolo mostra un match di esempio
// ---------------------------------------------------------------

function buildHomeScreen() {
  const esempio = MOVIES.find((m) => m.key === "grande-lebowski");
  if (!esempio) return;
  const el = $("#home-schermo");
  el.setAttribute("style", stileFoto(esempio));
  el.innerHTML = `${formaDi(esempio)}<p>Stasera si guarda</p><strong>${esempio.title}</strong>`;
}

// ---------------------------------------------------------------
// Join: chi arriva da un invito lascia solo il nome, nessun account
// ---------------------------------------------------------------

const joinNameInput = $campo("#join-name");
const joinSubmitBtn = $pulsante("#btn-join-submit");

joinNameInput.addEventListener("input", () => {
  const name = joinNameInput.value.trim();
  joinSubmitBtn.disabled = name.length === 0;
  $("#join-seat-name").textContent = name || "Tu"; // la tua poltrona prende il nome mentre lo scrivi
});

$("#join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = joinNameInput.value.trim();
  if (!name) return;
  state.participantName = name;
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

/**
 * @param {string[]} genres
 * @param {number} yearFrom
 * @param {number} yearTo
 */
function filterCatalog(genres, yearFrom, yearTo) {
  const excluded = alreadyMatchedKeys();
  return MOVIES.filter((m) => (genres.length === 0 || genres.includes(m.tag)) && m.year >= yearFrom && m.year <= yearTo && !excluded.has(m.key));
}

function matchingCount() {
  const genres = getEffectiveGenres();
  const yearFrom = Number($campo("#year-from").value);
  const yearTo = Number($campo("#year-to").value);
  return filterCatalog(genres, yearFrom, yearTo).length;
}

function updateCreateRoomCount() {
  const count = matchingCount();
  const excludedCount = alreadyMatchedKeys().size;
  const note = $("#create-room-count");
  const submitBtn = $pulsante('#create-room-form button[type="submit"]');
  const excludedNote = excludedCount > 0 ? ` (${excludedCount} già vist${excludedCount === 1 ? "o" : "i"} insieme, esclus${excludedCount === 1 ? "o" : "i"})` : "";
  note.textContent = count === 0 ? "Nessun titolo corrisponde a questi filtri: allargate la ricerca." : `${count} titol${count === 1 ? "o" : "i"} nel mazzo con questi filtri${excludedNote}.`;
  note.classList.toggle("is-warning", count === 0);
  submitBtn.disabled = count === 0;
}

function initCreateRoomForm() {
  const genreChips = $("#genre-chips");
  const moodChips = $("#mood-chips");
  const providerChips = $("#provider-chips");
  GENRES.forEach((g) => buildChip(genreChips, g, GENRE_LABELS[g], "genre"));
  MOODS.forEach((m) => buildChip(moodChips, m.value, m.label, "mood", "radio"));
  PROVIDERS.forEach((p) => buildChip(providerChips, p, p, "provider"));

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
    updateCreateRoomCount();
  }

  const years = [];
  for (let y = 1970; y <= 2025; y += 5) years.push(y);
  const fromSelect = $campo("#year-from");
  const toSelect = $campo("#year-to");
  years.forEach((y) => fromSelect.appendChild(new Option(String(y), String(y))));
  years.forEach((y) => toSelect.appendChild(new Option(String(y), String(y), false, y === 2025)));
  fromSelect.value = "1970";

  $("#create-room-form").addEventListener("input", updateCreateRoomCount);
  updateCreateRoomCount();

  $("#create-room-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (matchingCount() === 0) return;

    const genres = getEffectiveGenres();
    const providers = $$('input[name="provider"]:checked').map((el) => /** @type {HTMLInputElement} */ (el).value);
    const yearFrom = Number(fromSelect.value);
    const yearTo = Number(toSelect.value);
    const mode = /** @type {Modo} */ ($campo('input[name="match-mode"]:checked').value);
    const moodPicked = filterMode === "mood" ? $spuntato('input[name="mood"]:checked')?.value ?? null : null;

    state.filters = { genres, providers, yearFrom, yearTo, mode, mood: moodPicked };
    state.threshold = CQMatch.sogliaSi(mode, state.people);
    state.matches = [];
    state.sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    state.deck = creaMazzo(filterCatalog(genres, yearFrom, yearTo));
    shuffleDeck();
    state.participantName = "Host";
    sala.ultimo = null;

    showScreen("view-room");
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
    if (!attivo || (e.pointerType === "mouse" && e.button !== 0)) return;
    premuto = true;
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
    if (!premuto) return;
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
    if (!premuto) return;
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
/** @type {{ swipe: ReturnType<typeof creaSwipe> | null, corrente: FilmMazzo | null, ultimo: { film: FilmMazzo, match: boolean, dir: number } | null, matchAperto: boolean, fineInSospeso: boolean, sequenza: gsap.core.Timeline | null, timerVoti: number[], timerFine: number | undefined, timerMatch: number | undefined }} */
const sala = {
  swipe: null,
  corrente: null,        // il film sullo schermo
  ultimo: null,          // l'ultimo voto, per poterlo riavvolgere
  matchAperto: false,
  fineInSospeso: false,  // il mazzo è finito proprio su un match: la fine aspetta che riaccendi le luci
  sequenza: null,        // la sequenza luci in corso (spegnimento o riaccensione)
  timerVoti: [],
  timerFine: undefined,
  timerMatch: undefined,
};

const pendenti = () => state.deck.filter((m) => m.status === "pending");
const cardSotto = () => /** @type {HTMLElement | null} */ (schermo.querySelector('.card[data-pos="sotto"]'));
const cardSopra = () => /** @type {HTMLElement | null} */ (schermo.querySelector('.card[data-pos="sopra"]'));

/**
 * @param {FilmMazzo} film
 * @param {"sopra" | "sotto"} pos
 */
function creaCard(film, pos) {
  const el = document.createElement("article");
  el.className = "card riquadro";
  el.dataset.pos = pos;
  el.dataset.id = String(film.id);
  el.setAttribute("style", stileFoto(film));
  el.setAttribute("aria-label", `${film.title}, ${film.year}`);
  el.innerHTML = `
    ${formaDi(film)}
    <span class="etichetta etichetta-si" aria-hidden="true">Sì, lo guarderei</span>
    <span class="etichetta etichetta-no" aria-hidden="true">No, passo</span>
    <div class="card-testo">
      <p class="card-meta">${film.genre} · ${film.year} · ${film.runtime}</p>
      <h2 class="titolo">${film.title}</h2>
      <p class="sinossi">${film.synopsis}</p>
    </div>
    <div class="velo" aria-hidden="true"></div>`;
  return el;
}

/** @param {HTMLElement} card */
function attiva(card) {
  card.dataset.pos = "sopra";
  card.removeAttribute("aria-hidden");
  card.inert = false;
  sala.corrente = state.deck.find((m) => m.id === Number(card.dataset.id)) ?? null;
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
  sala.swipe = null;
  sala.corrente = null;
  $("#fine").hidden = true;
  const film = pendenti()[0];
  if (!film) { mostraFine(); return null; }
  const el = creaCard(film, "sopra");
  schermo.append(el);
  aggiungiSotto();
  attiva(el);
  updateStats();
  simulaVoti();
  return el;
}

// Un'entrata sola: la card sale al suo posto. Niente opacità da zero, il contenuto c'è subito.
/** @param {HTMLElement | null} el */
function entra(el) {
  if (el && !ridotto()) gsap.from(el, { y: 18, scale: 0.96, duration: 0.8, ease: "expo.out" });
}

function entraInSala() {
  renderFila();
  renderMatches();
  $("#stat-you").textContent = state.participantName === "Host" ? "Host" : state.participantName;
  $("#stat-people").textContent = `${state.people} persone`;
  $("#stat-threshold").textContent = `${state.threshold} sì su ${state.people}`;
  $("#stat-providers").textContent = state.filters.providers.length === 0 ? "tutti" : state.filters.providers.join(", ");
  $("#cortesia").innerHTML = state.deck.length <= 12 ? "<i></i>".repeat(state.deck.length) : "";
  entra(monta());
}

function lasciaSala() {
  chiudiMatch(true);
  chiudiProgramma();
  [...sala.timerVoti, sala.timerFine, sala.timerMatch].forEach(clearTimeout);
  sala.timerVoti = [];
  sala.fineInSospeso = false;
}

// Un voto (sì, no) o un veto sul film che è sullo schermo.
/** @param {StatoFilm} status */
function registra(status) {
  const film = sala.corrente;
  if (!film) return;
  const via = cardSopra();
  if (via) { via.dataset.pos = "via"; via.style.pointerEvents = "none"; }
  film.status = status;

  const totale = film.othersYes + (status === "rented" ? 1 : 0);
  const basta = CQMatch.isMatch({ modo: state.filters.mode, si: totale, votanti: state.people });
  const scatta = status !== "vetoed" && basta && !state.matches.some((x) => x.id === film.id);
  sala.ultimo = { film, match: scatta, dir: status === "rented" ? 1 : status === "passed" ? -1 : 0 };
  if (scatta) registerMatch(film, totale);
  if (status !== "vetoed") $(".poltrona.tu", $("#fila"))?.classList.add("votato");

  const r = ridotto();
  const prossima = cardSotto();
  if (prossima) {
    gsap.to(prossima, { scale: 1, duration: r ? 0 : 0.5, ease: "expo.out" });
    gsap.to(prossima.querySelector(".velo"), { opacity: 0, duration: r ? 0.15 : 0.45, ease: "power2.out" });
    attiva(prossima);
    aggiungiSotto();
    sala.timerVoti.push(setTimeout(simulaVoti, 450));
  } else {
    sala.swipe = null;
    sala.corrente = null;
    if (scatta) sala.fineInSospeso = true;
    else sala.timerFine = setTimeout(mostraFine, r ? 0 : 450);
  }
  updateStats();
  if (scatta) sala.timerMatch = setTimeout(() => apriMatch(film, totale, status !== "rented"), r ? 0 : 220);
}

const occupato = () => sala.matchAperto || document.body.classList.contains("programma-aperto");

/** @param {boolean} si */
function vota(si) {
  if (!occupato() && sala.swipe && sala.swipe.attivo) sala.swipe.decidi(si);
}

// Il veto toglie il film dal mazzo per tutti, per questa serata: la card scende ed esce.
function vetoCurrent() {
  const card = cardSopra();
  const film = sala.corrente;
  if (occupato() || !sala.swipe || !sala.swipe.attivo || !card || !film) return;
  sala.swipe.disattiva();
  gsap.killTweensOf(card);
  gsap.to(card, { y: 40, scale: 0.92, opacity: 0, duration: ridotto() ? 0.15 : 0.3, ease: "power2.out", onComplete: () => card.remove() });
  $("#annuncio").textContent = `${film.title} è vietato per stasera.`;
  registra("vetoed");
}

// Riavvolgi: annulla l'ultimo voto (o veto). Un match già scattato resta valido.
function riavvolgi() {
  if (occupato() || !sala.ultimo || sala.ultimo.match) return;
  const { film, dir } = sala.ultimo;
  sala.ultimo = null;
  clearTimeout(sala.timerFine);
  film.status = "pending";
  const el = monta();
  if (el && !ridotto()) {
    // la card torna da dove era uscita
    if (dir) gsap.from(el, { x: dir * (window.innerWidth * 0.6 + el.offsetWidth), rotation: dir * 14, duration: 0.55, ease: "expo.out" });
    else gsap.from(el, { y: 40, scale: 0.92, duration: 0.45, ease: "expo.out" });
  }
  $("#annuncio").textContent = `Voto annullato: ${film.title} torna sullo schermo.`;
}

/**
 * @param {FilmMazzo} movie
 * @param {number} totale
 */
function registerMatch(movie, totale) {
  movie.voteCount = totale;
  state.matches.unshift(movie);
  renderMatches();
  saveHistorySession();
}

// La fila: una poltrona a testa. La spia dice chi ha già votato il film sullo schermo, non cosa ha votato.
function renderFila() {
  const tu = state.participantName === "Host" ? "Tu" : state.participantName;
  $("#fila").innerHTML = [tu, ...ALTRI_IN_SALA]
    .map((nome, i) => `<li class="poltrona${i === 0 ? " tu" : ""}"><i class="spia"></i><span class="schienale"></span><span class="nome">${nome}</span></li>`)
    .join("");
}

function simulaVoti() {
  sala.timerVoti.forEach(clearTimeout);
  sala.timerVoti = [];
  const sedie = $$(".poltrona", $("#fila"));
  sedie.forEach((s) => s.classList.remove("votato"));
  sedie.slice(1).forEach((s) => {
    if (Math.random() < 0.35) s.classList.add("votato");
    else sala.timerVoti.push(setTimeout(() => { s.classList.add("votato"); descriviFila(); }, 1200 + Math.random() * 6000));
  });
  descriviFila();
}

function descriviFila() {
  const n = $$(".poltrona.votato", $("#fila")).length;
  $("#fila").setAttribute("aria-label", `In sala: ${state.people} persone. Hanno già votato questo film: ${n}.`);
}

function renderMatches() {
  const list = $("#match-list");
  $("#n-match").textContent = String(state.matches.length);
  if (state.matches.length === 0) {
    list.innerHTML = `<li class="elenco-vuoto">Ancora niente. Quando un film raggiunge la soglia, lo trovi&nbsp;qui.</li>`;
    return;
  }
  list.innerHTML = state.matches
    .map((m) => `<li style="${stileFoto(m)}"><i></i><span><b>${m.title}</b><small>${m.voteCount} sì su ${state.people} · ${m.genre} · ${m.runtime}</small></span></li>`)
    .join("");
}

function updateStats() {
  $("#stat-remaining").textContent = String(pendenti().length);
  $$("#cortesia i").forEach((d, i) => d.classList.toggle("spenta", state.deck[i].status !== "pending"));
  $pulsante("#btn-rewind").disabled = !sala.ultimo || sala.ultimo.match;
  const finito = pendenti().length === 0;
  $pulsante("#btn-rent").disabled = $pulsante("#btn-pass").disabled = $pulsante("#btn-veto").disabled = finito;
}

function mostraFine() {
  togliCard();
  sala.timerVoti.forEach(clearTimeout);
  $$(".poltrona", $("#fila")).forEach((s) => s.classList.remove("votato"));
  updateStats();
  const hasMatches = state.matches.length > 0;
  const fine = $("#fine");
  fine.innerHTML = `
    <h2>Fine del mazzo</h2>
    <p>Avete visto tutti i film disponibili stasera${hasMatches ? "." : ", e nessun match è scattato."}</p>
    <div class="fine-azioni">
      ${hasMatches ? `<button class="btn btn-primario" id="btn-view-summary">Vedi il riepilogo</button>` : ""}
      <button class="btn btn-secondario" id="btn-new-deck">Rimescola il mazzo</button>
    </div>`;
  $("#btn-new-deck").addEventListener("click", openNewDeck);
  if (hasMatches) $("#btn-view-summary").addEventListener("click", () => showScreen("view-summary"));
  fine.hidden = false;
  if (!ridotto()) gsap.fromTo(fine, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.45, ease: "expo.out" });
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
  // i match restano validi e i titoli vietati restano fuori — solo i "no" tornano in gioco
  const matchedIds = new Set(state.matches.map((m) => m.id));
  const resettable = state.deck.filter((m) => !matchedIds.has(m.id) && m.status !== "vetoed");
  const toReset = resettable.length > 0 ? resettable : state.deck.filter((m) => m.status !== "vetoed");
  toReset.forEach((m) => { m.status = "pending"; m.othersYes = simulaAltriSi(); });

  shuffleDeck();
  sala.ultimo = null;
  entra(monta());
}

// ---------------------------------------------------------------
// Il momento del match: le luci di sala si spengono piano, come
// quando parte il film. Resta acceso solo lo schermo, con il titolo
// scelto. "Riaccendi le luci" riporta al mazzo.
// ---------------------------------------------------------------

/**
 * @param {FilmMazzo} film
 * @param {number} totale
 * @param {boolean} senzaDiTe
 */
function apriMatch(film, totale, senzaDiTe) {
  if (!$("#view-room").classList.contains("is-active")) return;
  sala.matchAperto = true;
  chiudiProgramma();
  const pro = $("#proiezione");
  pro.setAttribute("style", stileFoto(film));
  pro.querySelector(".forma")?.remove();
  pro.insertAdjacentHTML("afterbegin", formaDi(film));
  $("#p-titolo").textContent = film.title;
  $("#p-voti").textContent = `${totale} sì su ${state.people}. ${state.filters.mode === "unanimita" ? "Tutti d'accordo." : "Maggioranza raggiunta."}`;
  $("#m-nota").textContent = senzaDiTe
    ? "Tu avevi detto no, ma la sala ha deciso così. Lo trovi in programma."
    : "È in programma. Il resto del mazzo vi aspetta.";
  $("#annuncio").textContent = `Match: ${film.title}, ${totale} sì su ${state.people}.`;

  const zonaVoto = $("#zona-voto");
  const zonaMatch = $("#zona-match");
  const pulsante = $("#btn-celebration-continue");
  const card = $$(".card", schermo);
  const righe = [$("#p-occhiello"), $("#p-titolo"), $("#p-voti")];
  zonaVoto.inert = true;
  pro.hidden = false;
  zonaMatch.hidden = false;
  if (sala.sequenza) sala.sequenza.kill();

  if (ridotto()) {
    gsap.set(card, { opacity: 0 });
    gsap.set(zonaVoto, { opacity: 0 });
    gsap.set("#fila", { filter: "brightness(0.36)" });
    gsap.set(righe, { opacity: 1, y: 0 });
    gsap.set(pro, { scale: 1 });
    gsap.fromTo(["#luci", pro, zonaMatch], { opacity: 0 }, { opacity: (i) => (i === 0 ? 0.9 : 1), duration: 0.2, onComplete: () => pulsante.focus({ preventScroll: true }) });
    return;
  }

  const LENTO = 2.2; // il tempo di un dimmer di sala
  sala.sequenza = gsap.timeline({ onComplete: () => pulsante.focus({ preventScroll: true }) })
    // la sala: pareti, poltrone e comandi scendono insieme, piano
    .to("#luci", { opacity: 0.9, duration: LENTO, ease: "sine.inOut" }, 0)
    .to("#fila", { filter: "brightness(0.36)", duration: LENTO, ease: "sine.inOut" }, 0)
    .to(zonaVoto, { opacity: 0, duration: 0.7, ease: "power1.out" }, 0)
    // lo schermo: il mazzo lascia il posto al film scelto, che resta acceso
    .to(card, { opacity: 0, duration: 0.4, ease: "power1.out" }, 0)
    .fromTo(pro, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.9, ease: "power2.out" }, 0.1)
    // i titoli: il titolo guida, le altre due righe lo seguono da vicino
    .fromTo(righe[1], { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out" }, 0.55)
    .fromTo(righe[0], { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.75)
    .fromTo(righe[2], { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.95)
    // mentre il buio si completa lo schermo si avvicina appena
    .to(pro, { scale: 1.035, duration: LENTO - 0.9, ease: "sine.inOut" }, 1.0)
    // a luci quasi spente arriva il comando per tornare a votare
    .fromTo(zonaMatch, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" }, 1.5);
}

function chiudiMatch(subito = false) {
  if (!sala.matchAperto) return;
  const pro = $("#proiezione");
  const zonaVoto = $("#zona-voto");
  const zonaMatch = $("#zona-match");
  const card = $$(".card", schermo);
  if (sala.sequenza) sala.sequenza.kill();
  const fatto = () => {
    pro.hidden = true;
    zonaMatch.hidden = true;
    zonaVoto.inert = false;
    gsap.set(["#luci", "#fila", pro, zonaVoto, zonaMatch, ...card], { clearProps: "opacity,filter,transform" });
    const s = cardSotto();
    if (s) gsap.set(s, { scale: 0.94 }); // la card sotto tiene la sua scala ridotta
    sala.matchAperto = false;
    if (subito) return;
    if (sala.fineInSospeso) { sala.fineInSospeso = false; mostraFine(); }
    // il numero in alto fa un piccolo scatto: il film è arrivato in programma
    if (!ridotto()) gsap.fromTo("#n-match", { scale: 1.35 }, { scale: 1, duration: 0.45, ease: "back.out(2.5)" });
    const dopo = pendenti().length ? $("#btn-rent") : $("#fine button");
    dopo?.focus({ preventScroll: true });
  };
  if (subito || ridotto()) return fatto();
  // le luci tornano su più in fretta di come sono scese
  sala.sequenza = gsap.timeline({ onComplete: fatto })
    .to("#luci", { opacity: 0, duration: 0.8, ease: "power2.out" }, 0)
    .to("#fila", { filter: "brightness(1)", duration: 0.8, ease: "power2.out" }, 0)
    .to([pro, zonaMatch], { opacity: 0, duration: 0.3, ease: "power1.out" }, 0)
    .to(card, { opacity: 1, duration: 0.45, ease: "power1.out" }, 0.2)
    .to(zonaVoto, { opacity: 1, duration: 0.45, ease: "power1.out" }, 0.25);
}

// ---------------------------------------------------------------
// Il pannello "In programma" (su telefono sale dal basso)
// ---------------------------------------------------------------

function apriProgramma() {
  if (sala.matchAperto) return;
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

document.addEventListener("keydown", (e) => {
  if (!$("#view-room").classList.contains("is-active")) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const bersaglio = /** @type {HTMLElement | null} */ (e.target);
  if (bersaglio && /^(INPUT|TEXTAREA|SELECT)$/.test(bersaglio.tagName)) return;
  if (e.key === "Escape") { chiudiMatch(); chiudiProgramma(); }
  if (e.key === "ArrowRight") { e.preventDefault(); vota(true); }
  if (e.key === "ArrowLeft") { e.preventDefault(); vota(false); }
  if (e.key === "z" || e.key === "Z" || e.key === "Backspace") riavvolgi();
});

const inviteInput = /** @type {HTMLInputElement} */ ($(".invito input"));
inviteInput.title = inviteInput.value;

$("#btn-copy-invite").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(inviteInput.value);
    const btn = $("#btn-copy-invite");
    const original = btn.textContent;
    btn.textContent = "Copiato";
    setTimeout(() => (btn.textContent = original), 1600);
  } catch {
    inviteInput.select();
  }
});

// ---------------------------------------------------------------
// Cronologia del gruppo — persistita in localStorage, per questo
// browser. In assenza di un backend è lo stand-in più onesto per
// "storico del gruppo ricorrente" (README §3/§4): niente account,
// quindi niente identità di gruppo reale da collegare finché non
// arriva Firestore (vedi #1/#12 su GitHub).
// ---------------------------------------------------------------

const HISTORY_KEY = "cinequorum_history_v1";

/** @typedef {{ id: string, date: string, matches: { key: string, title: string, genre: string, tag: string, voteCount?: number }[] }} SerataSalvata */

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
  if (state.matches.length === 0 || !state.sessionId) return;
  try {
    const history = loadHistory();
    const existing = history.find((s) => s.id === state.sessionId);
    const record = {
      id: state.sessionId,
      date: existing?.date ?? new Date().toISOString(),
      matches: state.matches.map((m) => ({ key: m.key, title: m.title, genre: m.genre, tag: m.tag, voteCount: m.voteCount })),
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
  /** @type {Record<string, number>} */
  const genreCounts = {};
  allMatches.forEach((m) => {
    genreCounts[m.genre] = (genreCounts[m.genre] || 0) + 1;
  });
  const topGenre = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0];

  statsEl.innerHTML = `
    <div class="numero"><span class="value">${history.length}</span><span class="label">Serate registrate</span></div>
    <div class="numero"><span class="value">${allMatches.length}</span><span class="label">Film scelti in totale</span></div>
    <div class="numero"><span class="value">${topGenre ? topGenre[0] : "Nessuno"}</span><span class="label">Genere più scelto</span></div>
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
          <p class="serata-titoli">${s.matches.map((m) => m.title).join(" · ")}</p>
        </li>`;
    })
    .join("");
}

// ---------------------------------------------------------------
// Riepilogo di fine serata — i match ordinati per popolarità,
// col numero di sì: un ordine che qui ha senso mostrare.
// ---------------------------------------------------------------

function renderSummary() {
  const list = $("#summary-list");

  if (state.matches.length === 0) {
    list.innerHTML = `
      <li class="vuoto">
        <p>Nessun match ancora stasera.</p>
        <button class="btn btn-primario" id="btn-summary-back">Torna in sala</button>
      </li>`;
    $("#btn-summary-back").addEventListener("click", () => showScreen("view-room"));
    return;
  }

  const ranked = [...state.matches].sort((a, b) => (b.voteCount ?? 0) - (a.voteCount ?? 0));
  list.innerHTML = ranked
    .map(
      (m, i) => `
      <li class="riepilogo-voce" style="${stileFoto(m)}">
        <span class="riepilogo-posto">${i + 1}</span>
        <i></i>
        <div>
          <h3>${m.title}</h3>
          <small>${m.genre} · ${m.voteCount} sì su ${state.people}</small>
        </div>
      </li>`
    )
    .join("");
}

// ---------------------------------------------------------------
// Init
// ---------------------------------------------------------------

buildHomeScreen();
initCreateRoomForm();
