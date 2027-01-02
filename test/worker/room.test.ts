import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const FILM_TMDB = [
  { id: 201, title: "Alien", overview: "Un segnale.", poster_path: null, release_date: "1979-05-25", genre_ids: [878], vote_average: 8.1, vote_count: 900 },
  { id: 202, title: "Coco", overview: "Un regno.", poster_path: null, release_date: "2017-10-27", genre_ids: [16], vote_average: 8.2, vote_count: 900 },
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
    new Request("https://cinequorum.test/cinequorum/api/rooms", {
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
    new Request(`https://cinequorum.test/cinequorum/api/rooms/${roomId}/ws`, { headers: { Upgrade: "websocket" } }),
  );
  expect(risposta.status).toBe(101);
  const socket = risposta.webSocket;
  if (!socket) throw new Error("Nessun WebSocket nella risposta");
  socket.accept();
  return new Client(socket);
}

/** Fa entrare in sala tante persone quante ne servono, con uid "uid-membro-0", "uid-membro-1", … */
async function faiEntrare(roomId: string, quanti: number, da = 0): Promise<Client[]> {
  const client: Client[] = [];
  for (let i = da; i < da + quanti; i++) {
    const nuovo = await collegaClient(roomId);
    nuovo.invia({ tipo: "join", uid: `uid-membro-${i}`, nome: `Membro ${i}` });
    await nuovo.attendiTipo("stanza");
    client.push(nuovo);
  }
  return client;
}

/** Vota e aspetta che la stanza abbia contato il voto (il match, se scatta, arriva prima del conteggio). */
async function vota(client: Client, decisione: "rented" | "passed" | "vetoed", votantiAttesi: number, movieId = 201): Promise<void> {
  client.invia({ tipo: "swipe", movieId, decisione });
  await client.attendi(
    (m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, { votanti: number }>)[String(movieId)]?.votanti === votantiAttesi,
  );
}

const haMatch = (client: Client) => client.messaggi.some((m) => m.tipo === "match");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("stanza in tempo reale", () => {
  it("salaPienaRifiutaIlVentunesimoMaFaRientrareChiCEra", async () => {
    const roomId = await creaStanza();
    const membri = await faiEntrare(roomId, 20);
    const inPiu = await collegaClient(roomId);
    inPiu.invia({ tipo: "join", uid: "uid-membro-20", nome: "Uno di troppo" });
    expect(await inPiu.attendiTipo("errore")).toMatchObject({ motivo: expect.stringContaining("piena") });
    membri[0].chiudi();
    await faiEntrare(roomId, 1);
  });

  it("troppeConnessioniVengonoRifiutate", async () => {
    const roomId = await creaStanza();
    for (let i = 0; i < 40; i++) await collegaClient(roomId);
    const risposta = await exports.default.fetch(
      new Request(`https://cinequorum.test/cinequorum/api/rooms/${roomId}/ws`, { headers: { Upgrade: "websocket" } }),
    );
    expect(risposta.status).toBe(503);
  });

  it("chiMandaTroppiMessaggiVieneScollegato", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza("unanimita"), 2);
    for (let i = 0; i < 61; i++) bruno.inviaTesto("null");
    await anna.attendi((m) => m.tipo === "aggiornamento" && (m.partecipanti as string[]).length === 1, anna.messaggi.length);
  });

  it("unAltroSitoNonPuoCollegarsi", async () => {
    const roomId = await creaStanza();
    const daSito = (origin: string) =>
      exports.default.fetch(new Request(`https://cinequorum.test/cinequorum/api/rooms/${roomId}/ws`, { headers: { Upgrade: "websocket", origin } }));
    expect((await daSito("https://altro.test")).status).toBe(403);
    expect((await daSito("https://cinequorum.test")).status).toBe(101);
  });

  it("stanzaScadutaSiCancellaSoloQuandoEVuota", async () => {
    const roomId = await creaStanza();
    const stanza = env.ROOM.get(env.ROOM.idFromString(roomId));
    const [anna] = await faiEntrare(roomId, 1);
    const esiste = async () => (await exports.default.fetch(new Request(`https://cinequorum.test/cinequorum/api/rooms/${roomId}/ws`))).status !== 404;
    expect(await runDurableObjectAlarm(stanza)).toBe(true);
    expect(await esiste(), "c'è ancora Anna").toBe(true);
    anna.chiudi();
    await vi.waitFor(() => runInDurableObject(stanza, (_, ctx) => expect(ctx.getWebSockets()).toHaveLength(0)));
    expect(await runDurableObjectAlarm(stanza)).toBe(true);
    expect(await esiste()).toBe(false);
  });

  it("messaggioNullRiceveUnErrore", async () => {
    const anna = await collegaClient(await creaStanza());
    anna.inviaTesto("null");
    expect(await anna.attendiTipo("errore")).toMatchObject({ motivo: "Messaggio non valido." });
  });

  it("chiNonEEntratoNonRiceveNienteDellaSala", async () => {
    const roomId = await creaStanza();
    const spione = await collegaClient(roomId);
    const [anna] = await faiEntrare(roomId, 1);
    await vota(anna, "passed", 1);
    expect(spione.messaggi).toEqual([]);
  });

  it("votoRipetutoNonRitrasmetteAllaSala", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza("unanimita"), 2);
    await vota(anna, "passed", 1);
    const da = anna.messaggi.length;
    const daBruno = bruno.messaggi.length;
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "passed" });
    await anna.attendiTipo("aggiornamento", da); // la risposta è solo per lei
    await vota(bruno, "passed", 2);
    expect(bruno.messaggi.slice(daBruno)).toHaveLength(1);
  });

  it("joinRiceveloStatoConMazzoSenzaTokenTmdb", async () => {
    const roomId = await creaStanza();
    const anna = await collegaClient(roomId);
    anna.invia({ tipo: "join", uid: UID_ANNA, nome: "Anna" });

    const stato = await anna.attendiTipo("stanza");
    expect(stato.mazzo).toHaveLength(2);
    expect(stato.partecipanti).toEqual(["Anna"]);
    expect(stato.tuoi).toEqual({});
    expect(JSON.stringify(stato)).not.toContain("token-tmdb-di-prova");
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
    expect(matchAnna).toEqual({ tipo: "match", movieId: 201, si: 2, membri: 2 });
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
      "202": { votanti: 1 },
    });

    const terza = await collegaClient(roomId);
    terza.invia({ tipo: "join", uid: "uid-terza-0003", nome: "Terza" });
    const stato = await terza.attendiTipo("stanza");
    expect(stato.tuoi).toEqual({});
    expect(stato.conteggi).toEqual({ "202": { votanti: 1 } });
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
    expect(aggiornamento.conteggi, "il voto resta uno solo, a nome di Anna").toEqual({ "202": { votanti: 1 } });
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

describe("un messaggio che non cambia niente ha comunque una risposta", () => {
  it("votoRipetutoEPresenteRispondonoSoloAChiHaScritto", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    await vota(anna, "passed", 1);
    await bruno.attendi((m) => m.tipo === "aggiornamento" && Object.keys(m.conteggi as object).length === 1);
    const [primaAnna, primaBruno] = [anna.messaggi.length, bruno.messaggi.length];
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "passed" });
    await anna.attendiTipo("aggiornamento", primaAnna);
    anna.invia({ tipo: "presente" });
    await anna.attendiTipo("aggiornamento", primaAnna + 1);
    expect(bruno.messaggi).toHaveLength(primaBruno);
  });

  it("unIdComeConstructorNonHaGiaScelto", async () => {
    const roomId = await creaStanza();
    const [anna] = await faiEntrare(roomId, 1);
    const furbo = await collegaClient(roomId);
    furbo.invia({ tipo: "join", uid: "constructor", nome: "Furbo" });
    await furbo.attendiTipo("stanza");
    [anna, furbo].forEach((client, i) => [201, 202].forEach((movieId, j) => client.invia({ tipo: "swipe", movieId, decisione: i === j ? "rented" : "passed" })));
    const ultimo = await anna.attendi((m) => (m.spareggio as { fase?: string } | null)?.fase === "scelta");
    expect(ultimo.spareggio).toMatchObject({ mancano: 2 });
  });
});

describe("da soli non si decide", () => {
  const ultimoSpareggio = (client: Client) => client.messaggi.filter((m) => "spareggio" in m).at(-1)?.spareggio;

  it.each(["maggioranza", "unanimita"])("iVotiDiChiEDaSoloContanoQuandoEntraLaSeconda (%s)", async (mode) => {
    const roomId = await creaStanza(mode);
    const [anna] = await faiEntrare(roomId, 1);
    await vota(anna, "rented", 1);
    await vota(anna, "passed", 1, 202);
    expect(haMatch(anna), "un sì su una persona").toBe(false);
    expect(ultimoSpareggio(anna), "a mazzo finito non parte neanche lo spareggio").toEqual({ fase: "solo" });
    anna.invia({ tipo: "procedi" });

    const [bruno] = await faiEntrare(roomId, 1, 1);
    await vi.waitFor(() => expect(ultimoSpareggio(anna)).toEqual({ fase: "attesa", mancano: 1, procedibile: false }));
    expect(haMatch(anna), "entrare non basta: serve il suo sì").toBe(false);
    await vota(bruno, "rented", 2);
    expect(await anna.attendiTipo("match")).toEqual({ tipo: "match", movieId: 201, si: 2, membri: 2 });
  });
});

describe("soglia sui membri della stanza", () => {
  it("in4IlMatchScattaAlTerzoSiSenzaAspettareIlQuarto", async () => {
    const membri = await faiEntrare(await creaStanza("maggioranza"), 4);
    await vota(membri[0], "rented", 1);
    expect(haMatch(membri[0]), "1 sì su 4").toBe(false);
    await vota(membri[1], "rented", 2);
    expect(haMatch(membri[1]), "2 sì su 4").toBe(false);
    await vota(membri[2], "rented", 3);
    expect(await membri[3].attendiTipo("match")).toEqual({ tipo: "match", movieId: 201, si: 3, membri: 4 });
    membri.forEach((m) => m.chiudi());
  });

  it("unanimitaAspettaIlSiDiTuttiIMembri", async () => {
    const membri = await faiEntrare(await creaStanza("unanimita"), 3);
    await vota(membri[0], "rented", 1);
    await vota(membri[1], "rented", 2);
    expect(haMatch(membri[1]), "il terzo non ha ancora votato").toBe(false);
    await vota(membri[2], "passed", 3);
    expect(haMatch(membri[2]), "un no, o un veto, blocca l'unanimità").toBe(false);
    membri[2].invia({ tipo: "swipe", movieId: 201, decisione: "rented" });
    expect(await membri[0].attendiTipo("match")).toEqual({ tipo: "match", movieId: 201, si: 3, membri: 3 });
    membri.forEach((m) => m.chiudi());
  });

  it("chiSiDisconnetteRestaMembroEIlSuoVotoVale", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 4);
    await vota(membri[0], "rented", 1);
    membri[0].chiudi();
    membri[3].chiudi();
    await membri[1].attendi((m) => m.tipo === "aggiornamento" && (m.partecipanti as string[]).length === 2);
    await vota(membri[1], "rented", 2);
    expect(haMatch(membri[1]), "2 sì su 4 membri, anche se in sala sono in 2").toBe(false);

    const [rientrato] = await faiEntrare(roomId, 1, 3);
    await vota(rientrato, "rented", 3);
    expect(await membri[1].attendiTipo("match"), "chi rientra non conta due volte").toMatchObject({ si: 3, membri: 4 });
    [membri[1], membri[2], rientrato].forEach((m) => m.chiudi());
  });

  it("chiEntraTardiAlzaLaSogliaMaNonToglieIMatchGiaScattati", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 2);
    await vota(membri[0], "rented", 1);
    await vota(membri[1], "rented", 2);
    expect(await membri[0].attendiTipo("match")).toMatchObject({ movieId: 201, si: 2, membri: 2 });

    const tardi = await faiEntrare(roomId, 2, 2);
    const stato = await tardi[1].attendiTipo("stanza");
    expect(stato.match).toEqual([{ movieId: 201, si: 2, membri: 2 }]);
    await vota(membri[0], "rented", 1, 202);
    await vota(membri[1], "rented", 2, 202);
    expect(membri[1].messaggi.some((m) => m.tipo === "match" && m.movieId === 202), "ora 2 sì su 4 non bastano").toBe(false);
    [...membri, ...tardi].forEach((m) => m.chiudi());
  });
});

describe("dopo il match", () => {
  it("unSiInRitardoCambiaSoloIlConteggio", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 3);
    await vota(membri[0], "rented", 1);
    await vota(membri[1], "rented", 2);
    expect(await membri[2].attendiTipo("match")).toMatchObject({ si: 2, membri: 3 });
    const da = membri[0].messaggi.length;
    await vota(membri[2], "rented", 3);
    expect(await membri[0].attendiTipo("match", da)).toEqual({ tipo: "match", movieId: 201, si: 3, membri: 3 });
    const [tardi] = await faiEntrare(roomId, 1, 3);
    expect((await tardi.attendiTipo("stanza")).match).toEqual([{ movieId: 201, si: 3, membri: 3 }]);
    await vota(tardi, "rented", 4);
    await vi.waitFor(() => expect(membri[0].messaggi.filter((m) => m.tipo === "match").at(-1)).toMatchObject({ si: 4, membri: 4 }));
  });

  it("iMatchArrivanoATuttiNelloStessoOrdine", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 2);
    for (const film of [202, 201]) {
      await vota(membri[0], "rented", 1, film);
      await vota(membri[1], "rented", 2, film);
    }
    const [tardi] = await faiEntrare(roomId, 1, 2);
    expect(((await tardi.attendiTipo("stanza")).match as { movieId: number }[]).map((m) => m.movieId)).toEqual([202, 201]);
  });
});

describe("voti annullati e veti", () => {
  const conteggio = (m: { [chiave: string]: unknown }, movieId = "201") => (m.conteggi as Record<string, unknown> | undefined)?.[movieId];

  it("ilVotoAnnullatoSparisceDalServerENonAiutaUnMatch", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 3);
    await vota(membri[0], "rented", 1);
    const da = membri[1].messaggi.length;
    membri[0].invia({ tipo: "annulla", movieId: 201 });
    await membri[1].attendi((m) => m.tipo === "aggiornamento" && conteggio(m) === undefined, da);
    await vota(membri[1], "rented", 1);
    expect(haMatch(membri[1]), "il sì annullato non conta più: 1 su 3").toBe(false);

    membri[0].chiudi();
    const [ricaricato] = await faiEntrare(roomId, 1, 0);
    expect((await ricaricato.attendiTipo("stanza")).tuoi).toEqual({});
    [ricaricato, membri[1], membri[2]].forEach((m) => m.chiudi());
  });

  it("annullareToccaSoloIlProprioVotoENonUnMatchGiaScattato", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 3);
    await vota(membri[0], "rented", 1);
    let da = membri[2].messaggi.length;
    membri[2].invia({ tipo: "annulla", movieId: 201 });
    expect(conteggio(await membri[2].attendiTipo("aggiornamento", da)), "il voto altrui resta").toEqual({ votanti: 1 });

    await vota(membri[1], "rented", 2);
    da = membri[0].messaggi.length;
    membri[0].invia({ tipo: "annulla", movieId: 201 });
    expect(conteggio(await membri[0].attendiTipo("aggiornamento", da))).toEqual({ votanti: 2 });
    membri.forEach((m) => m.chiudi());
  });

  it("ilVetoRestaUnVetoDopoIlRicaricamentoEContaComeUnNo", async () => {
    const roomId = await creaStanza("unanimita");
    const membri = await faiEntrare(roomId, 2);
    await vota(membri[0], "vetoed", 1);
    await vota(membri[1], "rented", 2);
    expect(haMatch(membri[1])).toBe(false);
    expect(JSON.stringify(membri[1].messaggi), "agli altri il veto non si vede").not.toContain("vetoed");

    membri[0].chiudi();
    const [ricaricato] = await faiEntrare(roomId, 1, 0);
    expect((await ricaricato.attendiTipo("stanza")).tuoi).toEqual({ "201": "vetoed" });
    [ricaricato, membri[1]].forEach((m) => m.chiudi());
  });
});

describe("veto", () => {
  it("bloccaIlMatchAMaggioranzaFinchéNonVieneRitirato", async () => {
    const [anna, bruno, carla] = await faiEntrare(await creaStanza(), 3);
    await vota(anna, "vetoed", 1);
    await vota(bruno, "rented", 2);
    await vota(carla, "rented", 3);
    expect(haMatch(carla), "due sì su tre basterebbero").toBe(false);
    anna.invia({ tipo: "annulla", movieId: 201 });
    expect(await carla.attendiTipo("match")).toMatchObject({ movieId: 201, si: 2, membri: 3 });
  });

  it("arrivatoDopoIlMatchNonLoToglie", async () => {
    const roomId = await creaStanza();
    const [anna, bruno, carla] = await faiEntrare(roomId, 3);
    await vota(anna, "rented", 1);
    await vota(bruno, "rented", 2);
    await vota(carla, "vetoed", 3);
    carla.chiudi();
    const [rientrata] = await faiEntrare(roomId, 1, 2);
    expect((await rientrata.attendiTipo("stanza")).match).toMatchObject([{ movieId: 201 }]);
  });
});

describe("spareggio a mazzo finito", () => {
  type Spareggio = { fase: string; mancano?: number; procedibile?: boolean; film?: number[]; tua?: number | null; vincitore?: number; sorteggio?: boolean };
  const spareggio = (client: Client) => client.messaggi.filter((m) => "spareggio" in m).at(-1)?.spareggio as Spareggio | null;
  const attendiFase = (client: Client, fase: string) => vi.waitFor(() => expect(spareggio(client)?.fase).toBe(fase));
  /** Vota i due film del mazzo: 201 e poi 202. */
  function votaTutto(client: Client, ...decisioni: string[]): void {
    decisioni.forEach((decisione, i) => client.invia({ tipo: "swipe", movieId: 201 + i, decisione }));
  }

  it.each(["maggioranza", "unanimita"])("parteQuandoTuttiHannoFinitoEDaLoStessoEsitoATutti (%s)", async (mode) => {
    const [anna, bruno] = await faiEntrare(await creaStanza(mode), 2);
    votaTutto(anna, "rented", "passed");
    await vi.waitFor(() => expect(spareggio(anna)).toEqual({ fase: "attesa", mancano: 1, procedibile: false }));
    anna.invia({ tipo: "procedi" }); // Bruno è in sala: non si può saltarlo
    votaTutto(bruno, "passed", "rented");
    await vi.waitFor(() => expect(spareggio(anna)).toEqual({ fase: "scelta", mancano: 2, procedibile: false, film: [201, 202], tua: null }));

    anna.invia({ tipo: "swipe", movieId: 202, decisione: "rented" });
    anna.invia({ tipo: "scelta", movieId: 201 });
    await vi.waitFor(() => expect(spareggio(anna)).toMatchObject({ mancano: 1, tua: 201 }));
    expect(spareggio(bruno), "la scelta di Anna resta sua").toMatchObject({ mancano: 1, tua: null });
    expect(JSON.stringify(bruno.messaggi)).not.toContain("uid-membro");

    bruno.invia({ tipo: "scelta", movieId: 202 });
    await attendiFase(anna, "deciso");
    await attendiFase(bruno, "deciso");
    expect(spareggio(anna)).toEqual(spareggio(bruno));
    expect(spareggio(anna)).toMatchObject({ sorteggio: true });
    expect([201, 202]).toContain(spareggio(anna)?.vincitore);
    expect(haMatch(anna), "il sì arrivato a mazzo chiuso non conta").toBe(false);
    bruno.invia({ tipo: "scelta", movieId: 201 }); // doppio tocco
    bruno.inviaTesto("null");
    await bruno.attendiTipo("errore");
    expect(bruno.messaggi.filter((m) => m.tipo === "errore")).toHaveLength(1);
  });

  it("chiRimescolaDeveRifinireIlMazzoPrimaDelloSpareggio", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    votaTutto(anna, "passed", "vetoed");
    votaTutto(bruno, "passed", "passed");
    await attendiFase(anna, "niente");
    bruno.invia({ tipo: "rimescola" });
    await vi.waitFor(() => expect(spareggio(anna)).toMatchObject({ fase: "attesa", mancano: 1 }));
    anna.invia({ tipo: "rimescola" }); // il veto resta: le manca solo il 201
    await vi.waitFor(() => expect(spareggio(anna)).toMatchObject({ mancano: 2 }));
    anna.invia({ tipo: "swipe", movieId: 201, decisione: "rented" });
    await vi.waitFor(() => expect(spareggio(bruno)).toMatchObject({ fase: "attesa", mancano: 1 }));
    votaTutto(bruno, "passed", "passed");
    await attendiFase(bruno, "deciso");
  });

  it("seMancaSoloChiEUscitoESenzaFilmInGaraLoDice", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    bruno.chiudi();
    votaTutto(anna, "passed", "passed");
    await attendiFase(anna, "niente");
  });

  it("unSoloFilmConUnSiVinceSubito", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    votaTutto(anna, "rented", "passed");
    votaTutto(bruno, "passed", "passed");
    await attendiFase(anna, "deciso");
    expect(spareggio(anna)).toEqual({ fase: "deciso", vincitore: 201, sorteggio: false });
  });

  it("senzaSiValidiNonCeSpareggio", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    votaTutto(anna, "rented", "passed");
    votaTutto(bruno, "vetoed", "passed");
    await attendiFase(anna, "niente");
  });

  it("conUnMatchNonCeSpareggio", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    votaTutto(anna, "rented", "rented");
    votaTutto(bruno, "rented", "passed");
    await anna.attendi((m) => m.tipo === "aggiornamento" && (m.conteggi as Record<string, { votanti: number }>)["202"]?.votanti === 2);
    expect(spareggio(anna)).toBeNull();
  });

  it("chiEUscitoNonBloccaNeIlMazzoNeLaSceltaEChiRientraRitrovaLaSua", async () => {
    const roomId = await creaStanza();
    const [anna, bruno, carla] = await faiEntrare(roomId, 3);
    carla.chiudi();
    votaTutto(anna, "rented", "passed");
    votaTutto(bruno, "passed", "rented");
    await vi.waitFor(() => expect(spareggio(anna)).toEqual({ fase: "attesa", mancano: 1, procedibile: true }));
    anna.invia({ tipo: "procedi" });
    await attendiFase(bruno, "scelta");

    anna.invia({ tipo: "scelta", movieId: 201 });
    await vi.waitFor(() => expect(spareggio(anna)?.tua).toBe(201));
    anna.chiudi();
    const [annaTornata] = await faiEntrare(roomId, 1);
    expect(spareggio(annaTornata)).toMatchObject({ fase: "scelta", tua: 201 });
    bruno.invia({ tipo: "scelta", movieId: 201 });
    await vi.waitFor(() => expect(spareggio(bruno)).toMatchObject({ mancano: 1, procedibile: true }));
    bruno.invia({ tipo: "procedi" });
    await attendiFase(annaTornata, "deciso");
    expect(spareggio(annaTornata)).toEqual({ fase: "deciso", vincitore: 201, sorteggio: false });
  });
});

describe("la serata si chiude per tutti", () => {
  type Serata = { movieId: number; da: string; tua: boolean; riapribile: boolean } | null;
  const serata = (client: Client) => client.messaggi.filter((m) => "serata" in m).at(-1)?.serata as Serata;
  const attendiSerata = (client: Client, attesa: Partial<NonNullable<Serata>> | null) =>
    vi.waitFor(() => (attesa ? expect(serata(client)).toMatchObject(attesa) : expect(serata(client)).toBeNull()));

  /** Due persone con due film in programma. */
  async function dueFilmInProgramma() {
    const roomId = await creaStanza();
    const [anna, bruno] = await faiEntrare(roomId, 2);
    for (const film of [201, 202]) {
      await vota(anna, "rented", 1, film);
      await vota(bruno, "rented", 2, film);
    }
    return { roomId, anna, bruno };
  }

  it("unaConfermaArrivaATuttiEAChiSiRicollegaColNomeDiChiHaScelto", async () => {
    const { roomId, anna, bruno } = await dueFilmInProgramma();
    anna.invia({ tipo: "conferma", movieId: 202 });
    await attendiSerata(anna, { movieId: 202, da: "Membro 0", tua: true });
    await attendiSerata(bruno, { movieId: 202, da: "Membro 0", tua: false });

    bruno.chiudi();
    const [rientrato, nuovo] = await faiEntrare(roomId, 2, 1);
    expect(serata(rientrato)).toEqual({ movieId: 202, da: "Membro 0", tua: false, riapribile: true });
    expect(serata(nuovo), "chi entra dopo la vede, ma non la riapre").toEqual({ movieId: 202, da: "Membro 0", tua: false, riapribile: false });
    expect(JSON.stringify(nuovo.messaggi), "il nome sì, l'id no").not.toContain("uid-membro");
  });

  it("diDueConfermeQuasiInsiemeValeLaPrima", async () => {
    const { anna, bruno } = await dueFilmInProgramma();
    anna.invia({ tipo: "conferma", movieId: 201 });
    bruno.invia({ tipo: "conferma", movieId: 202 });
    await vi.waitFor(() => expect(bruno.messaggi.filter((m) => m.serata)).toHaveLength(2));
    const [vincente] = bruno.messaggi.filter((m) => m.serata).map((m) => m.serata as Serata);
    const { movieId, da } = vincente!;
    await attendiSerata(anna, { movieId, da });
    await attendiSerata(bruno, { movieId, da });
    expect([{ movieId: 201, da: "Membro 0" }, { movieId: 202, da: "Membro 1" }]).toContainEqual({ movieId, da });
  });

  it("riaprireValePerTuttiMaNonToccaUnaConfermaPiuRecente", async () => {
    const { anna, bruno } = await dueFilmInProgramma();
    anna.invia({ tipo: "conferma", movieId: 201 });
    await attendiSerata(bruno, { movieId: 201, da: "Membro 0" });
    bruno.invia({ tipo: "riapri", movieId: 201 });
    await attendiSerata(anna, null);
    expect(anna.messaggi.at(-1)?.riapertaDa, "si sa chi è stato").toBe("Membro 1");
    bruno.invia({ tipo: "conferma", movieId: 202 });
    await attendiSerata(anna, { movieId: 202, da: "Membro 1" });
    const da = anna.messaggi.length;
    anna.invia({ tipo: "riapri", movieId: 201 }); // un tocco vecchio
    expect((await anna.attendiTipo("aggiornamento", da)).serata).toMatchObject({ movieId: 202, da: "Membro 1" });
  });

  it("chiEntraASerataChiusaNonLaRiapre", async () => {
    const { roomId, anna, bruno } = await dueFilmInProgramma();
    anna.invia({ tipo: "conferma", movieId: 201 });
    await attendiSerata(bruno, { movieId: 201 });
    const [zoe] = await faiEntrare(roomId, 1, 5);
    zoe.invia({ tipo: "riapri", movieId: 201 });
    expect((await zoe.attendiTipo("errore")).motivo).toBe("La scelta la riapre solo chi c'era.");
    expect(serata(bruno)).toMatchObject({ movieId: 201, da: "Membro 0" });
  });

  it("dueOmonimiNonLeggonoTuttiEDueConfermatoDaTe", async () => {
    const { roomId, anna } = await dueFilmInProgramma();
    const omonimo = await collegaClient(roomId);
    omonimo.invia({ tipo: "join", uid: "uid-omonimo-0009", nome: "Membro 0" });
    await omonimo.attendiTipo("stanza");
    anna.invia({ tipo: "conferma", movieId: 201 });
    await attendiSerata(anna, { da: "Membro 0", tua: true });
    await attendiSerata(omonimo, { da: "Membro 0", tua: false });
  });

  it("siConfermaSoloUnFilmInProgrammaEASerataChiusaNonSiVota", async () => {
    const roomId = await creaStanza();
    const [anna, bruno] = await faiEntrare(roomId, 2);
    await vota(anna, "rented", 1);
    await vota(bruno, "rented", 2);
    anna.invia({ tipo: "conferma", movieId: 202 });
    expect((await anna.attendiTipo("errore")).motivo).toBe("Questo film non è in programma.");
    expect(serata(bruno)).toBeNull();

    anna.invia({ tipo: "conferma", movieId: 201 });
    await attendiSerata(bruno, { movieId: 201, da: "Membro 0" });
    bruno.invia({ tipo: "swipe", movieId: 202, decisione: "rented" });
    bruno.chiudi();
    const [rientrato] = await faiEntrare(roomId, 1, 1);
    expect((await rientrato.attendiTipo("stanza")).tuoi, "il voto a serata chiusa non conta").toEqual({ "201": "rented" });
  });

  it("siConfermaAncheIlFilmDelloSpareggio", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    await vota(anna, "rented", 1);
    await vota(anna, "passed", 1, 202);
    await vota(bruno, "passed", 2);
    await vota(bruno, "passed", 2, 202);
    await vi.waitFor(() => expect(anna.messaggi.at(-1)?.spareggio).toMatchObject({ fase: "deciso", vincitore: 201 }));
    bruno.invia({ tipo: "conferma", movieId: 201 });
    await attendiSerata(anna, { movieId: 201, da: "Membro 1" });
  });
});

describe("regole sui runoff e sui voti dopo il match", () => {
  type Spareggio = { fase: string; mancano?: number; procedibile?: boolean; film?: number[]; tua?: number | null; vincitore?: number; sorteggio?: boolean };
  const spareggio = (client: Client) =>
    client.messaggi.filter((m) => "spareggio" in m).at(-1)?.spareggio as Spareggio | null;
  const attendiFase = (client: Client, fase: string) =>
    vi.waitFor(() => expect(spareggio(client)?.fase).toBe(fase));

  it("unaSceltaNonFinalistaInSpareggioRiceveErrore", async () => {
    const [anna, bruno] = await faiEntrare(await creaStanza(), 2);
    await vota(anna, "rented", 1);
    await vota(anna, "passed", 1, 202);
    await vota(bruno, "passed", 2, 201);
    await vota(bruno, "rented", 2, 202);
    anna.invia({ tipo: "procedi" });
    await vi.waitFor(() => expect(spareggio(anna)).toEqual({ fase: "scelta", mancano: 2, procedibile: false, film: [201, 202], tua: null }));
    anna.invia({ tipo: "scelta", movieId: 999 });
    expect((await anna.attendiTipo("errore"))).toEqual({ tipo: "errore", motivo: "Questa scelta non vale per lo spareggio." });
    await vi.waitFor(() => expect(spareggio(anna)).toMatchObject({ mancano: 2, tua: null }));
    anna.chiudi();
    bruno.chiudi();
  });

  it("unSiCambiatoInNoDopoIlMatchNonBassaIlMatch", async () => {
    const roomId = await creaStanza();
    const membri = await faiEntrare(roomId, 3);
    await vota(membri[0], "rented", 1);
    await vota(membri[1], "rented", 2);
    const da = membri[0].messaggi.length;
    await vota(membri[2], "rented", 3);
    expect(await membri[0].attendiTipo("match", da)).toEqual({ tipo: "match", movieId: 201, si: 3, membri: 3 });
    const daSwipe = membri[0].messaggi.length;
    membri[0].invia({ tipo: "swipe", movieId: 201, decisione: "passed" });
    await membri[0].attendiTipo("aggiornamento", daSwipe);
    const [tardi] = await faiEntrare(roomId, 1, 3);
    expect((await tardi.attendiTipo("stanza")).match).toContainEqual({ movieId: 201, si: 3, membri: 3 });
    membri.forEach((m) => m.chiudi());
    tardi.chiudi();
  });

  it("unRimescolaNonCancellaIvotiCheGiàMatch", async () => {
    const roomId = await creaStanza("maggioranza");
    const membri = await faiEntrare(roomId, 2);
    await vota(membri[0], "rented", 1);
    await vota(membri[1], "rented", 2);
    const da = membri[0].messaggi.length;
    membri[0].invia({ tipo: "rimescola" });
    await membri[0].attendiTipo("aggiornamento", da);
    membri[0].chiudi();
    const [ricaricato] = await faiEntrare(roomId, 1, 0);
    expect((await ricaricato.attendiTipo("stanza")).tuoi).toEqual({ "201": "rented" });
    membri[1].chiudi();
    ricaricato.chiudi();
  });
});
