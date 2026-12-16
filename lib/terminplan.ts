// ============================================================
// SCAFFOLD OS – Terminplan (Kalender): Regeln ohne Datenbank
//
// Wer sieht was:
//  • Admin und Disposition sehen alle Termine und pflegen betriebliche Termine.
//  • Jeder darf zu eigenen Terminen andere Personen einladen; eingeladene sehen den Termin bei sich.
//  • Alle anderen sehen nur Termine, die sie selbst angelegt haben oder zu denen sie als Teilnehmer eingetragen sind.
//  • Jeder darf eigene (persönliche) Termine eintragen; betriebliche Termine nur Admin und Disposition.
//  • Ändern und Löschen: wer den Termin angelegt hat, sowie Admin und Disposition.
// ============================================================

import { projektGruppe } from '@/lib/projekt-phasen'

export type TerminArt = 'persoenlich' | 'betrieblich'
export type Antwort = 'zugesagt' | 'vorbehalt' | 'abgesagt' | 'andere_zeit'
export const ANTWORTEN: readonly Antwort[] = ['zugesagt', 'vorbehalt', 'abgesagt', 'andere_zeit']
export const ANTWORT_TEXT: Record<Antwort, string> = { zugesagt: 'Zugesagt', vorbehalt: 'Vielleicht', abgesagt: 'Abgesagt', andere_zeit: 'Andere Zeit vorgeschlagen' }
export const istAntwort = (a: unknown): a is Antwort => typeof a === 'string' && (ANTWORTEN as readonly string[]).includes(a)
export interface KalenderTermin {
  id: string; titel: string; beschreibung: string | null; ort: string | null
  von: string; bis: string; ganztaegig: boolean; von_zeit: string | null; bis_zeit: string | null
  art: TerminArt; project_id: string | null; erstellt_von: string; teilnehmer: string[]
  /** privat: Inhalt sehen nur die Person, die ihn angelegt hat, und die Eingeladenen; alle anderen (auch das Büro) sehen nur „Privat“ und die Zeit */
  privat?: boolean
  /** Einplanung eines Auftrags (Phase 214): bestimmt die Farbe im Terminplan, siehe lib/auftrag-termin.ts */
  variante?: string | null
  /** Bemerkung oder Gegenvorschlag je Teilnehmer (zur Antwort) */
  antwortTexte?: Record<string, string>
  /** Rückmeldungen der Eingeladenen (Benutzer-ID → Antwort); fehlt, wer noch nicht geantwortet hat */
  antworten?: Record<string, Antwort>
}
export interface TerminEingabe {
  titel?: unknown; beschreibung?: unknown; ort?: unknown; von?: unknown; bis?: unknown
  ganztaegig?: unknown; von_zeit?: unknown; bis_zeit?: unknown; art?: unknown; project_id?: unknown; teilnehmer?: unknown; privat?: unknown
}
export type TerminFeld = { ok: true; wert: Omit<KalenderTermin, 'id' | 'erstellt_von' | 'antworten' | 'antwortTexte'> & { privat: boolean } } | { ok: false; fehler: string }

const BUERO = ['admin', 'disponent']
const DATUM = /^\d{4}-\d{2}-\d{2}$/
const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Rolle, nach der der Terminplan entscheidet. Wer im Personalstamm als „Büro / kaufm. Angestellte“ oder „Geschäftsführer (angestellt)“
 * geführt ist, gilt im Terminplan wie die Disposition, auch wenn der Login selbst eine niedrigere Rolle hat.
 */
export function rolleFuerTerminplan(loginRolle: string | null | undefined, mitarbeiterFunktion: string | null | undefined): string {
  const rolle = loginRolle || ''
  if (BUERO.includes(rolle)) return rolle
  return mitarbeiterFunktion === 'buero' || mitarbeiterFunktion === 'geschaeftsfuehrer' ? 'disponent' : rolle
}

export const istBuero = (rolle: string | null | undefined) => BUERO.includes(rolle || '')
export const darfBetrieblichAnlegen = istBuero
export const darfAlleSehen = istBuero

export function sichtbar(t: Pick<KalenderTermin, 'erstellt_von' | 'teilnehmer'>, userId: string, rolle: string | null | undefined): boolean {
  return istBuero(rolle) || t.erstellt_von === userId || t.teilnehmer.includes(userId)
}
/** Ändern und Löschen: wer angelegt hat, sowie das Büro – außer bei privaten Terminen: die ändert nur, wer sie angelegt hat. */
export function darfAendern(t: Pick<KalenderTermin, 'erstellt_von' | 'privat'>, userId: string, rolle: string | null | undefined): boolean {
  if (t.privat) return t.erstellt_von === userId
  return istBuero(rolle) || t.erstellt_von === userId
}
/** Ist die Person beteiligt (angelegt oder eingeladen)? */
export const beteiligt = (t: Pick<KalenderTermin, 'erstellt_von' | 'teilnehmer'>, userId: string) => t.erstellt_von === userId || t.teilnehmer.includes(userId)
/** Ein privater Termin zeigt Unbeteiligten nur „Privat“ und die Zeit – ohne Beschreibung, Ort, Baustelle, Teilnehmer. */
export function fuerBetrachter(t: KalenderTermin, userId: string): KalenderTermin {
  if (!t.privat || beteiligt(t, userId)) return t
  return { ...t, titel: 'Privat', beschreibung: null, ort: null, project_id: null, teilnehmer: [], antworten: {}, antwortTexte: {} }
}

const text = (v: unknown, max: number): string | null => { const s = typeof v === 'string' ? v.trim() : ''; return s ? s.slice(0, max) : null }
const gueltigesDatum = (s: unknown): s is string => typeof s === 'string' && DATUM.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s

/** Eingabe prüfen und bereinigen. Teilnehmer darf jeder einladen (eigene Termine). */
export function pruefeTermin(e: TerminEingabe, rolle: string | null | undefined, eigeneId: string): TerminFeld {
  const titel = text(e.titel, 200)
  if (!titel) return { ok: false, fehler: 'Bitte einen Titel eintragen.' }
  if (!gueltigesDatum(e.von)) return { ok: false, fehler: 'Das Startdatum ist ungültig.' }
  const bis = e.bis === undefined || e.bis === '' || e.bis === null ? e.von : e.bis
  if (!gueltigesDatum(bis)) return { ok: false, fehler: 'Das Enddatum ist ungültig.' }
  if (bis < e.von) return { ok: false, fehler: 'Das Ende liegt vor dem Beginn.' }
  const art: TerminArt = e.art === 'betrieblich' ? 'betrieblich' : 'persoenlich'
  if (art === 'betrieblich' && !darfBetrieblichAnlegen(rolle)) return { ok: false, fehler: 'Betriebliche Termine legen nur Admin und Disposition an.' }
  const ganztaegig = e.ganztaegig !== false
  let von_zeit: string | null = null, bis_zeit: string | null = null
  if (!ganztaegig) {
    if (typeof e.von_zeit !== 'string' || !ZEIT.test(e.von_zeit)) return { ok: false, fehler: 'Die Startzeit fehlt oder ist ungültig (HH:MM).' }
    von_zeit = e.von_zeit
    if (e.bis_zeit !== undefined && e.bis_zeit !== '' && e.bis_zeit !== null) {
      if (typeof e.bis_zeit !== 'string' || !ZEIT.test(e.bis_zeit)) return { ok: false, fehler: 'Die Endzeit ist ungültig (HH:MM).' }
      bis_zeit = e.bis_zeit
      if (bis === e.von && bis_zeit <= von_zeit) return { ok: false, fehler: 'Die Endzeit liegt nicht nach der Startzeit.' }
    }
  }
  let project_id: string | null = null
  if (e.project_id !== undefined && e.project_id !== null && e.project_id !== '') {
    if (typeof e.project_id !== 'string' || !UUID.test(e.project_id)) return { ok: false, fehler: 'Die Baustelle ist ungültig.' }
    project_id = e.project_id
  }
  let teilnehmer: string[] = []
  if (Array.isArray(e.teilnehmer)) {
    teilnehmer = [...new Set((e.teilnehmer as unknown[]).filter((x): x is string => typeof x === 'string' && UUID.test(x)))].filter((x) => x !== eigeneId).slice(0, 100)
  }
  const privat = e.privat === true
  if (privat && art === 'betrieblich') return { ok: false, fehler: 'Ein betrieblicher Termin kann nicht privat sein.' }
  return { ok: true, wert: { titel, beschreibung: text(e.beschreibung, 4000), ort: text(e.ort, 200), von: e.von, bis, ganztaegig, von_zeit, bis_zeit, art, project_id, teilnehmer, privat } }
}

/** Alle Tage eines Termins (höchstens 366). */
export function tageVon(t: { von: string; bis: string }): string[] {
  const out: string[] = []
  const d = new Date(`${t.von}T00:00:00Z`)
  while (d.toISOString().slice(0, 10) <= t.bis && out.length < 366) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1) }
  return out
}

export function zeitText(t: Pick<KalenderTermin, 'ganztaegig' | 'von_zeit' | 'bis_zeit'>): string {
  if (t.ganztaegig || !t.von_zeit) return 'ganztägig'
  const k = (z: string) => z.slice(0, 5)
  return t.bis_zeit ? `${k(t.von_zeit)}–${k(t.bis_zeit)}` : `ab ${k(t.von_zeit)}`
}

/** Baustellen, die angenommen sind und laufen (Vorlauf oder Gerüst steht), nicht beendet. Gleiche Regel wie im Dashboard. */
export function istLaufendeBaustelle(p: { dispo_phase?: string | null; status?: string | null }): boolean {
  const g = projektGruppe({ phase: p.dispo_phase, status: p.status })
  return g === 'vorlauf' || g === 'geruest_steht'
}

export type Quelle = 'einsatz' | 'aufgabe' | 'fahrzeug' | 'baustelle' | 'rwe'
/** Automatisch eingeblendete Einträge (aus Disposition, Aufgaben, Fahrzeugen). Nur zum Anzeigen, nicht im Terminplan änderbar. */
export interface AutoEintrag { id: string; quelle: Quelle; titel: string; von: string; bis: string; von_zeit: string | null; bis_zeit: string | null; ort: string | null; link: string }

/** „09:30“, „9.30 Uhr“ oder „09:30–10:30“ → Beginn/Ende als HH:MM; sonst null. */
export function zeitAusText(t: string | null | undefined): { von: string; bis: string | null } | null {
  const m = [...String(t ?? '').matchAll(/(\d{1,2})\s*[:.]\s*(\d{2})/g)]
  if (!m.length) return null
  const f = (x: RegExpMatchArray) => `${x[1].padStart(2, '0')}:${x[2]}`
  const von = f(m[0]); const bis = m[1] ? f(m[1]) : null
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(von) || (bis && !/^([01]\d|2[0-3]):[0-5]\d$/.test(bis))) return null
  return { von, bis }
}
