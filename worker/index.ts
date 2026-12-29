import type { FilmTmdb } from "../tipi/modello";
import { leggiRichiesta } from "./filtri";
import { ErroreTmdb, cercaMazzo } from "./tmdb";

export { Room } from "./room";

const LIMITE_CORPO = 4096;
const RE_ID_STANZA = /^[0-9a-f]{64}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, origin, search } = new URL(request.url);

    // i browser dichiarano da quale sito parte la richiesta: gli altri siti non creano stanze né aprono WebSocket qui
    const provenienza = request.headers.get("origin");
    if (provenienza && provenienza !== origin) return json({ errore: "Origine non ammessa." }, 403);

    if (request.method === "POST" && pathname === "/cinequorum/api/rooms") return creaStanza(request, env);

    const stanza = pathname.match(/^\/cinequorum\/api\/rooms\/([^/]+)\/ws$/);
    if (request.method === "GET" && stanza && RE_ID_STANZA.test(stanza[1])) {
      const idStanza = idStanzaValido(env, stanza[1]);
      if (idStanza) return env.ROOM.get(idStanza).fetch(request);
      return json({ errore: "Stanza non trovata." }, 404);
    }

    // l'app ha una pagina sola: un indirizzo sbagliato sotto /cinequorum/ ci riporta, con l'eventuale ?stanza=
    const pagina = request.method === "GET" && request.headers.get("accept")?.includes("text/html");
    if (pagina && pathname.startsWith("/cinequorum/") && pathname !== "/cinequorum/" && !pathname.startsWith("/cinequorum/api/")) {
      return Response.redirect(`${origin}/cinequorum/${search}`, 302);
    }
    return json({ errore: "Non trovato." }, 404);
  },
} satisfies ExportedHandler<Env>;

/**
 * `POST /cinequorum/api/rooms`: valida i filtri, genera il mazzo da TMDB una sola volta e lo salva in una
 * nuova stanza (Durable Object). Il token TMDB resta nel Worker: la risposta non lo contiene mai.
 */
async function creaStanza(request: Request, env: Env): Promise<Response> {
  const ip = request.headers.get("cf-connecting-ip") ?? "sconosciuto";
  const { success } = await env.CREATE_ROOM_LIMITER.limit({ key: ip });
  if (!success) return json({ errore: "Troppe stanze create da questa rete: riprova tra un minuto." }, 429);

  if (Number(request.headers.get("content-length") ?? 0) > LIMITE_CORPO) {
    return json({ errore: "Richiesta troppo grande." }, 413);
  }
  // il content-length manca nelle richieste chunked: si ricontrolla sul testo letto
  const testo = await request.text();
  if (testo.length > LIMITE_CORPO) return json({ errore: "Richiesta troppo grande." }, 413);
  let corpo: unknown;
  try {
    corpo = JSON.parse(testo);
  } catch {
    return json({ errore: "Il corpo deve essere JSON." }, 400);
  }
  const esito = leggiRichiesta(corpo);
  if (!esito.ok) return json({ errore: esito.motivo }, 400);
  const { exclude, ...filtri } = esito.valore;

  let mazzo: FilmTmdb[];
  try {
    mazzo = await cercaMazzo(filtri, exclude, env.TMDB_READ_TOKEN, env.TMDB_BASE_URL);
  } catch (errore) {
    if (!(errore instanceof ErroreTmdb)) throw errore;
    console.error(errore.message); // nei log si distingue un token sbagliato (401) da TMDB fermo
    if (errore.stato === 401) return json({ errore: "TMDB rifiuta il token: controlla TMDB_READ_TOKEN (vedi SETUP.md)." }, 502);
    return json({ errore: "TMDB non risponde, riprova tra poco." }, 502);
  }
  if (mazzo.length === 0) return json({ errore: "Nessun titolo TMDB corrisponde a questi filtri." }, 422);

  const id = env.ROOM.newUniqueId();
  await env.ROOM.get(id).inizializza({ mode: filtri.mode, filtri, mazzo });
  return json({ roomId: id.toString(), deckSize: mazzo.length }, 201);
}

/** L'id del Durable Object se appartiene a questo namespace, altrimenti null. */
function idStanzaValido(env: Env, idStanza: string): DurableObjectId | null {
  try {
    return env.ROOM.idFromString(idStanza);
  } catch {
    return null;
  }
}

function json(corpo: unknown, stato: number): Response {
  return new Response(JSON.stringify(corpo), { status: stato, headers: { "content-type": "application/json; charset=utf-8" } });
}
