// ============================================================
// SCAFFOLD OS – Objektart der Anfrage bzw. Baustelle (reine Logik, ohne Datenbank)
// Gespeichert in projects.data.objektart (Schlüssel aus OBJEKTARTEN). Feste Liste; leer = nicht angegeben.
// ============================================================
export const OBJEKTARTEN = ['wohnbau', 'gewerbe', 'industrie', 'oeffentlich', 'sonstiges'] as const
export type Objektart = (typeof OBJEKTARTEN)[number]

export const OBJEKTART_LABEL: Record<Objektart, string> = {
  wohnbau: 'Wohnbau',
  gewerbe: 'Gewerbe',
  industrie: 'Industrie',
  oeffentlich: 'Öffentlich',
  sonstiges: 'Sonstiges',
}

export const istObjektart = (v: unknown): v is Objektart => typeof v === 'string' && (OBJEKTARTEN as readonly string[]).includes(v)

/** Objektart aus project.data; unbekannte Werte ergeben null */
export function objektartAusData(data: unknown): Objektart | null {
  const v = (data as { objektart?: unknown } | null | undefined)?.objektart
  return istObjektart(v) ? v : null
}

/** Anzeigetext; leer, wenn nichts gesetzt */
export const objektartText = (v: unknown): string => (istObjektart(v) ? OBJEKTART_LABEL[v] : '')

/** Prüft die Eingabe: leer = entfernen (null) */
export function pruefeObjektart(v: unknown): { ok: true; wert: Objektart | null } | { ok: false; fehler: string } {
  if (v === null || v === undefined || String(v).trim() === '') return { ok: true, wert: null }
  return istObjektart(v) ? { ok: true, wert: v } : { ok: false, fehler: 'Unbekannte Objektart.' }
}
