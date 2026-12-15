// ============================================================
// SCAFFOLD OS – Rechnungsaufbau nach LV-Gliederung (reine Logik, kein PDF)
//
// Regel (nicht an eine einzelne Datei angepasst):
//  • Eine Position, deren Bezeichnung mit einer Ordnungszahl (OZ) beginnt, gehört zu einem Titel:
//      01.01.0050 …   → Titel 01.01      (numerisch: die ersten zwei Ebenen)
//      NA05-001.02 …  → Titel NA05-001   (Nachtrag: alles vor der letzten Ebene)
//  • Nach der letzten Position eines Titels folgt eine Summenzeile – nur wenn es mindestens zwei Titel gibt
//    (bei nur einem Titel wäre die Summe gleich der Gesamtsumme).
//  • Abzüge früherer Abschlagsrechnungen stehen nicht in der Positionstabelle, sondern im Block
//    „vorangegangene Rechnungen“. Sie werden an `abzug` erkannt, bei älteren Rechnungen am Text.
//  • Alles, was nicht summiert werden darf (Summenzeilen), hat additiv = 0.
// ============================================================
import { positionDetailZeilen, type StrukturPosition } from '@/lib/rechnung-position'

export interface AbzugInfo {
  nummer: string
  /** ISO-Datum oder TT.MM.JJJJ */
  datum: string
  netto: number
  ust: number
  brutto: number
  teilweise?: boolean
  gezahlt?: boolean
}

export type LayoutPosition = StrukturPosition & { abzug?: AbzugInfo }

export interface LayoutZeile {
  typ: 'position' | 'summe' | 'titel'
  oz: string
  text: string
  menge: number | null
  einheit: string
  ep: number | null
  gp: number | null
  /** Beitrag zur Seiten-Zwischensumme (Summenzeilen: 0) */
  additiv: number
  /** Zusatzzeilen unter dem Text (Maße, Faktor, Regie …) */
  detail: string[]
  /** Artikelnummer der Position (Spalte „Art.-Nr.“ im PDF) */
  artnr?: string
}

const runde = (n: number) => Math.round(n * 100) / 100

const OZ_ZAHL = /^\s*(\d{1,3}(?:\.\d{1,4}){2,3})\s+(\S[\s\S]*)$/
const OZ_BUCHST = /^\s*([A-Z]{1,3}\d{1,3}(?:-\d{1,3})?(?:\.\d{1,4})+)\s+(\S[\s\S]*)$/

export function ozAus(bezeichnung: string): { oz: string; rest: string } | null {
  const m = OZ_BUCHST.exec(bezeichnung) || OZ_ZAHL.exec(bezeichnung)
  return m ? { oz: m[1], rest: m[2].trim() } : null
}

/** Titel einer OZ: numerisch die ersten zwei Ebenen, mit Buchstaben alles vor der letzten Ebene. */
export function titelVon(oz: string): string {
  if (/^[A-Z]/.test(oz)) return oz.replace(/\.\d{1,4}$/, '')
  return oz.split('.').slice(0, 2).join('.')
}

const ABZUG_TEXT = /^abzüglich Abschlagsrechnung (\S+) vom (\d{2}\.\d{2}\.\d{4}) \(netto ([\d.,]+) €, USt ([\d.,]+) €, brutto ([\d.,]+) €(, anteilig bezahlt|, noch nicht bezahlt)?\)$/
const deZahl = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))

/** Abzug aus einer Position lesen: strukturiert, sonst aus dem Standardtext älterer Rechnungen. */
export function abzugAus(p: LayoutPosition): AbzugInfo | null {
  if (p.abzug) return p.abzug
  const m = ABZUG_TEXT.exec(String(p.bezeichnung || '').trim())
  if (!m || !(Number(p.einzelpreis) < 0)) return null
  const [netto, ust, brutto] = [deZahl(m[3]), deZahl(m[4]), deZahl(m[5])]
  if (![netto, ust, brutto].every(Number.isFinite)) return null
  return { nummer: m[1], datum: m[2], netto, ust, brutto, teilweise: m[6] === ', anteilig bezahlt', gezahlt: m[6] !== ', noch nicht bezahlt' }
}

export function trenneAbzuege(positions: LayoutPosition[]): { leistung: LayoutPosition[]; abzuege: AbzugInfo[] } {
  const leistung: LayoutPosition[] = []
  const abzuege: AbzugInfo[] = []
  for (const p of positions) {
    const a = abzugAus(p)
    if (a) abzuege.push(a)
    else leistung.push(p)
  }
  return { leistung, abzuege }
}

/**
 * Gliederung nach Titel-Angabe der Positionen (aus dem Angebot): Titelzeile 1.0, Positionen 1.1, 1.2 …, am Titelende die Summe.
 * Die Summenzeile folgt derselben Regel wie die OZ-Gliederung: nur bei mindestens zwei Titeln.
 */
function baueTitelZeilen(positions: LayoutPosition[]): LayoutZeile[] {
  const namen: string[] = []
  const gruppen = new Map<string, LayoutPosition[]>()
  for (const p of positions) {
    const n = String(p.titel || '').trim()
    if (!gruppen.has(n)) { gruppen.set(n, []); namen.push(n) }
    gruppen.get(n)!.push(p)
  }
  const aus: LayoutZeile[] = []
  namen.forEach((name, t) => {
    const mitName = name !== ''
    const nr = t + 1
    if (mitName) aus.push({ typ: 'titel', oz: `${nr}.0`, text: name, menge: null, einheit: '', ep: null, gp: null, additiv: 0, detail: [] })
    let summe = 0
    gruppen.get(name)!.forEach((p, m) => {
      const menge = Number(p.menge), ep = Number(p.einzelpreis), gp = runde(menge * ep)
      summe += gp
      aus.push({ typ: 'position', oz: mitName ? `${nr}.${m + 1}` : '', text: String(p.bezeichnung || ''), menge, einheit: p.einheit || 'Stk.', ep, gp, additiv: gp, detail: positionDetailZeilen(p), ...(p.artikelnummer ? { artnr: p.artikelnummer } : {}) })
    })
    if (mitName && namen.filter((n) => n !== '').length >= 2) aus.push({ typ: 'summe', oz: '', text: `Summe ${name}`, menge: null, einheit: '', ep: null, gp: runde(summe), additiv: 0, detail: [] })
  })
  return aus
}

export function baueLayoutZeilen(positions: LayoutPosition[]): LayoutZeile[] {
  if (positions.some((p) => String(p.titel || '').trim())) return baueTitelZeilen(positions)
  const eintraege = positions.map((p, i) => {
    const teile = ozAus(String(p.bezeichnung || ''))
    const menge = Number(p.menge)
    const ep = Number(p.einzelpreis)
    const gp = runde(menge * ep)
    return {
      titel: teile ? titelVon(teile.oz) : null,
      zeile: {
        typ: 'position' as const,
        oz: teile ? teile.oz : String(i + 1),
        text: teile ? teile.rest : String(p.bezeichnung || ''),
        menge,
        einheit: p.einheit || 'Stk.',
        ep,
        gp,
        additiv: gp,
        detail: positionDetailZeilen(p),
        ...(p.artikelnummer ? { artnr: p.artikelnummer } : {}),
      } satisfies LayoutZeile,
    }
  })
  const titel = new Set(eintraege.map((e) => e.titel).filter((t): t is string => !!t))
  if (titel.size < 2) return eintraege.map((e) => e.zeile)

  const letzterIndex = new Map<string, number>()
  eintraege.forEach((e, i) => { if (e.titel) letzterIndex.set(e.titel, i) })
  const summeJeTitel = new Map<string, number>()
  eintraege.forEach((e) => { if (e.titel) summeJeTitel.set(e.titel, (summeJeTitel.get(e.titel) ?? 0) + (e.zeile.gp ?? 0)) })

  const aus: LayoutZeile[] = []
  eintraege.forEach((e, i) => {
    aus.push(e.zeile)
    if (e.titel && letzterIndex.get(e.titel) === i) {
      aus.push({ typ: 'summe', oz: '', text: `Summe ${e.titel}`, menge: null, einheit: '', ep: null, gp: runde(summeJeTitel.get(e.titel) ?? 0), additiv: 0, detail: [] })
    }
  })
  return aus
}

export interface LeistungswertBlock {
  netto: number
  ust: number
  brutto: number
}

/** Leistungswert vor Abzug der Abschläge (Summe der Leistungspositionen), USt nach dem Satz der Rechnung. */
export function leistungswert(leistung: LayoutPosition[], steuersatz: number): LeistungswertBlock {
  const netto = runde(leistung.reduce((s, p) => s + runde(Number(p.menge) * Number(p.einzelpreis)), 0))
  const ust = runde((netto * steuersatz) / 100)
  return { netto, ust, brutto: runde(netto + ust) }
}

/** Seitenaufteilung nach Zeilenhöhen: je Seite die Zeilen, die in die verfügbare Höhe passen (mindestens eine). */
export function teileInSeiten(hoehen: number[], erste: number, folge: number, bleibtBeiNaechster: boolean[] = []): number[][] {
  const seiten: number[][] = []
  let aktuell: number[] = []
  let frei = erste
  hoehen.forEach((h, i) => {
    if (aktuell.length > 0 && h > frei) {
      // eine Titelzeile bleibt mit ihrer ersten Position zusammen: sie wandert auf die nächste Seite
      const mit: number[] = []
      while (aktuell.length > 1 && bleibtBeiNaechster[aktuell[aktuell.length - 1]]) mit.unshift(aktuell.pop() as number)
      seiten.push(aktuell)
      aktuell = mit
      frei = folge - mit.reduce((a, k) => a + hoehen[k], 0)
    }
    aktuell.push(i)
    frei -= h
  })
  if (aktuell.length > 0) seiten.push(aktuell)
  return seiten
}
