// ============================================================
// SCAFFOLD OS – Standzeit und Miete im Aufmaß-Cockpit (reine Logik)
//
// Die Standzeit ergibt sich aus Aufbau- und Abbautermin (Schritt 5: liefertermin / abholtermin), auf volle Wochen
// aufgerundet. Die Mietregel selbst (enthaltene Wochen, Satz) steht bei den Angebots-Anpassungen aus Schritt 6
// (lib/mietregel.ts). Hier wird beides zusammengeführt: Wie viele Wochen werden berechnet, und was kostet das?
// Es wird nichts geschätzt: fehlt ein Termin oder die Regel, steht das als Text da.
// ============================================================

import { hatMietregel, mietBedingung, mietPreisProWoche, type MieteFelder } from '@/lib/mietregel'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const tag = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const gueltig = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && !Number.isNaN(tag(v)) && new Date(tag(v)).toISOString().slice(0, 10) === v
const zahl = (v: unknown): number => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0 }
const r2 = (v: number) => Math.round(v * 100) / 100

/** Standzeit in Tagen (Aufbau- und Abbautag zählen beide); null, wenn ein Termin fehlt oder der Abbau vor dem Aufbau liegt. */
export function standzeitTage(aufbau: unknown, abbau: unknown): number | null {
  if (!gueltig(aufbau) || !gueltig(abbau)) return null
  const t = Math.round((tag(abbau) - tag(aufbau)) / 86400000) + 1
  return t >= 1 ? t : null
}
/** Standzeit in vollen Wochen, angefangene Wochen zählen ganz. */
export function standzeitWochen(aufbau: unknown, abbau: unknown): number | null {
  const t = standzeitTage(aufbau, abbau)
  return t === null ? null : Math.ceil(t / 7)
}

type Obj = Record<string, unknown>
/** Termine in Schritt 5 eintragen; alle übrigen Angaben des Schritts bleiben erhalten. */
export function setzeTermine(step5: unknown, e: { aufbau: string; abbau: string }): { step5: Obj } | { fehler: string } {
  const alt: Obj = step5 && typeof step5 === 'object' && !Array.isArray(step5) ? (step5 as Obj) : {}
  if (e.aufbau && !gueltig(e.aufbau)) return { fehler: 'Der Aufbautermin ist kein gültiges Datum.' }
  if (e.abbau && !gueltig(e.abbau)) return { fehler: 'Der Abbautermin ist kein gültiges Datum.' }
  if (e.aufbau && e.abbau && e.abbau < e.aufbau) return { fehler: 'Der Abbau liegt vor dem Aufbau.' }
  return { step5: { ...alt, liefertermin: e.aufbau, abholtermin: e.abbau } }
}

export interface MietVorschau {
  /** Regel als Satz („Im Preis sind 4 Wochen Standzeit enthalten. Miete ab der 5. Woche: …“); null ohne Regel */
  bedingung: string | null
  /** Wochen über die enthaltene Standzeit hinaus; null, solange die Standzeit nicht bekannt ist */
  mietwochen: number | null
  preisProWoche: number | null
  /** Miete gesamt für die Standzeit laut Terminen; null, wenn Regel, Standzeit oder Fläche fehlt */
  betrag: number | null
  /** was fehlt, in einem kurzen Satz; leer, wenn gerechnet werden konnte */
  offen: string
}
/** Miete für die Standzeit laut Terminen nach der Regel aus dem Angebot. */
export function mietVorschau(miete: Partial<MieteFelder> | null | undefined, wochen: number | null, flaecheM2: number): MietVorschau {
  if (!miete || !miete.aktiv || !hatMietregel(miete)) return { bedingung: null, mietwochen: null, preisProWoche: null, betrag: null, offen: 'Noch keine Mietregel im Angebot (Schritt 6) eingetragen.' }
  const bedingung = mietBedingung(miete, flaecheM2)
  const preis = mietPreisProWoche(miete, flaecheM2)
  if (wochen === null) return { bedingung, mietwochen: null, preisProWoche: preis, betrag: null, offen: 'Aufbau- und Abbautermin fehlen – daraus ergibt sich die Standzeit.' }
  const mietwochen = Math.max(0, wochen - Math.floor(zahl(miete.inklWochen)))
  if (preis === null) return { bedingung, mietwochen, preisProWoche: null, betrag: null, offen: 'Die Gerüstfläche ist noch nicht berechnet – der Satz je m² braucht sie.' }
  return { bedingung, mietwochen, preisProWoche: preis, betrag: r2(mietwochen * preis), offen: '' }
}
