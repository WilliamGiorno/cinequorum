import type { FiltriStanza, Modo } from "../tipi/modello";
import { GENERI_TMDB } from "./tmdb";

/** Richiesta di creazione stanza: i filtri dell'host più i titoli già visti insieme da escludere. */
export interface RichiestaStanza extends FiltriStanza {
  exclude: number[];
}

const PROVIDER_AMMESSI = ["Netflix", "Prime Video", "Disney+", "NOW"];
const MOOD_AMMESSI = ["leggero", "intenso", "piangere"];
const MODI_AMMESSI: readonly Modo[] = ["maggioranza", "unanimita"];
const ANNO_MINIMO = 1900;
const ANNO_MASSIMO = 2100;
const MAX_ESCLUSI = 500;

export type EsitoRichiesta = { ok: true; valore: RichiestaStanza } | { ok: false; motivo: string };

/**
 * Controlla il corpo di `POST /api/rooms`. Accetta solo i valori previsti: generi e servizi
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
  const servizi = lista(dati.providers, PROVIDER_AMMESSI.length, (valore) => PROVIDER_AMMESSI.includes(valore as string)) as string[] | null;
  const esclusi = lista(dati.exclude ?? [], MAX_ESCLUSI, (valore) => Number.isSafeInteger(valore) && (valore as number) > 0) as number[] | null;
  if (!generi || !servizi || !esclusi) {
    return { ok: false, motivo: "Generi, servizi o titoli esclusi non validi." };
  }

  const { yearFrom, yearTo, mode, mood } = dati;
  if (!anno(yearFrom) || !anno(yearTo) || yearFrom > yearTo) {
    return { ok: false, motivo: `Anni non validi: servono interi tra ${ANNO_MINIMO} e ${ANNO_MASSIMO}, dal più vecchio al più recente.` };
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
