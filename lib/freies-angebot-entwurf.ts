// ============================================================
// SCAFFOLD OS – Freies Angebot: ungespeicherter Entwurf im Browser (reine Logik, kein Browserzugriff hier)
//
// Hintergrund: Ein Angebot wurde geschrieben, die Baustelle angelegt, aber das Angebot nie gespeichert – beim Wechsel
// auf eine andere Seite war alles weg. Darum: jede Änderung landet im Browserspeicher; beim nächsten Öffnen wird der
// Entwurf angeboten; beim Speichern wird er gelöscht.
// ============================================================

export interface EntwurfStand<K, Z> { kopf: K; zeilen: Z[]; ust: string; zeit: string }

export const ENTWURF_SCHLUESSEL = 'scaffoldos.freies-angebot.entwurf.'
export const entwurfSchluessel = (id: string) => `${ENTWURF_SCHLUESSEL}${id || 'neu'}`

/** Entwurf aus dem Speicher lesen; kaputte oder fremde Daten ergeben null. */
export function leseEntwurf<K, Z>(roh: string | null | undefined): EntwurfStand<K, Z> | null {
  if (!roh) return null
  try {
    const e = JSON.parse(roh) as Partial<EntwurfStand<K, Z>>
    if (!e || typeof e !== 'object' || !e.kopf || !Array.isArray(e.zeilen) || typeof e.zeit !== 'string') return null
    return { kopf: e.kopf, zeilen: e.zeilen, ust: typeof e.ust === 'string' ? e.ust : '19', zeit: e.zeit }
  } catch { return null }
}

/** Hat der Entwurf Inhalt, der sich vom aktuellen Stand unterscheidet? Leere Entwürfe werden nicht angeboten. */
export function entwurfLohntSich<K extends Record<string, unknown>, Z extends { text: string }>(e: EntwurfStand<K, Z> | null, aktuell: { kopf: K; zeilen: Z[]; ust: string }): boolean {
  if (!e) return false
  const hatText = e.zeilen.some((z) => z.text.trim()) || Object.values(e.kopf).some((v) => typeof v === 'string' && v.trim())
  if (!hatText) return false
  return JSON.stringify({ k: e.kopf, z: e.zeilen, u: e.ust }) !== JSON.stringify({ k: aktuell.kopf, z: aktuell.zeilen, u: aktuell.ust })
}

export const entwurfText = (zeit: string) => {
  const d = new Date(zeit)
  const wann = Number.isNaN(d.getTime()) ? '' : ` vom ${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`
  return `Es gibt einen nicht gespeicherten Entwurf${wann} auf diesem Gerät.`
}
