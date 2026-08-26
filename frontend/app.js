// CineQuorum — prototipo di design, stato interamente client-side (nessun backend collegato)

const MOVIES = [
  { title: "Kill Bill Vol. 1", genre: "Azione", tag: "azione", year: 2003, runtime: "111 min",
    synopsis: "Un'assassina esce dal coma con un'unica idea in testa: la lista di chi l'ha tradita." },
  { title: "Il Grande Lebowski", genre: "Commedia", tag: "commedia", year: 1998, runtime: "117 min",
    synopsis: "Un tappeto rovinato trascina Drugo in un caso di rapimento che non voleva risolvere." },
  { title: "Alien", genre: "Fantascienza", tag: "scifi", year: 1979, runtime: "117 min",
    synopsis: "L'equipaggio della Nostromo risponde a un segnale che avrebbe fatto meglio a ignorare." },
  { title: "Whiplash", genre: "Drammatico", tag: "drammatico", year: 2014, runtime: "106 min",
    synopsis: "Un batterista e un insegnante spietato, in una stanza sola, fino a chi cede per primo." },
  { title: "Amélie", genre: "Commedia", tag: "commedia", year: 2001, runtime: "122 min",
    synopsis: "Una cameriera di Montmartre decide di sistemare la vita di chi le sta intorno, di nascosto." },
  { title: "Mad Max: Fury Road", genre: "Azione", tag: "azione", year: 2015, runtime: "120 min",
    synopsis: "Un inseguimento lungo un intero film, nel deserto, senza mai davvero rallentare." },
  { title: "Coco", genre: "Animazione", tag: "animazione", year: 2017, runtime: "105 min",
    synopsis: "Un ragazzino attraversa il regno dei morti per capire perché la sua famiglia odia la musica." },
  { title: "Parasite", genre: "Drammatico", tag: "drammatico", year: 2019, runtime: "132 min",
    synopsis: "Due famiglie, una casa sola, e un piano che funziona fin troppo bene." },
  { title: "Scott Pilgrim", genre: "Commedia", tag: "commedia", year: 2010, runtime: "112 min",
    synopsis: "Per uscire con lei deve battere i suoi sette ex. Livello dopo livello." },
  { title: "Arrival", genre: "Fantascienza", tag: "scifi", year: 2016, runtime: "116 min",
    synopsis: "Una linguista prova a parlare con chi è arrivato senza dire perché." },
];

const state = {
  deck: MOVIES.map((m, i) => ({ ...m, id: i, status: "pending" })), // pending | passed | rented
  currentIndex: 0,
  matches: [],
  threshold: 3,
  people: 4,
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
}

$("#btn-open-room").addEventListener("click", () => showScreen("view-room"));
$("#btn-join-room").addEventListener("click", () => showScreen("view-room"));
$("#btn-back-landing").addEventListener("click", () => showScreen("view-landing"));
$("#btn-end-session").addEventListener("click", () => showScreen("view-summary"));
$("#btn-summary-wordmark").addEventListener("click", () => showScreen("view-landing"));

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
    if (state.matches.some((m) => m.id === movie.id)) btn.classList.add("is-matched");
    btn.setAttribute("aria-label", `${movie.title}, ${movie.status === "pending" ? "disponibile" : movie.status === "rented" ? "hai detto sì" : "hai detto no"}`);
    btn.innerHTML = `<span class="tape-title">${movie.title}</span>`;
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
  `;

  $("#btn-pass").addEventListener("click", () => decide("passed"));
  $("#btn-rent").addEventListener("click", () => decide("rented"));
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

function registerMatch(movie) {
  movie.voteCount = state.threshold + Math.floor(Math.random() * (state.people - state.threshold + 1));
  state.matches.unshift(movie);
  renderMatches();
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
  const matchedIds = new Set(state.matches.map((m) => m.id));
  const resettable = state.deck.filter((m) => !matchedIds.has(m.id));
  const toReset = resettable.length > 0 ? resettable : state.deck;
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
renderTapeList();
renderStage();
