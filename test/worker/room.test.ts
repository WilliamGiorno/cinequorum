import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const FILM_TMDB = [
  { id: 201, title: "Alien", overview: "Un segnale.", poster_path: null, release_date: "1979-05-25", genre_ids: [878], vote_average: 8.1 },
  { id: 202, title: "Coco", overview: "Un regno.", poster_path: null, release_date: "2017-10-27", genre_ids: [16], vote_average: 8.2 },
];

const UID_ANNA = "uid-anna-0001";
const UID_BRUNO = "uid-bruno-0002";

type Messaggio = { tipo: string; [chiave: string]: unknown };

class Client {
  readonly messaggi: Messaggio[] = [];

  constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (evento) => {
      this.messaggi.push(JSON.parse(evento.data as string) as Messaggio);
    });
  }

  invia(messaggio: unknown): void {
    this.socket.send(JSON.stringify(messaggio));
  }

  inviaTesto(testo: string): void {
    this.socket.send(testo);
  }

  async attendi(predicato: (messaggio: Messaggio) => boolean, da = 0): Promise<Messaggio> {
    for (let tentativo = 0; tentativo < 200; tentativo++) {
      const trovato = this.messaggi.slice(da).find(predicato);
      if (trovato) return trovato;
      await new Promise((risolvi) => setTimeout(risolvi, 10));
    }
    throw new Error("Messaggio atteso non arrivato");
  }

  async attendiTipo(tipo: string, da = 0): Promise<Messaggio> {
    return this.attendi((messaggio) => messaggio.tipo === tipo, da);
  }

  chiudi(): void {
    this.socket.close();
  }
}

let ultimoIp = 0;

function simulaTmdb(): void {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ results: FILM_TMDB })));
}

async function creaStanza(mode = "maggioranza"): Promise<string> {
  simulaTmdb();
  const risposta = await exports.default.fetch(
    new Request("https://cinequorum.test/api/rooms", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": `198.51.100.${200 + ++ultimoIp}` },
      body: JSON.stringify({ genres: [], providers: [], yearFrom: 1970, yearTo: 2025, mode, mood: null }),
    }),
  );
  const { roomId } = (await risposta.json()) as { roomId: string };
  return roomId;
}

async function collegaClient(roomId: string): Promise<Client> {
  const risposta = await exports.default.fetch(
    new Request(`https://cinequorum.test/api/rooms/${roomId}/ws`, { headers: { Upgrade: "websocket" } }),
  );
  expect(risposta.status).toBe(101);
  const socket = risposta.webSocket;
  if (!socket) throw new Error("Nessun WebSocket nella risposta");
  socket.accept();
  return new Client(socket);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("stanza in tempo reale", () => {
  it("joinRiceveloStatoConMazzoSenzaChiaveTmdb", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });

    const stato = await anna.attendiTipo("stanza");
    expect(stato.mazzo).toHaveLength(2);
    expect(stato.partecipanti).toEqual(["Anna"]);
    expect(stato.tuoi).toEqual({});
    expect(JSON.stringify(stato)).not.toContain("chiave-tmdb-di-prova");
    anna.chiudi();
  });

  it("dueClientSwipanoERicevonoLoStessoMatch", async () => {
    const roomId = await creaStanza("maggioranza");
    const anna = await collegaClient(roomId);
    const bruno = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    bruno.invia({ tipo: "join", uid: UID_BRUNO, nome: "Bruno" });
    await bruno.attendiTipo("stanza");

    anna.invia({ tipo: "swipe", movieId: 201, decisione: "passed" });
    await bruno.attendi((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, { votanti: number }>)["201"]?.votanti === 1);
    bruno.invia({ tipo: "swipe", movieId: 201, decisione: "rented" });
    await bruno.attendi((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, { votanti: number }>)["201"]?.votanti === 2);
    expect(bruno.messaggi.some((m) => m.tipo === "match")).toBe(false);

    anna.invia({ tipo: "swipe", movieId: 201, decisione: "rented" });
    const matchAnna = await anna.attendiTipo("match");
    const matchBruno = await bruno.attendiTipo("match");
    expect(matchAnna).toEqual({ tipo: "match", movieId: 201, si: 2, votanti: 2 });
    expect(matchBruno).toEqual(matchAnna);
    anna.chiudi();
    bruno.chiudi();
  });

  it("unClientNonRiceveGliSwipeDellAltro", async () => {
    const roomId = await creaStanza("unanimita");
    const anna = await collegaClient(roomId);
    const bruno = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    bruno.invia({ tipo: "join", uid: UID_BRUNO, nome: "Bruno" });
    await bruno.attendiTipo("stanza");

    bruno.invia({ tipo: "swipe", movieId: 202, decisione: "passed" });
    await anna.attendi((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, { votanti: number }>)["202"]?.votanti === 1);

    const testoDiAnna = JSON.stringify(anna.messaggi);
    expect(testoDiAnna, "Anna vede solo il conteggio aggregato").not.toContain(UID_BRUNO);
    expect(testoDiAnna).not.toContain("passed");
    expect(anna.messaggi.find((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, unknown>)["202"])?.conteggi).toEqual({
      "202": { si: 0, votanti: 1 },
    });

    const terza = await collegaClient(roomId);
    terza.invia({ tipo: "join", uid: "uid-terza-0003", nome: "Terza" });
    const stato = await terza.attendiTipo("stanza");
    expect(stato.tuoi).toEqual({});
    expect(stato.conteggi).toEqual({ "202": { si: 0, votanti: 1 } });
    anna.chiudi();
    bruno.chiudi();
    terza.chiudi();
  });

  it("unaConnessioneNonPuoRientrareConUnAltroIdPerVotareDiNuovo", async () => {
    const roomId = await creaStanza("maggioranza");
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    await anna.attendiTipo("stanza");

    anna.invia({ tipo: "join", uid: UID_BRUNO, nome: "Finto" });
    const errore = await anna.attendiTipo("errore");
    expect(errore.motivo).toContain("già entrata");

    anna.invia({ tipo: "swipe", movieId: 202, decisione: "rented" });
    const aggiornamento = await anna.attendi((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, unknown>)["202"] !== undefined);
    expect(aggiornamento.conteggi, "il voto resta uno solo, a nome di Anna").toEqual({ "202": { si: 1, votanti: 1 } });
    expect(aggiornamento.partecipanti).toEqual(["Anna"]);
    anna.chiudi();
  });

  it("unClientVedeSoloIVotiSuoiNelloStato", async () => {
    const roomId = await creaStanza("unanimita");
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    await anna.attendiTipo("stanza");
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "passed" });
    await anna.attendi((m) => m.tipo === "aggiornamento");

    const bruno = await collegaClient(roomId);
    bruno.invia({ tipo: "join", uid: UID_BRUNO, nome: "Bruno" });
    const statoBruno = await bruno.attendiTipo("stanza");
    expect(statoBruno.tuoi).toEqual({});
    anna.chiudi();
    bruno.chiudi();
  });

  it("swipeSenzaEntrareOPerTitoloFuoriMazzoRispondeErrore", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "rented" });
    expect((await anna.attendiTipo("errore")).motivo).toBe("Entra in sala prima di votare.");

    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    await anna.attendiTipo("stanza");
    anna.invia({ tipo: "swipe", movieId: 999, decisione: "rented" });
    expect((await anna.attendiTipo("errore", anna.messaggi.length - 1)).motivo).toBe("Questo titolo non è nel mazzo.");
    anna.chiudi();
  });

  it("joinConUidONomeNonValidiRispondeErrore", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: "corto", nome: "Anna" });
    expect((await anna.attendiTipo("errore")).motivo).toBe("Serve un nome e un id client valido.");
    anna.chiudi();
  });

  it("messaggioNonJsonONonNotoRispondeMessaggioNonValido", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.inviaTesto("{non json");
    expect((await anna.attendiTipo("errore")).motivo).toBe("Messaggio non valido.");
    anna.invia({ tipo: "altro" });
    expect((await anna.attendiTipo("errore", anna.messaggi.length - 1)).motivo).toBe("Messaggio non valido.");
    anna.chiudi();
  });

  it("messaggioOltreIlLimiteRispondeMessaggioNonValido", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.inviaTesto(JSON.stringify({ tipo: "join", uid: UID_ANNA, nome: "A".repeat(3000) }));
    expect((await anna.attendiTipo("errore")).motivo).toBe("Messaggio non valido.");
    anna.chiudi();
  });

  it("swipeConDecisioneNonAmmessaRispondeErroreENonVota", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });
    await anna.attendiTipo("stanza");
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "forse" });
    expect((await anna.attendiTipo("errore")).motivo).toBe("Decisione non valida.");

    const bruno = await collegaClient(roomId);
    bruno.invia({ tipo: "join", uid: UID_BRUNO, nome: "Bruno" });
    expect((await bruno.attendiTipo("stanza")).conteggi).toEqual({});
    anna.chiudi();
    bruno.chiudi();
  });
});
