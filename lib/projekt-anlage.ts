// ============================================================
// SCAFFOLD OS – Anlagen zum Angebot bei Projekten (Anfragen & Angebote)
// Mehrere PDFs je Projekt, z. B. Fremdangebote von Partnern. Sie werden beim E-Mail-Versand des Angebots als weitere Anhänge
// mitgeschickt und haben keine Wirkung auf Positionen, Summen oder Abrechnung.
// Die Liste steht in projects.anlagen (jsonb); die Dateien liegen im Storage-Bucket project-media unter projekt-anlagen/<projekt-id>/<anlage-id>.pdf.
// ============================================================

export const MAX_ANLAGE_BYTE = 3 * 1024 * 1024
export const MAX_ANLAGEN = 8
export const MAX_ANLAGEN_GESAMT_BYTE = 10 * 1024 * 1024
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ANLAGE_MIGRATION = 'Die Datenbank-Erweiterung für Anlagen fehlt noch (SQL phase-projekt-anlage.sql im Supabase SQL Editor ausführen).'
export const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
export const pfadVon = (projektId: string, anlageId: string) => `projekt-anlagen/${projektId}/${anlageId}.pdf`

export interface Anlage { id: string; pfad: string; name: string; groesse: number }

/** Liest die Liste aus der Datenbank robust: nur vollständige Einträge, höchstens MAX_ANLAGEN. */
export function leseAnlagen(roh: unknown): Anlage[] {
  if (!Array.isArray(roh)) return []
  return roh
    .filter((a): a is Anlage => !!a && typeof a === 'object' && typeof (a as Anlage).id === 'string' && typeof (a as Anlage).pfad === 'string' && typeof (a as Anlage).name === 'string')
    .map((a) => ({ id: a.id, pfad: a.pfad, name: a.name, groesse: Number(a.groesse) || 0 }))
    .slice(0, MAX_ANLAGEN)
}

/** Gleiche Dateinamen bekommen im Anhang ein „ (2)“, „ (3)“ …, damit der Kunde sie auseinanderhalten kann. */
export function eindeutigeNamen(namen: string[]): string[] {
  const gesehen = new Map<string, number>()
  return namen.map((n) => {
    const k = n.toLowerCase()
    const c = (gesehen.get(k) || 0) + 1
    gesehen.set(k, c)
    return c === 1 ? n : n.replace(/\.pdf$/i, '') + ` (${c}).pdf`
  })
}

/** Dateiname ohne Pfad und Sonderzeichen, immer mit .pdf am Ende. */
export function sauberDateiname(roh: unknown): string {
  const basis = String(roh ?? '').split(/[\\/]/).pop()!.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${basis || 'Anlage'}.pdf`
}

/** Prüft eine hochgeladene PDF (Base64, auch als Data-URL): echte PDF, höchstens 3 MB. */
export function pruefeAnlage(roh: unknown): { ok: true; daten: Buffer } | { ok: false; fehler: string } {
  const s = String(roh ?? '')
  const b64 = (s.includes(',') ? s.slice(s.indexOf(',') + 1) : s).replace(/\s/g, '')
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return { ok: false, fehler: 'Die Datei fehlt oder ist keine PDF.' }
  const daten = Buffer.from(b64, 'base64')
  if (daten.length > MAX_ANLAGE_BYTE) return { ok: false, fehler: 'Die Anlage ist zu groß (höchstens 3 MB). Bitte die PDF verkleinern.' }
  if (daten.subarray(0, 5).toString('latin1') !== '%PDF-') return { ok: false, fehler: 'Die Datei ist keine PDF.' }
  return { ok: true, daten }
}

const NICHT_LESBAR = 'Eine Anlage zum Angebot konnte nicht gelesen werden. Bitte die Anlagen prüfen, die betroffene entfernen oder neu hochladen.'

/**
 * Liest die Anlagen eines Projekts für den Versand. Ohne Anlagen (oder solange die Spalte fehlt) → leere Liste.
 * Lässt sich eine Datei nicht lesen, wird NICHT gesendet (ok: false).
 * ohneIds: Anlagen, die für diesen Versand abgewählt wurden (bleiben in der Anfrage gespeichert).
 */
export async function ladeProjektAnlagen(projectId: string, ohneIds: readonly string[] = []): Promise<{ ok: true; anlagen: { filename: string; content: string }[] } | { ok: false; fehler: string }> {
  if (!UUID.test(projectId)) return { ok: true, anlagen: [] }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
  const h = { apikey: key, Authorization: `Bearer ${key}` }
  try {
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=anlagen`, { headers: h, cache: 'no-store' })
    if (!r.ok) return { ok: true, anlagen: [] } // Spalte noch nicht da (SQL fehlt): wie bisher ohne Anlagen
    const liste = leseAnlagen(((await r.json()) as { anlagen?: unknown }[])[0]?.anlagen)
    const namen = eindeutigeNamen(liste.map((a) => a.name))
    const aus: { filename: string; content: string }[] = []
    for (let i = 0; i < liste.length; i++) {
      if (ohneIds.includes(liste[i].id)) continue // für diesen Versand abgewählt
      const f = await fetch(`${url}/storage/v1/object/project-media/${liste[i].pfad}`, { headers: h, cache: 'no-store' })
      if (!f.ok) return { ok: false, fehler: NICHT_LESBAR }
      aus.push({ filename: namen[i], content: Buffer.from(await f.arrayBuffer()).toString('base64') })
    }
    return { ok: true, anlagen: aus }
  } catch {
    return { ok: false, fehler: NICHT_LESBAR }
  }
}
