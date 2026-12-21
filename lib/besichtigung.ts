// Besichtigungsprotokoll an der Anfrage: Termin vor Ort mit Maßen, Hinweisen und Fotos.
// Gespeichert in projects.data.besichtigungen (Liste, neueste zuerst). Fotos liegen im Speicher, hier nur Verweise (wie bei Nachträgen).

export const BESICHTIGUNG_MAX_PROTOKOLLE = 20
export const BESICHTIGUNG_MAX_MASSE = 40
export const BESICHTIGUNG_MAX_FOTOS = 20

export const MASS_EINHEITEN = ['m', 'cm', 'mm', 'm²', 'Stk'] as const

export interface BesichtigungMass { bezeichnung: string; wert: string; einheit: string }
export interface BesichtigungFoto { url: string; file_name: string; text: string }
export interface Besichtigung {
  id: string
  datum: string // YYYY-MM-DD
  ort: string
  anwesende: string
  masse: BesichtigungMass[]
  hinweise: string
  fotos: BesichtigungFoto[]
  von: string
  am: string // ISO-Zeitpunkt der letzten Speicherung
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '')
const UUID = /^[0-9a-f-]{36}$/i
const DATUM = /^\d{4}-\d{2}-\d{2}$/

/** Fotos dürfen nur auf unseren eigenen Speicher (Bucket project-media) zeigen. */
export function istFotoUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https:\/\/[^/\s]+\/storage\/v1\/object\/public\/project-media\/projects\/[^\s?#]+$/.test(url)
}

/** Prüft die Eingabe und baut das Protokoll. `von`/`am` kommen vom Server. */
export function baueBesichtigung(eingabe: unknown, von: string, am: string, neueId: string): { ok: true; wert: Besichtigung } | { ok: false; fehler: string } {
  if (!eingabe || typeof eingabe !== 'object') return { ok: false, fehler: 'Ungültige Eingabe.' }
  const e = eingabe as Record<string, unknown>
  const datum = text(e.datum, 10)
  if (!DATUM.test(datum) || Number.isNaN(Date.parse(datum))) return { ok: false, fehler: 'Bitte das Datum der Besichtigung angeben.' }
  const id = typeof e.id === 'string' && UUID.test(e.id) ? e.id : neueId
  const masse = (Array.isArray(e.masse) ? e.masse : [])
    .map((m) => ({ bezeichnung: text((m as Record<string, unknown>)?.bezeichnung, 80), wert: text((m as Record<string, unknown>)?.wert, 20), einheit: text((m as Record<string, unknown>)?.einheit, 10) }))
    .filter((m) => m.bezeichnung || m.wert)
  if (masse.length > BESICHTIGUNG_MAX_MASSE) return { ok: false, fehler: `Höchstens ${BESICHTIGUNG_MAX_MASSE} Maße je Protokoll.` }
  const fotosRoh = Array.isArray(e.fotos) ? e.fotos : []
  if (fotosRoh.length > BESICHTIGUNG_MAX_FOTOS) return { ok: false, fehler: `Höchstens ${BESICHTIGUNG_MAX_FOTOS} Fotos je Protokoll.` }
  const fotos: BesichtigungFoto[] = []
  for (const f of fotosRoh) {
    const o = f as Record<string, unknown>
    if (!istFotoUrl(o?.url)) return { ok: false, fehler: 'Ein Foto hat keine gültige Adresse.' }
    fotos.push({ url: o.url, file_name: text(o.file_name, 120) || 'Foto', text: text(o.text, 200) })
  }
  const wert: Besichtigung = { id, datum, ort: text(e.ort, 200), anwesende: text(e.anwesende, 300), masse, hinweise: text(e.hinweise, 4000), fotos, von: von.trim().slice(0, 80), am }
  if (!wert.ort && !wert.anwesende && !wert.hinweise && !masse.length && !fotos.length) return { ok: false, fehler: 'Das Protokoll ist leer. Bitte mindestens Ort, Maße, Hinweise oder ein Foto eintragen.' }
  return { ok: true, wert }
}

/** Liest die Protokolle aus project.data, neueste zuerst; Unbrauchbares wird ignoriert. */
export function besichtigungenAusData(data: unknown): Besichtigung[] {
  const liste = (data as { besichtigungen?: unknown } | null | undefined)?.besichtigungen
  if (!Array.isArray(liste)) return []
  const aus: Besichtigung[] = []
  for (const b of liste) {
    const r = baueBesichtigung(b, typeof (b as Record<string, unknown>)?.von === 'string' ? String((b as Record<string, unknown>).von) : '', typeof (b as Record<string, unknown>)?.am === 'string' ? String((b as Record<string, unknown>).am) : '', '')
    if (r.ok && UUID.test(r.wert.id)) aus.push(r.wert)
  }
  return aus.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : a.am < b.am ? 1 : -1))
}

/** Neues oder geändertes Protokoll in die Liste einfügen (gleiche id ersetzt). */
export function setzeBesichtigung(liste: Besichtigung[], neu: Besichtigung): Besichtigung[] {
  const rest = liste.filter((b) => b.id !== neu.id)
  return [neu, ...rest].slice(0, BESICHTIGUNG_MAX_PROTOKOLLE)
}

export const entferneBesichtigung = (liste: Besichtigung[], id: string): Besichtigung[] => liste.filter((b) => b.id !== id)

export function datumDe(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('de-DE')
}

/** Kurzzeile für Liste: „21.12.2026 · Ort · 3 Maße · 4 Fotos“. */
export function besichtigungKurz(b: Besichtigung): string {
  return [datumDe(b.datum), b.ort, b.masse.length ? `${b.masse.length} ${b.masse.length === 1 ? 'Maß' : 'Maße'}` : '', b.fotos.length ? `${b.fotos.length} ${b.fotos.length === 1 ? 'Foto' : 'Fotos'}` : ''].filter(Boolean).join(' · ')
}
