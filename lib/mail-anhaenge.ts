// Freie Dateianhänge an einer Kunden-Mail (beliebige Dateiformate).
// Gemeinsame Prüfung für Dialog (Browser) und Server. Nur ausführbare/aktive Dateitypen sind gesperrt.
// Grenze bewusst klein gehalten: die Dateien gehen als Base64 im Anfragetext an den Server (Plattform-Grenze für Anfragen ca. 4,5 MB).

export const MAX_FREIE_ANHAENGE = 10
export const MAX_FREIE_ANHANG_BYTES = 3 * 1024 * 1024
export const GESPERRTE_ENDUNGEN = [
  'exe', 'bat', 'cmd', 'com', 'scr', 'pif', 'msi', 'dll', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'ps1', 'sh', 'jar', 'lnk', 'reg', 'hta', 'html', 'htm', 'svg',
]

export function anhangName(name: string): string {
  const roh = String(name || '').replace(/^.*[\\/]/, '').trim()
  return roh.replace(/[^\w.\- äöüÄÖÜß]/g, '_').replace(/^\.+/, '').slice(0, 100) || 'Datei'
}

export function endungVon(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}

export type FreierAnhang = { name: string; content: string }

/** Prüft Name, Typ, Anzahl und Gesamtgröße (Rohgröße der Dateien). Liefert Fehlertext oder null. */
export function pruefeFreieAnhaenge(liste: { name: string; bytes: number }[]): string | null {
  if (liste.length > MAX_FREIE_ANHAENGE) return `Es sind höchstens ${MAX_FREIE_ANHAENGE} Anhänge möglich.`
  let summe = 0
  for (const d of liste) {
    const n = anhangName(d.name)
    if (GESPERRTE_ENDUNGEN.includes(endungVon(n))) return `„${n}“ kann nicht angehängt werden (Dateityp aus Sicherheitsgründen gesperrt).`
    if (!(d.bytes > 0)) return `„${n}“ ist leer.`
    summe += d.bytes
  }
  if (summe > MAX_FREIE_ANHANG_BYTES) return `Die Anhänge sind zusammen zu groß (höchstens ${MAX_FREIE_ANHANG_BYTES / 1024 / 1024} MB).`
  return null
}

/** Server: Rohgröße aus der Base64-Länge schätzen und prüfen; liefert bereinigte Anhänge oder einen Fehler. */
export function freieAnhaengeAusBody(roh: unknown): { ok: true; anhaenge: { filename: string; content: string }[] } | { ok: false; fehler: string } {
  if (roh == null) return { ok: true, anhaenge: [] }
  if (!Array.isArray(roh)) return { ok: false, fehler: 'Anhänge ungültig.' }
  const liste: { filename: string; content: string }[] = []
  const pruef: { name: string; bytes: number }[] = []
  for (const a of roh.slice(0, MAX_FREIE_ANHAENGE + 1)) {
    const name = anhangName(String((a as { name?: unknown })?.name || ''))
    const inhalt = String((a as { content?: unknown })?.content || '').replace(/\s+/g, '')
    if (!inhalt || !/^[A-Za-z0-9+/]+={0,2}$/.test(inhalt)) return { ok: false, fehler: `„${name}“ konnte nicht gelesen werden.` }
    const pad = inhalt.endsWith('==') ? 2 : inhalt.endsWith('=') ? 1 : 0
    pruef.push({ name, bytes: Math.floor((inhalt.length * 3) / 4) - pad })
    liste.push({ filename: name, content: inhalt })
  }
  const fehler = pruefeFreieAnhaenge(pruef)
  return fehler ? { ok: false, fehler } : { ok: true, anhaenge: liste }
}
