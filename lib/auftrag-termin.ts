// ============================================================
// SCAFFOLD OS – Einplanung eines Auftrags im Terminplan (reine Logik)
// Fünf Varianten (Farben wie im bisherigen Outlook-Kalender): fester Termin (lila), auf Abruf (orange), nur Abbau (grün),
// Umbauarbeiten (gelb, optional als Regiearbeit) und Subunternehmerleistung (türkis). Bei allen wird die Dauer in
// Stunden, Tagen oder Wochen abgefragt. Aus der Einplanung entsteht ein betrieblicher Termin an der Baustelle.
// ============================================================

export type Variante = 'fix' | 'abruf' | 'abbau' | 'umbau' | 'sub'
export type Einheit = 'stunden' | 'tage' | 'wochen'
export const VARIANTEN: readonly Variante[] = ['fix', 'abruf', 'abbau', 'umbau', 'sub']
export const EINHEITEN: readonly Einheit[] = ['stunden', 'tage', 'wochen']
export const VARIANTE_INFO: Record<Variante, { label: string; kurz: string; farbe: string; farbName: string; datum: string }> = {
  fix: { label: 'Fester Termin (Auftrag mit fixem Datum)', kurz: 'Aufbau', farbe: '#d9c2f5', farbName: 'Lila', datum: 'Termin am' },
  abruf: { label: 'Auf Abruf (ohne festes Datum)', kurz: 'Auf Abruf', farbe: '#ffc58a', farbName: 'Orange', datum: 'Voraussichtlich ab' },
  abbau: { label: 'Nur Abbau', kurz: 'Abbau', farbe: '#b9e8b0', farbName: 'Grün', datum: 'Abbau am' },
  umbau: { label: 'Umbauarbeiten', kurz: 'Umbau', farbe: '#fff08a', farbName: 'Gelb', datum: 'Umbau am' },
  sub: { label: 'Subunternehmerleistung (Lieferung, Montage, Demontage)', kurz: 'Subunternehmer', farbe: '#bfe9ec', farbName: 'Türkis', datum: 'Termin am' },
}
export const EINHEIT_TEXT: Record<Einheit, [string, string]> = { stunden: ['Stunde', 'Stunden'], tage: ['Tag', 'Tage'], wochen: ['Woche', 'Wochen'] }
export const istVariante = (v: unknown): v is Variante => typeof v === 'string' && (VARIANTEN as readonly string[]).includes(v)
export const istEinheit = (v: unknown): v is Einheit => typeof v === 'string' && (EINHEITEN as readonly string[]).includes(v)
export const farbeFuerVariante = (v: unknown): string | null => (istVariante(v) ? VARIANTE_INFO[v].farbe : null)

const DATUM = /^\d{4}-\d{2}-\d{2}$/
const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface Einplanung {
  project_id: string; variante: Variante; von: string; von_zeit: string | null
  dauer_wert: number; dauer_einheit: Einheit; regie: boolean; sub_name: string | null; notiz: string | null
}

const addTage = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/** Letzter Tag des Termins: Stunden = derselbe Tag, Tage/Wochen = Kalendertage ab dem ersten Tag (1 Tag = nur der Starttag). */
export function endeDatum(von: string, wert: number, einheit: Einheit): string {
  if (einheit === 'stunden') return von
  const tage = Math.max(1, Math.ceil(einheit === 'wochen' ? wert * 7 : wert))
  return addTage(von, tage - 1)
}
/** Endzeit bei Stunden mit Startzeit (höchstens bis 23:59), sonst null. */
export function endeZeit(vonZeit: string | null, wert: number, einheit: Einheit): string | null {
  if (einheit !== 'stunden' || !vonZeit) return null
  const [h, m] = vonZeit.split(':').map(Number)
  const min = Math.min(23 * 60 + 59, h * 60 + m + Math.round(wert * 60))
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}
export function dauerText(wert: number, einheit: Einheit): string {
  const zahl = wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  return `${zahl} ${EINHEIT_TEXT[einheit][wert === 1 ? 0 : 1]}`
}
export function terminTitel(baustelle: string, v: Variante, regie: boolean): string {
  const kurz = v === 'umbau' && regie ? 'Umbau (Regie)' : VARIANTE_INFO[v].kurz
  return `${baustelle} · ${kurz}`.slice(0, 200)
}
const text = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max)

export function pruefeEinplanung(b: Record<string, unknown>): { ok: true; wert: Einplanung } | { ok: false; fehler: string } {
  if (!UUID.test(String(b.project_id ?? ''))) return { ok: false, fehler: 'Bitte zuerst eine Baustelle wählen.' }
  if (!istVariante(b.variante)) return { ok: false, fehler: 'Bitte die Art des Auftrags wählen.' }
  const von = text(b.von, 10)
  if (!DATUM.test(von) || new Date(`${von}T00:00:00Z`).toISOString().slice(0, 10) !== von) return { ok: false, fehler: 'Bitte ein gültiges Datum eintragen.' }
  const wert = Number(String(b.dauer_wert ?? '').replace(',', '.'))
  if (!Number.isFinite(wert) || wert <= 0 || wert > 999) return { ok: false, fehler: 'Bitte die Dauer eintragen (größer als 0).' }
  if (!istEinheit(b.dauer_einheit)) return { ok: false, fehler: 'Bitte Stunden, Tage oder Wochen wählen.' }
  const zeit = text(b.von_zeit, 5)
  if (zeit && !ZEIT.test(zeit)) return { ok: false, fehler: 'Die Uhrzeit ist ungültig.' }
  return { ok: true, wert: {
    project_id: String(b.project_id), variante: b.variante, von, von_zeit: b.dauer_einheit === 'stunden' && zeit ? zeit : null,
    dauer_wert: Math.round(wert * 100) / 100, dauer_einheit: b.dauer_einheit, regie: b.variante === 'umbau' && b.regie === true,
    sub_name: b.variante === 'sub' ? text(b.sub_name, 120) || null : null, notiz: text(b.notiz, 1000) || null,
  } }
}
