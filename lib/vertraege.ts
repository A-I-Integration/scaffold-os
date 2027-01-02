// ============================================================
// SCAFFOLD OS – Vertragsverwaltung: reine Logik (Prüfung, Fristen, automatische Verlängerung)
// Tabellen: SQL phase-249. Mitarbeiterverträge sieht und ändert nur der Administrator.
// ============================================================

export const VERTRAG_ARTEN = [
  { id: 'kunde', label: 'Kundenvertrag' },
  { id: 'lieferant', label: 'Lieferant / Dienstleister' },
  { id: 'nachunternehmer', label: 'Nachunternehmer' },
  { id: 'mitarbeiter', label: 'Mitarbeiter' },
] as const
export type VertragArt = (typeof VERTRAG_ARTEN)[number]['id']

export const VERTRAG_STATI = [
  { id: 'aktiv', label: 'Aktiv' },
  { id: 'gekuendigt', label: 'Gekündigt' },
  { id: 'beendet', label: 'Beendet' },
] as const
export type VertragStatus = (typeof VERTRAG_STATI)[number]['id']

export const artLabel = (id: string) => VERTRAG_ARTEN.find((a) => a.id === id)?.label ?? id
export const statusLabel = (id: string) => VERTRAG_STATI.find((s) => s.id === id)?.label ?? id
export const istArt = (v: unknown): v is VertragArt => VERTRAG_ARTEN.some((a) => a.id === v)
export const istStatus = (v: unknown): v is VertragStatus => VERTRAG_STATI.some((s) => s.id === v)
export const vertragNummer = (nr: number) => `V-${String(nr).padStart(4, '0')}`

/** Mitarbeiterverträge nur für den Administrator, alle anderen Arten auch für die Disposition. */
export const darfArt = (rolle: string, art: string): boolean => (art === 'mitarbeiter' ? rolle === 'admin' : rolle === 'admin' || rolle === 'disponent')

export const istUuid = (s: unknown): s is string =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

export const istDatum = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T12:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// ─── Datumsrechnung ───

export function plusTage(iso: string, tage: number): string {
  const [j, m, t] = iso.split('-').map(Number)
  return new Date(Date.UTC(j, m - 1, t + tage, 12)).toISOString().slice(0, 10)
}

export function tageBis(ziel: string, heute: string): number {
  return Math.round((new Date(ziel + 'T12:00:00Z').getTime() - new Date(heute + 'T12:00:00Z').getTime()) / 86400000)
}

/** Monate addieren; ist der Zieltag im Zielmonat nicht vorhanden (31. → Februar), gilt der letzte Tag des Monats. */
export function plusMonate(iso: string, monate: number): string {
  const [j, m, t] = iso.split('-').map(Number)
  const gesamt = j * 12 + (m - 1) + monate
  const nj = Math.floor(gesamt / 12), nm = gesamt % 12
  const letzter = new Date(Date.UTC(nj, nm + 1, 0, 12)).getUTCDate()
  return new Date(Date.UTC(nj, nm, Math.min(t, letzter), 12)).toISOString().slice(0, 10)
}

export interface VertragFristen {
  ende: string | null
  verlaengerung_monate: number | null
  kuendigungsfrist_tage: number | null
  status: string
}

/**
 * Das aktuell laufende Vertragsende. Ohne automatische Verlängerung das eingetragene Ende; mit Verlängerung
 * wird das Ende um je eine Laufzeit weitergeschoben, bis es nicht mehr in der Vergangenheit liegt.
 * Der Anker bleibt das ursprüngliche Ende (kein Abdriften bei Monatsenden).
 */
export function aktuellesEnde(v: Pick<VertragFristen, 'ende' | 'verlaengerung_monate'>, heute: string): string | null {
  if (!v.ende) return null
  if (!v.verlaengerung_monate || v.ende >= heute) return v.ende
  for (let n = 1; n <= 1200; n++) {
    const kandidat = plusMonate(v.ende, n * v.verlaengerung_monate)
    if (kandidat >= heute) return kandidat
  }
  return null
}

/** Letzter Tag für die Kündigung zum aktuellen Ende (ohne Angabe: das Ende selbst). */
export function kuendigungBis(v: VertragFristen, heute: string): string | null {
  const ende = aktuellesEnde(v, heute)
  if (!ende) return null
  return plusTage(ende, -(v.kuendigungsfrist_tage ?? 0))
}

export type FristStand = 'inaktiv' | 'unbefristet' | 'abgelaufen' | 'frist_vorbei' | 'dringend' | 'bald' | 'ok'
export const BALD_TAGE = 90
export const DRINGEND_TAGE = 30

export function fristStand(v: VertragFristen, heute: string): FristStand {
  if (v.status !== 'aktiv') return 'inaktiv'
  if (!v.ende) return 'unbefristet'
  if (v.ende < heute && !v.verlaengerung_monate) return 'abgelaufen'
  const kb = kuendigungBis(v, heute)
  if (!kb) return 'unbefristet'
  const tage = tageBis(kb, heute)
  if (tage < 0) return 'frist_vorbei'
  if (tage <= DRINGEND_TAGE) return 'dringend'
  if (tage <= BALD_TAGE) return 'bald'
  return 'ok'
}

export const STAND_TEXT: Record<FristStand, string> = {
  inaktiv: '', unbefristet: 'Unbefristet', abgelaufen: 'Abgelaufen',
  frist_vorbei: 'Kündigungsfrist verstrichen: Vertrag verlängert sich', dringend: 'Kündigung bald fällig', bald: 'Kündigung in den nächsten 90 Tagen', ok: 'Läuft',
}

/** Reihenfolge in der Liste: dringendes zuerst, Inaktive zuletzt; innerhalb davon nach Kündigungstermin. */
const RANG: Record<FristStand, number> = { dringend: 0, abgelaufen: 1, frist_vorbei: 2, bald: 3, ok: 4, unbefristet: 5, inaktiv: 6 }
export function sortiereVertraege<T extends VertragFristen>(liste: T[], heute: string): T[] {
  return [...liste].sort((a, b) => {
    const ra = RANG[fristStand(a, heute)], rb = RANG[fristStand(b, heute)]
    if (ra !== rb) return ra - rb
    return (kuendigungBis(a, heute) ?? '9999').localeCompare(kuendigungBis(b, heute) ?? '9999')
  })
}

// ─── Eingabeprüfung ───

export interface VertragEingabe {
  art?: VertragArt
  titel?: string
  partner_text?: string | null
  kunde_id?: string | null
  nachunternehmer_id?: string | null
  mitarbeiter_id?: string | null
  beginn?: string | null
  ende?: string | null
  kuendigungsfrist_tage?: number | null
  verlaengerung_monate?: number | null
  wert_eur?: number | null
  notiz?: string | null
  status?: VertragStatus
  gekuendigt_am?: string | null
}

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

function zahl(v: unknown, min: number, max: number, ganz: boolean): number | null | undefined {
  if (v === undefined) return undefined
  if (v === null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n) || n < min || n > max || (ganz && !Number.isInteger(n))) return undefined
  return ganz ? n : Math.round(n * 100) / 100
}

export type Pruefung = { ok: true; werte: VertragEingabe } | { ok: false; fehler: string }

/** neu = Anlegen (Art, Titel und Partner sind Pflicht); sonst Änderung (nur übergebene Felder). */
export function pruefeVertrag(body: Record<string, unknown>, neu: boolean): Pruefung {
  const w: VertragEingabe = {}
  if (neu || body.art !== undefined) {
    if (!istArt(body.art)) return { ok: false, fehler: 'Bitte eine Vertragsart wählen.' }
    w.art = body.art
  }
  if (neu || body.titel !== undefined) {
    const t = text(body.titel, 150)
    if (!t || t.length < 3) return { ok: false, fehler: 'Bitte einen Titel mit mindestens 3 Zeichen eingeben.' }
    w.titel = t
  }
  for (const f of ['kunde_id', 'nachunternehmer_id', 'mitarbeiter_id'] as const) {
    if (body[f] === undefined) continue
    if (body[f] === null || body[f] === '') { w[f] = null; continue }
    if (!istUuid(body[f])) return { ok: false, fehler: 'Ungültige Verknüpfung.' }
    w[f] = body[f] as string
  }
  if (body.partner_text !== undefined) w.partner_text = text(body.partner_text, 150)
  for (const f of ['beginn', 'ende', 'gekuendigt_am'] as const) {
    if (body[f] === undefined) continue
    if (body[f] === null || body[f] === '') { w[f] = null; continue }
    if (!istDatum(body[f])) return { ok: false, fehler: `Ungültiges Datum (${f === 'beginn' ? 'Beginn' : f === 'ende' ? 'Ende' : 'Kündigungsdatum'}).` }
    w[f] = body[f] as string
  }
  if (w.beginn && w.ende && w.ende < w.beginn) return { ok: false, fehler: 'Das Ende liegt vor dem Beginn.' }
  const frist = zahl(body.kuendigungsfrist_tage, 0, 3650, true)
  if (body.kuendigungsfrist_tage !== undefined) { if (frist === undefined) return { ok: false, fehler: 'Kündigungsfrist: ganze Tage von 0 bis 3650.' }; w.kuendigungsfrist_tage = frist }
  const verl = zahl(body.verlaengerung_monate, 1, 120, true)
  if (body.verlaengerung_monate !== undefined) { if (verl === undefined) return { ok: false, fehler: 'Verlängerung: ganze Monate von 1 bis 120.' }; w.verlaengerung_monate = verl }
  const wert = zahl(body.wert_eur, 0, 1_000_000_000, false)
  if (body.wert_eur !== undefined) { if (wert === undefined) return { ok: false, fehler: 'Vertragswert: Betrag von 0 bis 1.000.000.000 Euro.' }; w.wert_eur = wert }
  if (body.notiz !== undefined) w.notiz = text(body.notiz, 2000)
  if (body.status !== undefined) {
    if (!istStatus(body.status)) return { ok: false, fehler: 'Ungültiger Status.' }
    w.status = body.status
  }
  if (neu) {
    const art = w.art as VertragArt
    const partnerOk = art === 'kunde' ? !!w.kunde_id : art === 'nachunternehmer' ? !!w.nachunternehmer_id : art === 'mitarbeiter' ? !!w.mitarbeiter_id : !!w.partner_text
    if (!partnerOk) return { ok: false, fehler: art === 'lieferant' ? 'Bitte den Vertragspartner eintragen.' : 'Bitte den Vertragspartner auswählen.' }
    // nur die zur Art passende Verknüpfung behalten
    if (art !== 'kunde') w.kunde_id = null
    if (art !== 'nachunternehmer') w.nachunternehmer_id = null
    if (art !== 'mitarbeiter') w.mitarbeiter_id = null
  }
  if (!neu && Object.keys(w).length === 0) return { ok: false, fehler: 'Keine Änderung übergeben.' }
  return { ok: true, werte: w }
}

/** Titel der automatischen Aufgabe; mit Kündigungsdatum, damit nach einer Verlängerung ein neuer Zyklus beginnt. */
export function aufgabeTitel(titel: string, kuendigungBisIso: string): string {
  const [j, m, t] = kuendigungBisIso.split('-')
  return `Vertrag prüfen oder kündigen: ${titel} (Kündigung bis ${t}.${m}.${j})`
}
