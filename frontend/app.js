// CineQuorum — prototipo di design, stato interamente client-side (nessun backend collegato)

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
const GENRE_LABELS = { azione: "Azione", commedia: "Commedia", scifi: "Fantascienza", drammatico: "Drammatico", animazione: "Animazione" };
const PROVIDERS = ["Netflix", "Prime Video", "Disney+", "NOW"];
const MOODS = [
  { value: "leggero", label: "Leggero", genres: ["commedia", "animazione"] },
  { value: "intenso", label: "Intenso", genres: ["azione", "scifi"] },
  { value: "piangere", label: "Da piangere", genres: ["drammatico"] },
];

const state = {
  deck: MOVIES.map((m, i) => ({ ...m, id: i, status: "pending" })), // pending | passed | rented
  currentIndex: 0,
  matches: [],
  threshold: 3,
  people: 4,
  participantName: "Host",
  filters: { genres: [], providers: [], yearFrom: 1970, yearTo: 2025, mode: "maggioranza" },
  sessionId: null,
};

// ---------------------------------------------------------------
// Navigazione tra schermate
// ---------------------------------------------------------------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function showScreen(id) {
  $$(".screen").forEach((el) => el.classList.toggle("is-active", el.id === id));
  window.scrollTo({ top: 0 });
  if (id === "view-summary") renderSummary();
  if (id === "view-history") renderHistory();
}

$("#btn-open-room").addEventListener("click", () => showScreen("view-create"));
$("#btn-join-room").addEventListener("click", () => showScreen("view-join"));
$("#btn-back-landing").addEventListener("click", () => showScreen("view-landing"));
$("#btn-create-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-join-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-end-session").addEventListener("click", () => showScreen("view-summary"));
$("#btn-summary-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-open-history").addEventListener("click", () => showScreen("view-history"));
$("#btn-history-wordmark").addEventListener("click", () => showScreen("view-landing"));
$("#btn-history-back").addEventListener("click", () => showScreen("view-landing"));
$("#btn-summary-to-history").addEventListener("click", () => showScreen("view-history"));

// ---------------------------------------------------------------
// Join: chi arriva da un invito lascia solo il nome, nessun account
// ---------------------------------------------------------------

const joinNameInput = $("#join-name");
const joinSubmitBtn = $("#btn-join-submit");

joinNameInput.addEventListener("input", () => {
  joinSubmitBtn.disabled = joinNameInput.value.trim().length === 0;
});

$("#join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = joinNameInput.value.trim();
  if (!name) return;
  state.participantName = name;
  $("#stat-you").textContent = name;
  showScreen("view-room");
});

// ---------------------------------------------------------------
// Muro della landing: genera dorsi colorati come texture d'ambiente
// ---------------------------------------------------------------

function buildShelfWall() {
  const wall = $("#shelf-wall");
  const colors = ["var(--tag-azione)", "var(--tag-commedia)", "var(--tag-scifi)", "var(--tag-drammatico)", "var(--tag-animazione)"];
  const count = 60;
  for (let i = 0; i < count; i++) {
    const spine = document.createElement("div");
    spine.className = "spine";
    const h = 55 + Math.random() * 45;
    spine.style.height = h + "%";
    spine.style.background = colors[i % colors.length];
    spine.style.animationDelay = (i * 0.015) + "s";
    wall.appendChild(spine);
  }
}

// ---------------------------------------------------------------
// Creazione stanza: i filtri dell'host generano il mazzo
// ---------------------------------------------------------------

function buildChip(container, value, label, name, type = "checkbox") {
  const chipLabel = document.createElement("label");
  chipLabel.className = "chip";
  chipLabel.innerHTML = `<input type="${type}" name="${name}" value="${value}" /><span>${label}</span>`;
  container.appendChild(chipLabel);
}

let filterMode = "genre"; // "genre" | "mood" — quale fieldset guida la selezione dei generi

function getEffectiveGenres() {
  if (filterMode === "mood") {
    const picked = $('input[name="mood"]:checked');
    return picked ? MOODS.find((m) => m.value === picked.value).genres : [];
  }
  return $$('input[name="genre"]:checked').map((el) => el.value);
}

function filterCatalog(genres, yearFrom, yearTo) {
  const excluded = alreadyMatchedKeys();
  return MOVIES.filter((m) => (genres.length === 0 || genres.includes(m.tag)) && m.year >= yearFrom && m.year <= yearTo && !excluded.has(m.key));
}

function matchingCount() {
  const genres = getEffectiveGenres();
  const yearFrom = Number($("#year-from").value);
  const yearTo = Number($("#year-to").value);
  return filterCatalog(genres, yearFrom, yearTo).length;
}

function updateCreateRoomCount() {
  const count = matchingCount();
  const excludedCount = alreadyMatchedKeys().size;
  const note = $("#create-room-count");
  const submitBtn = $('#create-room-form button[type="submit"]');
  const excludedNote = excludedCount > 0 ? ` (${excludedCount} già vist${excludedCount === 1 ? "o" : "i"} insieme, esclus${excludedCount === 1 ? "o" : "i"})` : "";
  note.textContent = count === 0 ? "Nessun titolo corrisponde a questi filtri — allargate la ricerca." : `${count} titol${count === 1 ? "o" : "i"} sullo scaffale con questi filtri${excludedNote}.`;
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
  const fromSelect = $("#year-from");
  const toSelect = $("#year-to");
  years.forEach((y) => fromSelect.appendChild(new Option(y, y)));
  years.forEach((y) => toSelect.appendChild(new Option(y, y, false, y === 2025)));
  fromSelect.value = 1970;

  $("#create-room-form").addEventListener("input", updateCreateRoomCount);
  updateCreateRoomCount();

  $("#create-room-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (matchingCount() === 0) return;

    const genres = getEffectiveGenres();
    const providers = $$('input[name="provider"]:checked').map((el) => el.value);
    const yearFrom = Number(fromSelect.value);
    const yearTo = Number(toSelect.value);
    const mode = $('input[name="match-mode"]:checked').value;
    const moodPicked = filterMode === "mood" ? $('input[name="mood"]:checked')?.value ?? null : null;

    state.filters = { genres, providers, yearFrom, yearTo, mode, mood: moodPicked };
    state.threshold = mode === "unanimita" ? state.people : Math.ceil((state.people + 1) / 2);
    state.matches = [];
    state.sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    state.deck = filterCatalog(genres, yearFrom, yearTo).map((m, i) => ({ ...m, id: i, status: "pending" }));
    shuffleDeck();
    state.currentIndex = 0;

    state.participantName = "Host";
    $("#stat-you").textContent = state.participantName;
    $("#shelf-rail-count").textContent = `Scaffale · ${state.deck.length} titol${state.deck.length === 1 ? "o" : "i"}`;
    $("#stat-threshold").textContent = mode === "unanimita" ? `${state.threshold} sì (tutti)` : `${state.threshold} sì`;
    $("#stat-providers").textContent = providers.length === 0 ? "tutti" : providers.join(", ");

    updateStats();
    renderTapeList();
    renderStage();
    renderMatches();
    showScreen("view-room");
  });
}

// ---------------------------------------------------------------
// Stanza: scaffale laterale + custodia estratta
// ---------------------------------------------------------------

function renderTapeList() {
  const list = $("#tape-list");
  list.innerHTML = "";
  state.deck.forEach((movie) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "tape-spine";
    btn.style.setProperty("--spine-color", `var(--tag-${movie.tag})`);
    btn.dataset.id = movie.id;
    if (movie.id === state.deck[state.currentIndex]?.id) btn.classList.add("is-selected");
    if (movie.status !== "pending") btn.classList.add("is-gone");
    if (movie.status === "vetoed") btn.classList.add("is-vetoed");
    if (state.matches.some((m) => m.id === movie.id)) btn.classList.add("is-matched");
    const statusLabel = { pending: "disponibile", rented: "hai detto sì", passed: "hai detto no", vetoed: "vietato per stasera" }[movie.status];
    btn.setAttribute("aria-label", `${movie.title}, ${statusLabel}`);
    btn.innerHTML = `<span class="tape-title">${movie.status === "vetoed" ? "🚫 " : ""}${movie.title}</span>`;
    btn.addEventListener("click", () => selectMovie(movie.id));
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function selectMovie(id) {
  const idx = state.deck.findIndex((m) => m.id === id);
  if (idx === -1 || state.deck[idx].status !== "pending") return;
  state.currentIndex = idx;
  renderStage();
  renderTapeList();
}

function currentMovie() {
  return state.deck[state.currentIndex];
}

function nextPendingIndex(fromIndex) {
  for (let i = 0; i < state.deck.length; i++) {
    const idx = (fromIndex + i) % state.deck.length;
    if (state.deck[idx].status === "pending") return idx;
  }
  return -1;
}

function renderStage() {
  const stage = $("#counter-stage");
  const movie = currentMovie();

  if (!movie || movie.status !== "pending") {
    const idx = nextPendingIndex(0);
    if (idx === -1) {
      const hasMatches = state.matches.length > 0;
      stage.innerHTML = `
        <div class="stage-empty">
          <div class="stage-empty-icon">📼</div>
          <h3>Scaffale finito</h3>
          <p>Avete visto tutte le custodie disponibili stasera${hasMatches ? "." : ", e nessun match è scattato."}</p>
          <div class="stage-empty-actions">
            ${hasMatches ? `<button class="btn btn-primary" id="btn-view-summary">Vedi il riepilogo</button>` : ""}
            <button class="btn btn-ghost" id="btn-new-deck">Apri un nuovo mazzo</button>
          </div>
        </div>`;
      $("#btn-new-deck").addEventListener("click", openNewDeck);
      if (hasMatches) $("#btn-view-summary").addEventListener("click", () => showScreen("view-summary"));
      return;
    }
    state.currentIndex = idx;
  }

  const m = currentMovie();
  stage.innerHTML = `
    <div class="vhs-case" style="--case-color: var(--tag-${m.tag})">
      <div class="vhs-case-art">
        <span class="vhs-case-genre">${m.genre}</span>
        <h2 class="vhs-case-title">${m.title}</h2>
      </div>
      <div class="vhs-case-body">
        <div class="vhs-case-meta"><span>${m.year}</span><span>·</span><span>${m.runtime}</span></div>
        <p class="vhs-case-synopsis">${m.synopsis}</p>
      </div>
    </div>
    <div class="stage-actions">
      <button class="stage-btn stage-btn-pass" id="btn-pass">✕ Pass</button>
      <button class="stage-btn stage-btn-rent" id="btn-rent">▷ Noleggia</button>
    </div>
    <p class="stage-hint">i tuoi sì sono privati — si vede solo il match aggregato</p>
    <button class="stage-veto" id="btn-veto" title="Lo toglie dallo scaffale per tutti, per questa sessione">🚫 Vieta questo titolo per stasera</button>
  `;

  $("#btn-pass").addEventListener("click", () => decide("passed"));
  $("#btn-rent").addEventListener("click", () => decide("rented"));
  $("#btn-veto").addEventListener("click", vetoCurrent);
}

function decide(status) {
  const m = currentMovie();
  if (!m) return;
  m.status = status;

  if (status === "rented" && Math.random() < 0.5 && !state.matches.some((x) => x.id === m.id)) {
    registerMatch(m);
  }

  updateStats();
  renderTapeList();
  renderStage();
}

function vetoCurrent() {
  const m = currentMovie();
  if (!m) return;
  m.status = "vetoed";
  updateStats();
  renderTapeList();
  renderStage();
}

function registerMatch(movie) {
  movie.voteCount = state.threshold + Math.floor(Math.random() * (state.people - state.threshold + 1));
  state.matches.unshift(movie);
  renderMatches();
  saveHistorySession();
  celebrateMatch(movie);
}

function renderMatches() {
  const list = $("#match-list");
  if (state.matches.length === 0) {
    list.innerHTML = `<li class="match-empty">Ancora nessun match — continuate a swipare.</li>`;
    return;
  }
  list.innerHTML = state.matches
    .map((m) => `<li class="match-item"><span class="match-dot" aria-hidden="true"></span>${m.title}</li>`)
    .join("");
}

function updateStats() {
  const remaining = state.deck.filter((m) => m.status === "pending").length;
  $("#stat-remaining").textContent = remaining;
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
  // i match restano validi e i titoli vietati restano fuori — solo i "pass" tornano in gioco
  const matchedIds = new Set(state.matches.map((m) => m.id));
  const resettable = state.deck.filter((m) => !matchedIds.has(m.id) && m.status !== "vetoed");
  const toReset = resettable.length > 0 ? resettable : state.deck.filter((m) => m.status !== "vetoed");
  toReset.forEach((m) => (m.status = "pending"));

  shuffleDeck();
  state.currentIndex = 0;
  updateStats();
  renderTapeList();
  renderStage();
}

// ---------------------------------------------------------------
// Il momento del match: lampo "cambio canale", coriandoli a nastro,
// custodia ingrandita col timbro da noleggio.
// ---------------------------------------------------------------

const CONFETTI_COLORS = ["var(--tag-azione)", "var(--tag-commedia)", "var(--tag-scifi)", "var(--tag-drammatico)", "var(--tag-animazione)", "var(--gold-500)"];

function spawnConfetti() {
  const field = $("#confetti-field");
  field.innerHTML = "";
  const count = 46;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = Math.random() * 100 + "%";
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.animationDuration = 1.5 + Math.random() * 1 + "s";
    piece.style.animationDelay = Math.random() * 0.5 + "s";
    field.appendChild(piece);
  }
}

let celebrationLastFocused = null;

function celebrateMatch(movie) {
  const flash = $("#channel-flash");
  const overlay = $("#match-celebration");
  const art = $("#celebration-art");

  art.style.setProperty("--case-color", `var(--tag-${movie.tag})`);
  $("#celebration-genre").textContent = movie.genre;
  $("#celebration-title").textContent = movie.title;
  $("#celebration-copy").textContent = `${state.threshold} sì su ${state.people}: siete tutti d'accordo, stasera si guarda questo.`;

  flash.classList.remove("is-active");
  void flash.offsetWidth; // riavvia l'animazione anche su match consecutivi
  flash.classList.add("is-active");

  spawnConfetti();
  // se un match arriva mentre il dialog precedente è ancora aperto, non perdere
  // il riferimento al vero elemento di partenza sovrascrivendolo col bottone del dialog
  if (!overlay.classList.contains("is-visible")) {
    celebrationLastFocused = document.activeElement;
  }
  // il resto della pagina non deve restare raggiungibile da tastiera mentre il dialog è aperto
  $$(".screen").forEach((el) => (el.inert = true));
  overlay.classList.add("is-visible");
  overlay.setAttribute("aria-hidden", "false");
  $("#btn-celebration-continue").focus();
}

function closeCelebration() {
  const overlay = $("#match-celebration");
  if (!overlay.classList.contains("is-visible")) return;
  overlay.classList.remove("is-visible");
  overlay.setAttribute("aria-hidden", "true");
  $$(".screen").forEach((el) => (el.inert = false));
  if (celebrationLastFocused && document.contains(celebrationLastFocused)) {
    celebrationLastFocused.focus();
  }
  celebrationLastFocused = null;
}

$("#btn-celebration-continue").addEventListener("click", closeCelebration);
$("#match-celebration").addEventListener("click", (e) => {
  if (e.target.id === "match-celebration") closeCelebration();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeCelebration();
});

const inviteInput = $(".invite-box input");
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
  const genreCounts = {};
  allMatches.forEach((m) => {
    genreCounts[m.genre] = (genreCounts[m.genre] || 0) + 1;
  });
  const topGenre = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0];

  statsEl.innerHTML = `
    <div class="history-stat-card"><span class="value">${history.length}</span><span class="label">Serate registrate</span></div>
    <div class="history-stat-card"><span class="value">${allMatches.length}</span><span class="label">Film matchati in totale</span></div>
    <div class="history-stat-card"><span class="value">${topGenre ? topGenre[0] : "—"}</span><span class="label">Genere più matchato</span></div>
  `;

  if (history.length === 0) {
    listEl.innerHTML = `<li class="summary-empty"><p>Nessuna serata ancora registrata su questo browser — apri una stanza e trova un match per iniziare la cronologia.</p></li>`;
    return;
  }

  listEl.innerHTML = history
    .map((s) => {
      const date = new Date(s.date).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
      return `
        <li class="history-session">
          <p class="history-session-date">${date}</p>
          <p class="history-session-titles">${s.matches.map((m) => m.title).join(" · ")}</p>
        </li>`;
    })
    .join("");
}

// ---------------------------------------------------------------
// Riepilogo di fine sessione — i match ordinati per popolarità,
// col numero di sì reali un ordine che qui ha senso mostrare.
// ---------------------------------------------------------------

function renderSummary() {
  const list = $("#summary-list");

  if (state.matches.length === 0) {
    list.innerHTML = `
      <li class="summary-empty">
        <p>Nessun match ancora stasera.</p>
        <button class="btn btn-primary" id="btn-summary-back">Torna allo scaffale</button>
      </li>`;
    $("#btn-summary-back").addEventListener("click", () => showScreen("view-room"));
    return;
  }

  const ranked = [...state.matches].sort((a, b) => b.voteCount - a.voteCount);
  list.innerHTML = ranked
    .map(
      (m, i) => `
      <li class="summary-item" style="--case-color: var(--tag-${m.tag})">
        <span class="summary-rank">${String(i + 1).padStart(2, "0")}</span>
        <div class="summary-item-art"></div>
        <div class="summary-item-body">
          <span class="summary-item-genre">${m.genre}</span>
          <h3>${m.title}</h3>
          <span class="summary-item-votes">${m.voteCount}/${state.people} sì</span>
        </div>
        <span class="summary-item-link" title="Il link diretto allo streaming arriva con l'integrazione TMDB">Guarda ora — presto</span>
      </li>`
    )
    .join("");
}

$("#btn-back-to-room").addEventListener("click", () => showScreen("view-room"));

// ---------------------------------------------------------------
// Init
// ---------------------------------------------------------------

buildShelfWall();
initCreateRoomForm();
renderTapeList();
renderStage();
