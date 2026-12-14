// ============================================================
// SCAFFOLD OS – Anlage zum Angebot bei Projekten (Anfragen & Angebote)
// Eine PDF je Projekt, z. B. ein Fremdangebot eines Partners. Sie wird beim E-Mail-Versand des Angebots als zweiter Anhang
// mitgeschickt und hat keine Wirkung auf Positionen, Summen oder Abrechnung.
// Die Datei liegt im Storage-Bucket project-media unter projekt-anlagen/<projekt-id>.pdf.
// ============================================================

export const MAX_ANLAGE_BYTE = 3 * 1024 * 1024
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ANLAGE_MIGRATION = 'Die Datenbank-Erweiterung für Anlagen fehlt noch (SQL phase-projekt-anlage.sql im Supabase SQL Editor ausführen).'
export const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
export const pfadVon = (id: string) => `projekt-anlagen/${id}.pdf`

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

/**
 * Liest die Anlage eines Projekts für den Versand. Ohne Anlage (oder solange die Spalten fehlen) → anlage: null.
 * Hat das Projekt eine Anlage, die Datei lässt sich aber nicht lesen, wird NICHT gesendet (ok: false).
 */
export async function ladeProjektAnlage(projectId: string): Promise<{ ok: true; anlage: { filename: string; content: string } | null } | { ok: false; fehler: string }> {
  if (!UUID.test(projectId)) return { ok: true, anlage: null }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
  const h = { apikey: key, Authorization: `Bearer ${key}` }
  try {
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=anlage_pfad,anlage_name`, { headers: h, cache: 'no-store' })
    if (!r.ok) return { ok: true, anlage: null } // Spalten noch nicht da (SQL fehlt): wie bisher ohne Anlage
    const p = ((await r.json()) as { anlage_pfad?: string | null; anlage_name?: string | null }[])[0]
    if (!p?.anlage_pfad) return { ok: true, anlage: null }
    const f = await fetch(`${url}/storage/v1/object/project-media/${p.anlage_pfad}`, { headers: h, cache: 'no-store' })
    if (!f.ok) return { ok: false, fehler: 'Die Anlage zum Angebot konnte nicht gelesen werden. Bitte die Anlage entfernen oder neu hochladen.' }
    return { ok: true, anlage: { filename: String(p.anlage_name || 'Anlage.pdf'), content: Buffer.from(await f.arrayBuffer()).toString('base64') } }
  } catch {
    return { ok: false, fehler: 'Die Anlage zum Angebot konnte nicht gelesen werden. Bitte die Anlage entfernen oder neu hochladen.' }
  }
}
