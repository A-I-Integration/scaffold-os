import { tageBis, plusTageIso } from '@/lib/miete'

// ============================================================
// SCAFFOLD OS – Prüftermine zu Fristen (TÜV, SP, UVV …): Termin, Werkstatt/Prüfstelle, Fahrer,
// Sperre in der Disposition und Aufgaben. Reine Logik (ohne Datenbank), damit sie testbar bleibt.
// ============================================================

/** Ab so vielen Tagen vor Fälligkeit wird eine Aufgabe „Termin vereinbaren“ angelegt. */
export const AUFGABE_AB_TAGEN = 30
/** Die Aufgabe soll so viele Tage vor der Fälligkeit erledigt sein (nie vor dem Tag der Anlage). */
export const AUFGABE_VORLAUF_TAGE = 14

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '')
const gueltigesDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const deutsch = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}` }

/**
 * Termin an einer Frist. Zwei Arten (nur bei Fahrzeugen sinnvoll):
 *  - abstellen (Standard): Der Fahrer bringt das Fahrzeug hin und fährt ohne es zurück. Das Fahrzeug ist vom Termin bis zur Abholung
 *    gesperrt (ohne Angabe: nur am Termintag), der Fahrer ist danach frei.
 *  - warten: Der Fahrer wartet vor Ort ca. `termin_wartezeit_min` Minuten. Fahrer und Fahrzeug sind nur dafür gesperrt
 *    (mit Uhrzeit nur im Zeitfenster, ohne Uhrzeit am ganzen Tag).
 * Die neuen Felder sind nur gesetzt, wenn sie vom Standard abweichen (so bleibt alles ohne SQL phase-216 lauffähig).
 */
export interface TerminEingabe {
  termin_datum: string; termin_uhrzeit: string | null; termin_ort: string; termin_fahrer_id: string | null
  termin_modus?: 'warten'; termin_wartezeit_min?: number; termin_abholung?: string
}

/** Prüft und bereinigt die Eingabe für einen Termin. */
export function pruefeTermin(roh: Record<string, unknown>, heute: string): { fehler: string } | { wert: TerminEingabe } {
  const datum = text(roh.termin_datum, 10)
  if (!gueltigesDatum(datum)) return { fehler: 'Bitte ein gültiges Datum für den Termin eintragen.' }
  if (datum < heute) return { fehler: 'Der Termin liegt in der Vergangenheit. Bitte ein Datum ab heute wählen.' }
  if (tageBis(datum, heute) > 800) return { fehler: 'Der Termin liegt mehr als zwei Jahre in der Zukunft. Bitte das Datum prüfen.' }
  const uhr = text(roh.termin_uhrzeit, 5)
  if (uhr && !/^([01]\d|2[0-3]):[0-5]\d$/.test(uhr)) return { fehler: 'Die Uhrzeit ist ungültig (Format 08:30).' }
  const ort = text(roh.termin_ort, 120)
  if (!ort) return { fehler: 'Bitte die Werkstatt bzw. Prüfstelle eintragen.' }
  const fahrer = text(roh.termin_fahrer_id, 36)
  if (fahrer && !UUID.test(fahrer)) return { fehler: 'Der Fahrer ist ungültig.' }
  const wert: TerminEingabe = { termin_datum: datum, termin_uhrzeit: uhr || null, termin_ort: ort, termin_fahrer_id: fahrer || null }
  if (text(roh.termin_modus, 10) === 'warten') {
    const min = Number(roh.termin_wartezeit_min)
    if (!Number.isInteger(min) || min < 5 || min > 720) return { fehler: 'Bitte die ungefähre Wartezeit eintragen (5 Minuten bis 12 Stunden).' }
    wert.termin_modus = 'warten'; wert.termin_wartezeit_min = min
  } else {
    const ab = text(roh.termin_abholung, 10)
    if (ab) {
      if (!gueltigesDatum(ab)) return { fehler: 'Bitte ein gültiges Abholdatum eintragen.' }
      if (ab < datum) return { fehler: 'Die Abholung kann nicht vor dem Termin liegen.' }
      if (tageBis(ab, datum) > 60) return { fehler: 'Die Abholung liegt mehr als 60 Tage nach dem Termin. Bitte das Datum prüfen.' }
      if (ab !== datum) wert.termin_abholung = ab
    }
  }
  return { wert }
}

/** Uhrzeit plus Minuten als HH:MM, höchstens 23:59 (die Disposition rechnet je Kalendertag). */
export function plusMinuten(uhr: string, min: number): string {
  const [h, m] = uhr.split(':').map(Number)
  const gesamt = Math.min(h * 60 + m + min, 23 * 60 + 59)
  return `${String(Math.floor(gesamt / 60)).padStart(2, '0')}:${String(gesamt % 60).padStart(2, '0')}`
}

export interface SperrPlan { von: string; bis: string; von_zeit: string | null; bis_zeit: string | null }
/** Zeitraum der Sperre in der Disposition (für Fahrzeug und, bei „warten“, auch für den Fahrer). */
export function sperrPlan(t: TerminEingabe): SperrPlan {
  if (t.termin_modus === 'warten') {
    if (t.termin_uhrzeit) return { von: t.termin_datum, bis: t.termin_datum, von_zeit: t.termin_uhrzeit, bis_zeit: plusMinuten(t.termin_uhrzeit, t.termin_wartezeit_min ?? 0) }
    return { von: t.termin_datum, bis: t.termin_datum, von_zeit: null, bis_zeit: null }
  }
  return { von: t.termin_datum, bis: t.termin_abholung ?? t.termin_datum, von_zeit: null, bis_zeit: null }
}

/** „2 Std. 30 Min.“, „45 Min.“ */
export function wartezeitText(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  return [h ? `${h} Std.` : '', m ? `${m} Min.` : ''].filter(Boolean).join(' ')
}

/** Kennzeichen vergleichbar machen: ohne Leerzeichen, Bindestriche und Punkte, Großbuchstaben. */
export const kennzeichenNorm = (s: string | null | undefined) => (s || '').toUpperCase().replace(/[\s\-._]/g, '')

/** Das Disposition-Fahrzeug (Tabelle vehicles) zum Kennzeichen; null bei keinem oder mehreren Treffern. */
export function findeDispoFahrzeug<T extends { id: string; license_plate: string | null }>(vehicles: T[], kennzeichen: string): T | null {
  const k = kennzeichenNorm(kennzeichen)
  if (!k) return null
  const treffer = vehicles.filter((v) => kennzeichenNorm(v.license_plate) === k)
  return treffer.length === 1 ? treffer[0] : null
}

export interface FristKurz { id: string; fahrzeug_id: string; faellig_am: string; termin_datum?: string | null; art: string; bezeichnung?: string | null }
export interface FahrzeugKurz2 { id: string; kennzeichen: string; aktiv?: boolean | null; kategorie?: string | null }
export interface NeueAufgabe { titel: string; beschreibung: string; zugewiesen_an: string; faellig: string; bezug_id: string }

/** Tage bis zur Fälligkeit, ab denen eine Aufgabe nötig ist, und das Fälligkeitsdatum der Aufgabe selbst. */
export function aufgabeFaellig(faelligAm: string, heute: string): string {
  const ziel = plusTageIso(faelligAm, -AUFGABE_VORLAUF_TAGE)
  return ziel < heute ? heute : ziel
}

/** Anfang des Titels der automatischen Aufgabe „Termin vereinbaren“ (bezug_id = Frist). */
export const TERMIN_AUFGABE_PRAEFIX = 'Termin vereinbaren:'
export function aufgabeTitel(artLabel: string, kennzeichen: string, faelligAm: string): string {
  return `${TERMIN_AUFGABE_PRAEFIX} ${artLabel} ${kennzeichen} (fällig ${deutsch(faelligAm)})`
}
/** Gehört die Aufgabe zu einer Prüfung am Fahrzeug, bei der beim Erledigen der Termin (wann und wo) erfasst werden kann? */
export function istTerminAufgabe(titel: string | null | undefined, bezugId: string | null | undefined): boolean {
  return !!bezugId && UUID.test(bezugId) && (titel || '').startsWith(TERMIN_AUFGABE_PRAEFIX)
}

/**
 * Welche Aufgaben „Termin vereinbaren“ fehlen noch? Eine je Frist und Empfänger, sobald die Frist in 30 Tagen
 * oder früher fällig (oder überfällig) ist und noch kein Termin eingetragen wurde. `vorhanden` enthält die schon
 * angelegten Aufgaben als `bezug_id|zugewiesen_an|titel`, damit nichts doppelt entsteht (auch nicht nach „erledigt“).
 * Nach einer neuen Prüfung ändert sich das Fälligkeitsdatum und damit der Titel: dann beginnt ein neuer Zyklus.
 */
export function fehlendeTerminAufgaben(
  fristen: FristKurz[], fahrzeuge: FahrzeugKurz2[], empfaenger: string[], heute: string,
  vorhanden: Set<string>, artLabel: (art: string, bezeichnung?: string | null) => string,
): NeueAufgabe[] {
  const fz = new Map(fahrzeuge.map((f) => [f.id, f]))
  const out: NeueAufgabe[] = []
  for (const f of fristen) {
    const obj = fz.get(f.fahrzeug_id)
    if (!obj || obj.aktiv === false) continue
    if (f.termin_datum) continue
    if (tageBis(f.faellig_am, heute) > AUFGABE_AB_TAGEN) continue
    const titel = aufgabeTitel(artLabel(f.art, f.bezeichnung), obj.kennzeichen, f.faellig_am)
    for (const person of empfaenger) {
      if (vorhanden.has(`${f.id}|${person}|${titel}`)) continue
      out.push({
        titel, zugewiesen_an: person, faellig: aufgabeFaellig(f.faellig_am, heute), bezug_id: f.id,
        beschreibung: 'Bitte einen Termin bei einer Werkstatt bzw. Prüfstelle vereinbaren und unter „Prüfungen & Fristen“ bei dieser Prüfung eintragen (mit Fahrer). Das Fahrzeug wird dann am Tag des Termins in der Disposition gesperrt.',
      })
    }
  }
  return out
}

export function fahrerAufgabeTitel(kennzeichen: string, artLabel: string, ort: string, warten = false): string {
  return `Fahrzeug ${kennzeichen} ${warten ? 'bringen und warten' : 'bringen'}: ${artLabel} bei ${ort}`
}

export function terminZeile(f: { termin_datum?: string | null; termin_uhrzeit?: string | null; termin_ort?: string | null; termin_modus?: string | null; termin_wartezeit_min?: number | null; termin_abholung?: string | null }): string | null {
  if (!f.termin_datum) return null
  const basis = `${deutsch(f.termin_datum)}${f.termin_uhrzeit ? `, ${f.termin_uhrzeit} Uhr` : ''}${f.termin_ort ? ` · ${f.termin_ort}` : ''}`
  if (f.termin_modus === 'warten' && f.termin_wartezeit_min) return `${basis} · Fahrer wartet ca. ${wartezeitText(f.termin_wartezeit_min)}`
  if (f.termin_abholung && f.termin_abholung !== f.termin_datum) return `${basis} · Abholung ${deutsch(f.termin_abholung)}`
  return basis
}
