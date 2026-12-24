import type { FiltriStanza, Modo } from "../tipi/modello";
import { GENERI_TMDB, PROVIDER_TMDB } from "./tmdb";

/** Richiesta di creazione stanza: i filtri dell'host più i titoli già visti insieme da escludere. */
export interface RichiestaStanza extends FiltriStanza {
  exclude: number[];
}

const MOOD_AMMESSI = ["leggero", "intenso", "piangere"];
const MODI_AMMESSI: readonly Modo[] = ["maggioranza", "unanimita"];
const ANNO_MINIMO = 1900;
const ANNO_MASSIMO = 2100;
/** Senza una scelta dell'host: dal 2000 a oggi, come mostra il riepilogo in frontend/index.html. */
const ANNO_PREDEFINITO = 2000;
const MAX_ESCLUSI = 500;

export type EsitoRichiesta = { ok: true; valore: RichiestaStanza } | { ok: false; motivo: string };

/**
 * Controlla il corpo di `POST /cinequorum/api/rooms`. Accetta solo i valori previsti: generi e servizi
 * dalla lista del frontend, anni in un intervallo sensato, modo di match noto.
 * @param corpo il JSON ricevuto, non ancora fidato
 * @returns i filtri puliti, o il motivo del rifiuto
 */
export function leggiRichiesta(corpo: unknown): EsitoRichiesta {
  if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) {
    return { ok: false, motivo: "Il corpo della richiesta deve essere un oggetto JSON." };
  }
  const dati = corpo as Record<string, unknown>;

  const generi = lista(dati.genres, 5, (valore) => typeof valore === "string" && Object.hasOwn(GENERI_TMDB, valore)) as string[] | null;
  const servizi = lista(dati.providers, Object.keys(PROVIDER_TMDB).length, (valore) => typeof valore === "string" && Object.hasOwn(PROVIDER_TMDB, valore)) as string[] | null;
  const esclusi = lista(dati.exclude ?? [], MAX_ESCLUSI, (valore) => Number.isSafeInteger(valore) && (valore as number) > 0) as number[] | null;
  if (!generi || !servizi || !esclusi) {
    return { ok: false, motivo: "Generi, servizi o titoli esclusi non validi." };
  }

  const { yearFrom = ANNO_PREDEFINITO, yearTo = new Date().getFullYear(), mode, mood } = dati;
  if (!anno(yearFrom) || !anno(yearTo)) {
    return { ok: false, motivo: `Anni non validi: servono interi tra ${ANNO_MINIMO} e ${ANNO_MASSIMO}.` };
  }
  if (yearFrom > yearTo) {
    return { ok: false, motivo: "Anni non validi: «da» non può essere dopo «a»." };
  }
  if (typeof mode !== "string" || !MODI_AMMESSI.includes(mode as Modo)) {
    return { ok: false, motivo: "mode dev'essere 'maggioranza' o 'unanimita'." };
  }
  if (mood !== undefined && mood !== null && (typeof mood !== "string" || !MOOD_AMMESSI.includes(mood))) {
    return { ok: false, motivo: "mood non valido." };
  }

  return {
    ok: true,
    valore: {
      genres: [...new Set(generi)],
      providers: [...new Set(servizi)],
      yearFrom,
      yearTo,
      mode: mode as Modo,
      mood: (mood as string | null | undefined) ?? null,
      exclude: [...new Set(esclusi)],
    },
  };
}

/** Un array di valori tutti validi e in numero ammesso, oppure null. */
function lista(valore: unknown, massimo: number, valido: (elemento: unknown) => boolean): unknown[] | null {
  if (!Array.isArray(valore) || valore.length > massimo) return null;
  return valore.every(valido) ? valore : null;
}

/** Un anno nell'intervallo ammesso. */
function anno(valore: unknown): valore is number {
  return Number.isSafeInteger(valore) && (valore as number) >= ANNO_MINIMO && (valore as number) <= ANNO_MASSIMO;
}
