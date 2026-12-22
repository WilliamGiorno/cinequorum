/* CineQuorum, direzioni visive: dati di prova, stanza simulata e motore dello swipe.
   Script classico (niente moduli) così ogni variante si apre anche con doppio clic.
   Richiede GSAP caricato prima. */
(function () {
  "use strict";

  // altriSi: quanti degli altri 3 in sala hanno già detto sì. La soglia è 3 su 4.
  const FILM = [
    { id: "alien", titolo: "Alien", anno: 1979, durata: "117 min", genere: "Fantascienza", altriSi: 1,
      sinossi: "L'equipaggio della Nostromo risponde a un segnale che avrebbe fatto meglio a ignorare." },
    { id: "lebowski", titolo: "Il Grande Lebowski", anno: 1998, durata: "117 min", genere: "Commedia", altriSi: 2,
      sinossi: "Un tappeto rovinato trascina Drugo in un caso di rapimento che non voleva risolvere." },
    { id: "whiplash", titolo: "Whiplash", anno: 2014, durata: "106 min", genere: "Drammatico", altriSi: 0,
      sinossi: "Un batterista e un insegnante spietato, in una stanza sola, fino a chi cede per primo." },
    { id: "amelie", titolo: "Amélie", anno: 2001, durata: "122 min", genere: "Commedia", altriSi: 3,
      sinossi: "Una cameriera di Montmartre decide di sistemare la vita di chi le sta intorno, di nascosto." },
    { id: "madmax", titolo: "Mad Max: Fury Road", anno: 2015, durata: "120 min", genere: "Azione", altriSi: 1,
      sinossi: "Un inseguimento lungo un intero film, nel deserto, senza mai davvero rallentare." },
    { id: "coco", titolo: "Coco", anno: 2017, durata: "105 min", genere: "Animazione", altriSi: 2,
      sinossi: "Un ragazzino attraversa il regno dei morti per capire perché la sua famiglia odia la musica." },
    { id: "parasite", titolo: "Parasite", anno: 2019, durata: "132 min", genere: "Drammatico", altriSi: 1,
      sinossi: "Due famiglie, una casa sola, e un piano che funziona fin troppo bene." },
    { id: "scott", titolo: "Scott Pilgrim", anno: 2010, durata: "112 min", genere: "Commedia", altriSi: 0,
      sinossi: "Per uscire con lei deve battere i suoi sette ex. Livello dopo livello." },
    { id: "arrival", titolo: "Arrival", anno: 2016, durata: "116 min", genere: "Fantascienza", altriSi: 2,
      sinossi: "Una linguista prova a parlare con chi è arrivato senza dire perché." },
    { id: "killbill", titolo: "Kill Bill Vol. 1", anno: 2003, durata: "111 min", genere: "Azione", altriSi: 1,
      sinossi: "Un'assassina esce dal coma con un'unica idea in testa: la lista di chi l'ha tradita." },
  ];

  const PERSONE = ["Tu", "Giulia", "Marco", "Sara"];

  function creaStanza() {
    const soglia = Math.floor(PERSONE.length / 2) + 1; // maggioranza assoluta: 3 su 4
    let indice = 0;
    const match = [];
    return {
      codice: "SERATA-7X2",
      persone: PERSONE,
      soglia,
      match,
      totale: FILM.length,
      get indice() { return indice; },
      film(offset = 0) { return FILM[indice + offset] || null; },
      rimasti() { return FILM.length - indice; },
      vota(si) {
        const film = FILM[indice];
        if (!film) return null;
        indice++;
        const totaleSi = film.altriSi + (si ? 1 : 0);
        const scatta = totaleSi >= soglia;
        if (scatta) match.push({ ...film, si: totaleSi });
        return { film, si: totaleSi, match: scatta, senzaDiTe: scatta && !si };
      },
      // Riavvolge l'ultimo voto. Un match già scattato resta valido e non si annulla.
      annulla() {
        if (!indice) return null;
        const film = FILM[indice - 1];
        if (match.length && match[match.length - 1].id === film.id) return null;
        indice--;
        return film;
      },
      ricomincia() { indice = 0; match.length = 0; },
    };
  }

  // Forme astratte per i "poster": nessuna immagine vera, solo geometria. viewBox 300x400.
  const FORME = {
    alien: (c) => `<circle cx="196" cy="132" r="92" fill="${c}"/><rect x="40" y="250" width="220" height="6" fill="${c}"/>`,
    lebowski: (c) => `<rect x="0" y="70" width="300" height="34" fill="${c}"/><rect x="0" y="124" width="210" height="34" fill="${c}"/><rect x="0" y="178" width="120" height="34" fill="${c}"/>`,
    whiplash: (c) => `<polygon points="300,20 300,300 40,300" fill="${c}"/>`,
    amelie: (c) => `<circle cx="96" cy="128" r="58" fill="${c}"/><circle cx="206" cy="184" r="30" fill="none" stroke="${c}" stroke-width="10"/>`,
    madmax: (c) => `<path d="M60 220 A90 90 0 0 1 240 220 Z" fill="${c}"/><rect x="0" y="232" width="300" height="10" fill="${c}"/>`,
    coco: (c) => `<g fill="none" stroke="${c}" stroke-width="16"><path d="M40 260 A110 110 0 0 1 260 260"/><path d="M80 260 A70 70 0 0 1 220 260"/><path d="M120 260 A30 30 0 0 1 180 260"/></g>`,
    parasite: (c) => `<polygon points="0,280 0,230 70,230 70,180 140,180 140,130 210,130 210,80 300,80 300,280" fill="${c}"/>`,
    scott: (c) => `<g fill="${c}"><rect x="40" y="60" width="60" height="60"/><rect x="120" y="60" width="60" height="60" opacity=".35"/><rect x="200" y="60" width="60" height="60" opacity=".35"/><rect x="40" y="140" width="60" height="60" opacity=".35"/><rect x="120" y="140" width="60" height="60"/><rect x="200" y="140" width="60" height="60" opacity=".35"/><rect x="40" y="220" width="60" height="60" opacity=".35"/><rect x="120" y="220" width="60" height="60" opacity=".35"/><rect x="200" y="220" width="60" height="60"/></g>`,
    arrival: (c) => `<circle cx="150" cy="160" r="96" fill="none" stroke="${c}" stroke-width="22" stroke-dasharray="470 133" transform="rotate(-70 150 160)"/>`,
    killbill: (c) => `<polygon points="0,250 300,90 300,140 0,300" fill="${c}"/>`,
  };

  function forma(id, colore, extra = "") {
    const f = FORME[id] || FORME.alien;
    return `<svg class="forma" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" ${extra}>${f(colore)}</svg>`;
  }

  const ridotto = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* Motore dello swipe.
     Tracciamento 1:1 (transform scritto sul solo elemento trascinato), rilascio con la
     velocità del gesto, decisione su distanza O velocità, ritorno veloce con un filo di rimbalzo.
     Interrompibile: se riprendi la card mentre torna al centro, riparte da dov'è. */
  function creaSwipe(card, opzioni) {
    const o = Object.assign({
      rotazione: 12,          // gradi a fine corsa
      soglia: 0.32,           // frazione della larghezza per decidere
      velocita: 650,          // px/s per decidere con un colpo secco
      pesoY: 0.3,             // quanto segue il dito in verticale
      alTrascinamento: () => {},
      alDecidere: () => {},
      alPrendere: () => {},
      alLasciare: () => {},
    }, opzioni);

    let attivo = true;
    let premuto = false;
    let inizio = { x: 0, y: 0 };
    let campioni = [];
    const larghezza = () => card.offsetWidth || 300;

    function avanzamento() {
      const x = gsap.getProperty(card, "x");
      const p = clamp(x / (larghezza() * o.soglia), -1, 1);
      o.alTrascinamento(p, x);
    }

    function posa(x, y) {
      gsap.set(card, { x, y, rotation: (x / larghezza()) * o.rotazione * 0.9 });
      avanzamento();
    }

    function giu(e) {
      if (!attivo || (e.pointerType === "mouse" && e.button !== 0)) return;
      premuto = true;
      gsap.killTweensOf(card);
      const x0 = gsap.getProperty(card, "x");
      const y0 = gsap.getProperty(card, "y");
      inizio = { x: e.clientX - x0, y: e.clientY - y0 / o.pesoY };
      campioni = [{ t: performance.now(), x: x0, y: y0 }];
      card.setPointerCapture(e.pointerId);
      card.classList.add("in-presa");
      o.alPrendere();
    }

    function muovi(e) {
      if (!premuto) return;
      const x = e.clientX - inizio.x;
      const y = (e.clientY - inizio.y) * o.pesoY;
      posa(x, y);
      const t = performance.now();
      campioni.push({ t, x, y });
      while (campioni.length > 2 && t - campioni[0].t > 90) campioni.shift();
    }

    function su(e) {
      if (!premuto) return;
      premuto = false;
      card.classList.remove("in-presa");
      if (card.hasPointerCapture && card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
      o.alLasciare();
      const x = gsap.getProperty(card, "x");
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

    function vola(dir, vx = dir * 1500, vy = 0) {
      if (!attivo) return;
      attivo = false;
      gsap.killTweensOf(card);
      const x = gsap.getProperty(card, "x");
      const y = gsap.getProperty(card, "y");
      o.alDecidere(dir > 0);
      if (ridotto()) {
        gsap.to(card, { opacity: 0, duration: 0.18, ease: "power1.out", onComplete: () => card.remove() });
        return;
      }
      // La card esce alla velocità con cui il dito l'ha lanciata (minimo 1400 px/s).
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
      // Voto da pulsante o tastiera: nessun rimbalzo, nessuna forza applicata dal dito.
      decidi(si) { vola(si ? 1 : -1); },
      get attivo() { return attivo; },
    };
  }

  // Tasti: freccia sinistra = no, destra = sì.
  function tastiera(fn) {
    document.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight") { e.preventDefault(); fn(true); }
      if (e.key === "ArrowLeft") { e.preventDefault(); fn(false); }
    });
  }

  // Dentro il selettore delle direzioni lasciamo spazio in alto alla pillola.
  if (new URLSearchParams(location.search).has("cornice")) document.documentElement.classList.add("in-cornice");

  window.CQ = { FILM, creaStanza, forma, creaSwipe, tastiera, ridotto, clamp };
})();
