// ============================================================
// SCAFFOLD OS – Rechnung anlegen mit Abrechnungsfreigabe (Faktura F6, Browser)
// Drop-in für fetch('/api/invoices', { method: 'POST', … }): meldet der Server eine Abweichung in der Abrechnung (409, ABRECHNUNG_ABWEICHUNG),
// wird sie mit Begründung abgefragt und die Anfrage mit der Begründung wiederholt. Ohne Begründung bleibt es beim Fehler – nichts wird still angelegt.
// ============================================================

import { MIN_GRUND_LAENGE } from '@/lib/abrechnung-pruefung'
import { fetchMitSchluessel } from '@/lib/idempotenz-client'

/** Optional: eigene Abfrage der Begründung (z. B. Eingabefeld im Dialog). Liefert den Text oder null bei Abbruch. Ohne Angabe: Browser-Prompt. */
export type BegruendungFrage = (meldung: string) => Promise<string | null>

export async function fetchRechnungAnlegen(input: string, init: RequestInit, frage?: BegruendungFrage): Promise<Response> {
  // Mit Idempotency-Key: ein erneuter Klick nach Netzwerkfehler legt die Rechnung/Gutschrift nicht doppelt an
  const res = await fetchMitSchluessel(input, init, 'rechnung')
  if (res.status !== 409) return res
  let json: { code?: string; error?: string } | null = null
  try { json = await res.clone().json() } catch { return res }
  if (json?.code !== 'ABRECHNUNG_ABWEICHUNG') return res
  const grund = frage
    ? await frage(json.error || 'Abweichung in der Abrechnung.')
    : typeof window !== 'undefined'
      ? window.prompt(`${json.error}\n\nBegründung für die Freigabe (mind. ${MIN_GRUND_LAENGE} Zeichen) – Abbrechen, um die Rechnung nicht anzulegen:`)
      : null
  if (!grund || grund.trim().length < MIN_GRUND_LAENGE) return res
  let body: Record<string, unknown> = {}
  try { body = JSON.parse(String(init.body || '{}')) } catch { return res }
  return fetchMitSchluessel(input, { ...init, body: JSON.stringify({ ...body, abrechnung_grund: grund.trim() }) }, 'rechnung')
}
