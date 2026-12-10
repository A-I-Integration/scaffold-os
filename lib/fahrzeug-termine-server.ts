import { importUrl as url, importHeaders as headers } from '@/lib/import-auth'

// Serverseitige Helfer für Prüftermine: aufräumen (Sperre in der Disposition und Fahrer-Aufgabe), ohne Seiteneffekte beim Import.

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } })
  if (!r.ok) throw new Error(await r.text())
  return r
}

export const TERMIN_FELDER_LEER = {
  termin_datum: null, termin_uhrzeit: null, termin_ort: null, termin_fahrer_id: null, termin_sperre_id: null, termin_fahrer_aufgabe_id: null,
}

interface TerminStand { id: string; termin_datum: string | null; termin_sperre_id: string | null; termin_fahrer_aufgabe_id: string | null }

/**
 * Entfernt Sperre und Fahrer-Aufgabe zu den Fristen (filter z. B. `id=eq.…` oder `fahrzeug_id=eq.…`).
 * Liegt der Termin schon in der Vergangenheit (`nurZukunft`), bleibt die Sperre als Historie stehen.
 * Fehlen die neuen Spalten (SQL phase-188 noch nicht eingespielt), passiert nichts.
 */
export async function terminAufraeumen(filter: string, opt: { heute?: string; felderLeeren?: boolean } = {}): Promise<void> {
  let zeilen: TerminStand[] = []
  try { zeilen = await (await rest(`fahrzeug_fristen?${filter}&select=id,termin_datum,termin_sperre_id,termin_fahrer_aufgabe_id`)).json() } catch { return }
  for (const z of zeilen) {
    if (!z.termin_datum && !z.termin_sperre_id && !z.termin_fahrer_aufgabe_id) continue
    const vergangen = !!(opt.heute && z.termin_datum && z.termin_datum < opt.heute)
    if (!vergangen) {
      if (z.termin_sperre_id) await rest(`dispo_sperren?id=eq.${z.termin_sperre_id}`, { method: 'DELETE' }).catch(() => undefined)
      if (z.termin_fahrer_aufgabe_id) await rest(`aufgaben?id=eq.${z.termin_fahrer_aufgabe_id}&erledigt=eq.false`, { method: 'DELETE' }).catch(() => undefined)
    }
    if (opt.felderLeeren) await rest(`fahrzeug_fristen?id=eq.${z.id}`, { method: 'PATCH', body: JSON.stringify(TERMIN_FELDER_LEER) }).catch(() => undefined)
  }
}
