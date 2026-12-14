// ============================================================
// SCAFFOLD OS – Monatspaket für den externen Steuerberater (reine Logik)
// Baut aus den Daten eines Monats die CSV-Dateien (Semikolon, Komma-Dezimal, UTF-8 mit BOM beim Download).
// Die Stunden-Datei hat exakt das Format des bisherigen „DATEV Lohn“-Downloads der Zeiterfassung (dieselbe Funktion).
// Dateien ohne Datenzeilen gehören nicht ins Paket; sie werden als „keine Daten“ gemeldet.
// ============================================================

import { pnrVon } from '@/lib/personalnummer'
import { spesenCsv, spesenJeTag, type SpesenEintrag, type SpesenTagZeile } from '@/lib/spesen-export'

export interface MitarbeiterKurz { id: string; first_name: string | null; last_name: string | null; personalnummer?: string | null }
export interface StundenEintrag { employee_id: string; work_date: string; hours: number | null; note?: string | null; spesen_euro?: number | string | null }

const zq = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`
const zahl = (n: number | string | null | undefined) => (n === null || n === undefined || n === '' ? '' : String(Math.round(Number(n) * 100) / 100).replace('.', ','))
const datumDe = (d: string) => { const [y, m, t] = d.split('-'); return `${t}.${m}.${y}` }

export { pnrVon }

export interface PaketDatei { name: string; inhalt: string; zeilen: number }

/** Stundenerfassung im bisherigen DATEV-Lohn-Format. Laufende (null) und leere (0 h) Einträge fehlen. */
export function stundenCsv(employees: MitarbeiterKurz[], eintraegeJe: Record<string, StundenEintrag[]>): { csv: string; zeilen: number } {
  const out = ['Personalnummer;Nachname;Vorname;Datum;Stunden;Bemerkung']
  for (const emp of employees) {
    for (const e of eintraegeJe[emp.id] || []) {
      if (!e.hours) continue
      out.push([zq(pnrVon(emp.id, emp.personalnummer)), zq(emp.last_name || ''), zq(emp.first_name || ''), datumDe(e.work_date), zahl(e.hours), zq(e.note || '')].join(';'))
    }
  }
  return { csv: out.join('\r\n'), zeilen: out.length - 1 }
}

export interface SonderZeile { employee_id: string; monat: string; art: string; bezeichnung?: string | null; betrag?: number | null; menge?: number | null; satz?: number | null; notiz?: string | null; behandlung?: string | null }
export function zulagenCsv(employees: MitarbeiterKurz[], zeilen: SonderZeile[], artLabel: Record<string, string> = {}): { csv: string; zeilen: number } {
  const emp = new Map(employees.map((e) => [e.id, e]))
  const out = ['Personalnummer;Nachname;Vorname;Monat;Art;Bezeichnung;Betrag (EUR);Menge;Satz;Notiz;Steuerliche Behandlung']
  for (const z of zeilen) {
    const m = emp.get(z.employee_id); if (!m) continue
    out.push([zq(pnrVon(m.id, m.personalnummer)), zq(m.last_name || ''), zq(m.first_name || ''), z.monat.split('-').reverse().join('/'), zq(artLabel[z.art] || z.art), zq(z.bezeichnung || ''), zahl(z.betrag), zahl(z.menge), zahl(z.satz), zq(z.notiz || ''), zq(z.behandlung || '')].join(';'))
  }
  return { csv: out.join('\r\n'), zeilen: out.length - 1 }
}

export interface AbwesenheitZeile { employee_id: string; start_date: string; end_date: string; type: string; status?: string | null; reason?: string | null }
const TYP: Record<string, string> = { vacation: 'Urlaub', sick: 'Krank', sickness: 'Krank', flextime: 'Gleitzeit', gleitzeit: 'Gleitzeit', urlaub: 'Urlaub', krank: 'Krank', schlechtwetter: 'Schlechtwetter' }
const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 86400000) + 1

/** Abwesenheiten, die in den Monat reichen. „Kalendertage im Monat“ zählt alle Tage, nicht nur Arbeitstage. */
export function abwesenheitenCsv(employees: MitarbeiterKurz[], zeilen: AbwesenheitZeile[], monat: string): { csv: string; zeilen: number } {
  const emp = new Map(employees.map((e) => [e.id, e]))
  const [y, m] = monat.split('-').map(Number)
  const erster = `${monat}-01`, letzter = `${monat}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
  const out = ['Personalnummer;Nachname;Vorname;Art;Von;Bis;Kalendertage im Monat;Status;Grund']
  for (const a of zeilen) {
    const mm = emp.get(a.employee_id); if (!mm) continue
    const von = a.start_date > erster ? a.start_date : erster, bis = a.end_date < letzter ? a.end_date : letzter
    if (bis < von) continue
    out.push([zq(pnrVon(mm.id, mm.personalnummer)), zq(mm.last_name || ''), zq(mm.first_name || ''), zq(TYP[a.type] || a.type), datumDe(a.start_date), datumDe(a.end_date), String(tageZwischen(von, bis)), zq(a.status || ''), zq(a.reason || '')].join(';'))
  }
  return { csv: out.join('\r\n'), zeilen: out.length - 1 }
}

export interface RechnungKurz { invoice_number: string; invoice_date: string; invoice_type?: string | null; customer_name: string; net_amount: number; tax_rate: number; tax_amount: number; gross_amount: number; status: string; reference_invoice_number?: string | null }
const TYP_RECHNUNG: Record<string, string> = { standard: 'Rechnung', abschlag: 'Abschlagsrechnung', schluss: 'Schlussrechnung', gutschrift: 'Gutschrift' }
export function rechnungslisteCsv(rechnungen: RechnungKurz[]): { csv: string; zeilen: number } {
  const out = ['Rechnungsnummer;Datum;Art;Kunde;Netto (EUR);USt-Satz (%);USt (EUR);Brutto (EUR);Status;Bezug auf Rechnung']
  for (const r of [...rechnungen].sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.invoice_number.localeCompare(b.invoice_number))) {
    out.push([zq(r.invoice_number), datumDe(r.invoice_date), zq(TYP_RECHNUNG[r.invoice_type || 'standard'] || r.invoice_type || ''), zq(r.customer_name), zahl(r.net_amount), zahl(r.tax_rate), zahl(r.tax_amount), zahl(r.gross_amount), zq(r.status), zq(r.reference_invoice_number || '')].join(';'))
  }
  return { csv: out.join('\r\n'), zeilen: out.length - 1 }
}

export interface PaketEingabe {
  monat: string
  employees: MitarbeiterKurz[]
  eintraege: StundenEintrag[]
  spesenTage: SpesenTagZeile[]
  auszahlung: string | null
  sonder: SonderZeile[]
  sonderLabel?: Record<string, string>
  abwesenheiten: AbwesenheitZeile[]
  rechnungen: RechnungKurz[]
}

export interface PaketErgebnis { dateien: PaketDatei[]; leer: string[] }

/** Alle Dateien des Monatspakets; Dateien ohne Datenzeilen kommen nicht hinein, sondern in „leer“. */
export function baueMonatspaket(e: PaketEingabe): PaketErgebnis {
  const je: Record<string, StundenEintrag[]> = {}
  for (const x of e.eintraege) (je[x.employee_id] ||= []).push(x)
  const ma: Record<string, { nachname: string; vorname: string; pnr: string }> = {}
  for (const m of e.employees) ma[m.id] = { nachname: m.last_name || '', vorname: m.first_name || '', pnr: pnrVon(m.id, m.personalnummer) }
  const spesenZeilen = spesenJeTag(e.eintraege as SpesenEintrag[], e.spesenTage)
  const kandidaten: { name: string; label: string; r: { csv: string; zeilen: number } }[] = [
    { name: `rechnungen_${e.monat}.csv`, label: 'Ausgangsrechnungen', r: rechnungslisteCsv(e.rechnungen) },
    { name: `stunden_${e.monat}.csv`, label: 'Stunden je Mitarbeiter', r: stundenCsv(e.employees, je) },
    { name: `spesen_${e.monat}.csv`, label: 'Spesen', r: (() => { const csv = spesenCsv(spesenZeilen, ma, e.auszahlung); return { csv, zeilen: spesenZeilen.filter((z) => ma[z.employee_id]).length } })() },
    { name: `zulagen_${e.monat}.csv`, label: 'Zulagen und Sonderzahlungen', r: zulagenCsv(e.employees, e.sonder, e.sonderLabel) },
    { name: `abwesenheiten_${e.monat}.csv`, label: 'Krank, Urlaub, Gleitzeit', r: abwesenheitenCsv(e.employees, e.abwesenheiten, e.monat) },
  ]
  const dateien: PaketDatei[] = [], leer: string[] = []
  for (const k of kandidaten) { if (k.r.zeilen > 0) dateien.push({ name: k.name, inhalt: k.r.csv, zeilen: k.r.zeilen }); else leer.push(k.label) }
  return { dateien, leer }
}
