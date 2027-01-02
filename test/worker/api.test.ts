import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cercaMazzo } from "../../worker/tmdb";

const TOKEN_TMDB = "token-tmdb-di-prova";
const FILM_TMDB = [
  { id: 101, title: "Alien", overview: "Un segnale.", poster_path: "/alien.jpg", release_date: "1979-05-25", genre_ids: [878], vote_average: 8.1, vote_count: 900 },
  { id: 102, title: "Il Grande Lebowski", overview: "Un tappeto.", poster_path: null, release_date: "1998-03-06", genre_ids: [35], vote_average: 7.3, vote_count: 900 },
  { id: 103, title: "Coco", overview: "Un regno.", poster_path: "/coco.jpg", release_date: "2017-10-27", genre_ids: [16, 10751], vote_average: 8.2, vote_count: 900 },
];

function simulaTmdb(risultati: unknown[] = FILM_TMDB, stato = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (stato !== 200) return new Response("errore", { status: stato });
    return new Response(JSON.stringify({ results: risultati }), { headers: { "content-type": "application/json" } });
  });
}

/** Le sole ricerche del mazzo: le altre chiamate chiedono dove si vede ogni film. */
const ricerche = (spia: { mock: { calls: unknown[][] } }) => spia.mock.calls.map(([url]) => new URL(String(url))).filter((url) => url.pathname.endsWith("/discover/movie"));

let ultimoIp = 0;

function richiesta(corpo: unknown, ip = `203.0.113.${++ultimoIp}`) {
  return new Request("https://cinequorum.test/cinequorum/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

const FILTRI_VALIDI = { genres: ["scifi", "commedia"], providers: ["Netflix"], yearFrom: 1970, yearTo: 2025, mode: "maggioranza", mood: null };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("generi di cercaMazzo", () => {
  it.each([
    ["due generi", ["scifi", "commedia"], "878|35"],
    ["un genere", ["azione"], "28"],
    ["nessun genere", [], null],
    ["genere sconosciuto", ["azione", "horror"], "28"],
    ["proprietà ereditata", ["constructor"], null],
    ["tutti i generi", ["azione", "commedia", "scifi", "drammatico", "animazione"], "28|35|878|18|16"],
    ["leggero", ["commedia", "animazione"], "35|16"],
    ["intenso", ["azione", "scifi"], "28|878"],
  ])("cerca qualsiasi genere scelto e riempie il mazzo (%s)", async (_caso, genres, atteso) => {
    const fetchSpy = simulaTmdb(Array.from({ length: 20 }, (_, i) => ({ ...FILM_TMDB[0], id: i + 1 })));
    const mazzo = await cercaMazzo({ ...FILTRI_VALIDI, genres, providers: [] }, [], TOKEN_TMDB, "https://tmdb.test/3");
    const { searchParams } = ricerche(fetchSpy)[0];
    if (atteso === null) expect(searchParams.has("with_genres")).toBe(false);
    else expect(searchParams.get("with_genres")).toBe(atteso);
    expect(mazzo).toHaveLength(20);
  });

  it("mantiene piattaforme, regione, anni e titoli esclusi", async () => {
    const fetchSpy = simulaTmdb();
    const mazzo = await cercaMazzo({ ...FILTRI_VALIDI, providers: ["Netflix", "NOW"] }, [101], TOKEN_TMDB, "https://tmdb.test/3");
    const { searchParams } = ricerche(fetchSpy)[0];
    expect(searchParams.get("with_watch_providers")).toBe("8|39");
    expect(searchParams.get("watch_region")).toBe("IT");
    expect(searchParams.get("primary_release_date.gte")).toBe("1970-01-01");
    expect(mazzo.map((film) => film.id)).toEqual([102, 103]);
  });
});

describe("creazione stanza", () => {
  it("creaRoomConMazzoTmdbETokenSoloLatoServer", async () => {
    const fetchSpy = simulaTmdb();
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.10"));
    const testo = await risposta.text();

    expect(risposta.status, testo).toBe(201);
    const corpo = JSON.parse(testo) as { roomId: string; deckSize: number };
    expect(corpo.roomId).toMatch(/^[0-9a-f]{64}$/);
    expect(corpo.deckSize).toBe(FILM_TMDB.length);
    expect(testo).not.toContain(TOKEN_TMDB);

    const urlChiamato = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(urlChiamato.searchParams.get("with_genres")).toBe("878|35");
    expect(urlChiamato.searchParams.get("primary_release_date.gte")).toBe("1970-01-01");
  });

  it("chiamaTmdbColTokenNellHeaderESenzaSegretiNellIndirizzo", async () => {
    const fetchSpy = simulaTmdb();
    await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.19"));
    const [indirizzo, opzioni] = fetchSpy.mock.calls[0];
    expect(new Headers(opzioni?.headers).get("authorization")).toBe(`Bearer ${TOKEN_TMDB}`);
    expect(String(indirizzo)).not.toContain(TOKEN_TMDB);
    expect(String(indirizzo)).not.toMatch(/api_key|token|bearer/i);
  });

  it("creaRoomSenzaAnniUsaDal2000AOggi", async () => {
    const fetchSpy = simulaTmdb();
    const { yearFrom: _da, yearTo: _a, ...senzaAnni } = FILTRI_VALIDI;
    const risposta = await exports.default.fetch(richiesta(senzaAnni, "198.51.100.22"));
    expect(risposta.status).toBe(201);
    const { searchParams } = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(searchParams.get("primary_release_date.gte")).toBe("2000-01-01");
    expect(searchParams.get("primary_release_date.lte")).toBe(new Date().toISOString().slice(0, 10));
  });

  it("creaRoomNonChiedeFilmNonAncoraUsciti", async () => {
    const fetchSpy = simulaTmdb();
    await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, yearTo: 2000 }, "198.51.100.20"));
    await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, yearTo: 2100 }, "198.51.100.20"));
    const fino = ricerche(fetchSpy).map((url) => url.searchParams.get("primary_release_date.lte"));
    expect(fino).toEqual(["2000-12-31", new Date().toISOString().slice(0, 10)]);
  });

  it("creaRoomAccettaTuttiGliEsclusiCheIlFrontendPuoMandare", async () => {
    const fetchSpy = simulaTmdb();
    const exclude = Array.from({ length: 400 }, (_, i) => 1_000_000 + i);
    const tutti = { genres: ["azione", "commedia", "scifi", "drammatico", "animazione"], providers: ["Netflix", "Prime Video", "Disney+", "NOW"] };
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, ...tutti, mood: "leggero", exclude }, "198.51.100.21"));
    expect(risposta.status).toBe(201);
    expect(ricerche(fetchSpy)[0].searchParams.get("with_genres")).toBe("28|35|878|18|16");
  });

  it("creaRoomConPiattaformeFiltraPerUnaQualsiasiInItalia", async () => {
    const fetchSpy = simulaTmdb();
    const providers = ["Netflix", "Prime Video", "Disney+", "NOW"];
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, providers }, "198.51.100.17"));
    expect(risposta.status).toBe(201);
    const { searchParams } = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(searchParams.get("with_watch_providers")).toBe("8|119|337|39");
    expect(searchParams.get("watch_region")).toBe("IT");
  });

  it("creaRoomSenzaPreferenzaTieneSoloIFilmCheSiVedonoACasa", async () => {
    const fetchSpy = simulaTmdb();
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, providers: [] }, "198.51.100.18"));
    expect(risposta.status).toBe(201);
    const { searchParams } = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(searchParams.has("with_watch_providers")).toBe(false);
    expect(searchParams.get("with_watch_monetization_types")).toBe("flatrate|free|ads|rent|buy");
    expect(searchParams.get("watch_region")).toBe("IT");
  });

  it("ogniFilmDiceDoveSiVedeESeTmdbNonLoSaLaStanzaNasceLoStesso", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const su = (...nomi: string[]) => nomi.map((provider_name) => ({ provider_name }));
    const risposte: Record<string, unknown> = {
      101: { results: { IT: { flatrate: su("Netflix", "HBO Max Amazon Channel", "HBO Max", "MGM Plus Amazon Channel", "Now TV", "Netflix basic with Ads"), rent: su("Apple TV Store"), buy: su("Apple TV Store", "Rakuten TV") } } },
      102: { results: { US: { flatrate: su("Hulu") } } },
    };
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const id = String(url).match(/movie\/(\d+)\/watch/)?.[1];
      if (!id) return new Response(JSON.stringify({ results: FILM_TMDB }));
      return risposte[id] ? new Response(JSON.stringify(risposte[id])) : new Response("errore", { status: 500 });
    });
    const mazzo = await cercaMazzo({ genres: [], providers: ["NOW"], yearFrom: 2000, yearTo: 2025 }, [], TOKEN_TMDB, "https://tmdb.test/3");
    expect(mazzo.map((film) => film.dove)).toEqual([
      { streaming: ["NOW", "Netflix", "HBO Max", "MGM Plus (canale Prime Video)"], pagamento: ["Apple TV", "Rakuten TV"] },
      { streaming: [], pagamento: [] },
      undefined,
    ]);
    expect(fetchSpy.mock.calls.map(([url]) => String(url)).join()).not.toContain(TOKEN_TMDB);
  });

  it("creaRoomEscludeITitoliGiaVisti", async () => {
    simulaTmdb();
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, exclude: [101] }, "198.51.100.11"));
    expect(risposta.status).toBe(201);
    expect(await risposta.json()).toMatchObject({ deckSize: 2 });
  });

  /** TMDB con `pagine` pagine da 20 film (id da 1000 in su); dalla pagina `guasta` in poi risponde 500. */
  function simulaPagine(pagine: number, guasta = Infinity) {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const pagina = Number(new URL(String(url)).searchParams.get("page"));
      if (pagina >= guasta) return new Response("errore", { status: 500 });
      const results = Array.from({ length: 20 }, (_, i) => ({ ...FILM_TMDB[0], id: 1000 + (pagina - 1) * 20 + i }));
      return new Response(JSON.stringify({ results, total_pages: pagine }));
    });
  }
  const primi = (n: number) => Array.from({ length: n }, (_, i) => 1000 + i);

  it.each([
    ["niente da escludere: una pagina sola", 5, [], 20, 1],
    ["qualche escluso: seconda pagina", 5, primi(3), 20, 2],
    ["risultati finiti: mazzo più corto", 2, primi(25), 15, 2],
    ["tetto alle pagine", 500, primi(400), 0, 10],
  ])("riempieIlMazzoFinoA20 (%s)", async (_caso, pagine, exclude, deckSize, chiamate) => {
    const fetchSpy = simulaPagine(pagine);
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, exclude }));
    expect(ricerche(fetchSpy)).toHaveLength(chiamate);
    if (deckSize === 0) expect(risposta.status).toBe(422);
    else expect(await risposta.json()).toMatchObject({ deckSize });
  });

  it("seUnaPaginaSuccessivaFallisceLaStanzaNasceConIFilmTrovati", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    simulaPagine(5, 2);
    const risposta = await exports.default.fetch(richiesta({ ...FILTRI_VALIDI, exclude: primi(5) }));
    expect(await risposta.json()).toMatchObject({ deckSize: 15 });
  });

  it("creaRoomRispondeTmdbNonDisponibile", async () => {
    simulaTmdb(FILM_TMDB, 500);
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.12"));
    expect(risposta.status).toBe(502);
    expect(await risposta.text()).not.toContain(TOKEN_TMDB);
  });

  it("creaRoomRifiutaCorpoOltreIlLimiteSenzaChiamareTmdb", async () => {
    const fetchSpy = simulaTmdb();
    const risposta = await exports.default.fetch(
      new Request("https://cinequorum.test/cinequorum/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "5000", "cf-connecting-ip": "198.51.100.14" },
        body: JSON.stringify(FILTRI_VALIDI),
      }),
    );
    expect(risposta.status).toBe(413);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("creaRoomDiceSeIlTokenTmdbNonVa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    simulaTmdb(FILM_TMDB, 401);
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.17"));
    expect(risposta.status).toBe(502);
    expect(await risposta.json()).toMatchObject({ errore: expect.stringContaining("TMDB_READ_TOKEN") });
  });

  it("creaRoomConTmdbIrraggiungibileRisponde502", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.15"));
    expect(risposta.status).toBe(502);
  });

  it("creaRoomRifiutaCorpoChunkedOltreIlLimiteSenzaChiamareTmdb", async () => {
    const fetchSpy = simulaTmdb();
    const corpo = JSON.stringify({ ...FILTRI_VALIDI, riempitivo: "x".repeat(5000) });
    const flusso = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(corpo));
        controller.close();
      },
    });
    const risposta = await exports.default.fetch(
      new Request("https://cinequorum.test/cinequorum/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.16" },
        body: flusso,
      }),
    );
    expect(risposta.status).toBe(413);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("creaRoomConNessunTitoloRispondeNessunMazzo", async () => {
    simulaTmdb([]);
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.13"));
    expect(risposta.status).toBe(422);
  });
});

describe("validazione dei filtri", () => {
  it.each([
    ["corpo non JSON", "{non json"],
    ["corpo che non è un oggetto", []],
    ["genere sconosciuto", { ...FILTRI_VALIDI, genres: ["horror"] }],
    ["genere che è una proprietà di Object", { ...FILTRI_VALIDI, genres: ["constructor"] }],
    ["servizio che è una proprietà di Object", { ...FILTRI_VALIDI, providers: ["constructor"] }],
    ["servizio sconosciuto", { ...FILTRI_VALIDI, providers: ["Pluto"] }],
    ["anno fuori intervallo", { ...FILTRI_VALIDI, yearTo: 1800 }],
    ["anno iniziale dopo il finale", { ...FILTRI_VALIDI, yearFrom: 2020, yearTo: 2000 }],
    ["modo di match sconosciuto", { ...FILTRI_VALIDI, mode: "dittatura" }],
    ["mood sconosciuto", { ...FILTRI_VALIDI, mood: "urlante" }],
    ["troppi generi", { ...FILTRI_VALIDI, genres: ["azione", "commedia", "scifi", "drammatico", "animazione", "azione"] }],
  ])("rifiutaRichiestaCon%s", async (_descrizione, corpo) => {
    const fetchSpy = simulaTmdb();
    const risposta = await exports.default.fetch(richiesta(corpo));
    expect(risposta.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("limite di creazione", () => {
  it("rateLimitBloccaLaSestaCreazioneDelloStessoIp", async () => {
    simulaTmdb();
    const esiti: number[] = [];
    for (let i = 0; i < 11; i++) {
      esiti.push((await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.30"))).status);
    }
    expect(esiti[0]).toBe(201);
    expect(esiti.filter((stato) => stato === 201).length, "al massimo 5 per finestra, anche se la finestra scatta a metà").toBeLessThanOrEqual(10);
    expect(esiti, "oltre la quinta creazione dallo stesso IP arriva un rifiuto").toContain(429);
  });

  it("rateLimitNonRiguardaUnAltroIp", async () => {
    simulaTmdb();
    const risposta = await exports.default.fetch(richiesta(FILTRI_VALIDI, "198.51.100.31"));
    expect(risposta.status).toBe(201);
  });
});

describe("percorsi sconosciuti", () => {
  it("wsDiStanzaInesistenteRispondeNotFound", async () => {
    const risposta = await exports.default.fetch(
      new Request(`https://cinequorum.test/cinequorum/api/rooms/${"a".repeat(64)}/ws`, { headers: { Upgrade: "websocket" } }),
    );
    expect(risposta.status).toBe(404);
  });

  it("wsDiStanzaMaiInizializzataRispondeNotFound", async () => {
    const idMai = env.ROOM.newUniqueId().toString();
    const risposta = await exports.default.fetch(
      new Request(`https://cinequorum.test/cinequorum/api/rooms/${idMai}/ws`, { headers: { Upgrade: "websocket" } }),
    );
    expect(risposta.status).toBe(404);
  });

  it("wsConIdMalformatoRispondeNotFound", async () => {
    const risposta = await exports.default.fetch(
      new Request("https://cinequorum.test/cinequorum/api/rooms/non-un-id/ws", { headers: { Upgrade: "websocket" } }),
    );
    expect(risposta.status).toBe(404);
  });

  describe("cercaMazzo", () => {
    it("deduplicaUnFilmDuplicatoDaPaginaSuccessiva", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const urlIta = new URL(String(url));
        if (urlIta.pathname.endsWith("/watch/providers")) {
          return new Response(JSON.stringify({ results: { IT: {} } }), { status: 200 });
        }
        const pagina = Number(urlIta.searchParams.get("page"));
        if (pagina === 1) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 201,
                  title: "A",
                  overview: "Una prima pagina.",
                  poster_path: null,
                  release_date: "1979-05-25",
                  genre_ids: [878],
                  vote_average: 8.1,
                  vote_count: 900,
                },
              ],
              total_pages: 2,
            }),
          );
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 201,
                title: "A",
                overview: "Una prima pagina.",
                poster_path: null,
                release_date: "1979-05-25",
                genre_ids: [878],
                vote_average: 8.1,
                vote_count: 900,
              },
              {
                id: 202,
                title: "B",
                overview: "Una prima pagina.",
                poster_path: null,
                genre_ids: [12],
                vote_average: 7.3,
                vote_count: 900,
              },
            ],
            total_pages: 2,
          }),
        );
      });
      const deck =await cercaMazzo(
        { ...FILTRI_VALIDI, yearFrom: 1970, yearTo: 2025 },
        [],
        TOKEN_TMDB,
        "https://tmdb.test",
      );
      expect(ricerche(fetchSpy)).toHaveLength(2);
      expect(deck).toHaveLength(2);
      expect(deck.map((film) => film.id)).toEqual([201, 202]);
      expect(deck.find((film) => film.id === 201)?.releaseYear).toBe("1979");
    });

    it("senzaReleaseDateHaReleaseYearVuoto", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const urlIta = new URL(String(url));
        if (urlIta.pathname.endsWith("/watch/providers")) {
          return new Response(JSON.stringify({ results: { IT: {} } }), { status: 200 });
        }
        return new Response(JSON.stringify({
          results: [
            {
              id: 203,
              title: "A",
              overview: "Una prima pagina.",
              poster_path: null,
              genre_ids: [878],
              vote_average: 8.1,
              vote_count: 900,
            },
            {
              id: 204,
              title: "B",
              overview: "Una prima pagina.",
              poster_path: null,
              release_date: "1979-05-25",
              genre_ids: [12],
              vote_average: 7.3,
              vote_count: 900,
            },
          ],
          total_pages: 1,
        }));
      });
      const deck =await cercaMazzo(
        { ...FILTRI_VALIDI, yearFrom: 1970, yearTo: 2025 },
        [],
        TOKEN_TMDB,
        "https://tmdb.test",
      );
      expect(deck.map((film) => film.id)).toEqual([203, 204]);
      expect(deck.find((film) => film.id === 203)?.releaseYear).toBe("");
      expect(deck.find((film) => film.id === 204)?.releaseYear).toBe("1979");
    });

    it("generaIlTagDalIdGenere", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const urlIta = new URL(String(url));
        if (urlIta.pathname.endsWith("/watch/providers")) {
          return new Response(JSON.stringify({ results: { IT: {} } }), { status: 200 });
        }
        return new Response(JSON.stringify({
          results: [
            {
              id: 205,
              title: "A",
              overview: "Una prima pagina.",
              poster_path: null,
              release_date: "1979-05-25",
              genre_ids: [878],
              vote_average: 8.1,
              vote_count: 900,
            },
            {
              id: 206,
              title: "B",
              overview: "Una prima pagina.",
              poster_path: null,
              release_date: "1998-03-06",
              genre_ids: [12],
              vote_average: 7.3,
              vote_count: 900,
            },
          ],
          total_pages: 1,
        }));
      });
      const deck =await cercaMazzo(
        { ...FILTRI_VALIDI, yearFrom: 1970, yearTo: 2025 },
        [],
        TOKEN_TMDB,
        "https://tmdb.test",
      );
      expect(deck.map((film) => film.id)).toEqual([205, 206]);
      expect(deck.find((film) => film.id === 205)?.tag).toBe("scifi");
      expect(deck.find((film) => film.id === 206)?.tag).toBe("");
    });
  });
});
