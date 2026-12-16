import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { leseTerminplan, vergleicheTerminplaene, terminTage, monatsRaster, serieZuDatum, terminFingerabdruck, type Blatt, type Termin } from '../rwe-terminplan'

const z = (v: unknown, rgb?: string) => ({ v, ...(rgb ? { s: { fgColor: { rgb } } } : {}) })
const kopf = ['Aufbau Start', 'Aufbau Ende ', 'Nutzerfreigabe', ' Tage', 'Kraftwerk Maschine ', 'Maßnahme', 'Leistungsnr.', 'Bezeichnung', 'Gerüst-ID', 'Bemerkung', 'Lfd.Nr.', 'KPI', 'Verspätungsgrund', 'Ist Tage ']
function blatt(zeilen: Record<string, unknown>[]): Blatt {
  const b: Blatt = { '!ref': `A1:N${5 + zeilen.length}` }
  b.G3 = z('Stand:'); b.H3 = z(46330)
  'ABCDEFGHIJKLMN'.split('').forEach((c, i) => (b[`${c}5`] = z(kopf[i])))
  zeilen.forEach((r, i) => { for (const [c, v] of Object.entries(r)) b[`${c}${6 + i}`] = v })
  return b
}

describe('Terminplan lesen', () => {
  const b = blatt([
    { A: z(46048), B: z(46048), D: z('0,5'), E: z('Lehmen M4'), F: z('TKE Lehmen'), G: z('8451100'), H: z('Arbeiten im Stundensatz'), K: z(1), L: z(undefined, '92D050'), N: z(0.5) },
    { A: z(46050, 'FFC000'), B: z(46052), C: z(46052), D: z(2), E: z('Detzem'), G: z('21166609 21151893'), K: z(2), L: z(undefined, 'FFFF00') },
    { A: z(46058), K: z(3), L: z(undefined, 'FF0000') },
    { E: z('ohne Nummer') },
    { A: z(46060), K: z(3) },
  ])
  const r = leseTerminplan(b)
  it('liest Termine über die Kopfzeile, Stand und Datumsserien ohne Zeitzonenfehler', () => {
    expect(r.termine.map((t) => t.lfd_nr)).toEqual([1, 2, 3])
    expect(r.stand).toBe('2026-11-04')
    expect(r.termine[0]).toMatchObject({ aufbau_start: '2026-01-26', tage: 0.5, kraftwerk: 'Lehmen M4', leistungsnr: '8451100', ist_tage: 0.5, status: 'puenktlich' })
    expect(r.termine[1]).toMatchObject({ aufbau_start: '2026-01-28', aufbau_ende: '2026-01-30', leistungsnr: '21166609 21151893' })
  })
  it('Status aus der Farbe, Markierung orange getrennt', () => {
    expect(r.termine.map((t) => t.status)).toEqual(['puenktlich', 'von_rwe_verschoben', 'vom_geruestbauer_verschoben'])
    expect(r.termine.map((t) => t.markiert)).toEqual([false, true, false])
  })
  it('meldet Zeilen ohne Lfd.Nr. und Doppelte', () => {
    expect(r.warnungen.some((w) => w.includes('Zeile 9') && w.includes('Lfd.Nr.'))).toBe(true)
    expect(r.warnungen.some((w) => w.includes('mehrfach'))).toBe(true)
  })
  it('wirft einen klaren Fehler bei fremden Dateien', () => {
    expect(() => leseTerminplan({ '!ref': 'A1:B2', A1: z('Hallo') })).toThrow(/Kopfzeile/)
  })
})

describe('Vergleich', () => {
  const t = (n: number, extra: Partial<Termin> = {}): Termin => ({ lfd_nr: n, aufbau_start: '2026-02-01', aufbau_ende: null, nutzerfreigabe: null, tage: 1, kraftwerk: 'A', massnahme: null, leistungsnr: null, bezeichnung: null, geruest_id: null, bemerkung: null, status: 'puenktlich', verspaetungsgrund: null, ist_tage: null, ...extra })
  it('erkennt neu, geändert, entfallen und unverändert', () => {
    const v = vergleicheTerminplaene([t(1), t(2), t(3)], [t(1), t(2, { aufbau_start: '2026-02-05', status: 'von_rwe_verschoben' }), t(4)])
    expect(v.unveraendert).toBe(1)
    expect(v.abweichungen.map((a) => [a.lfd_nr, a.art])).toEqual([[2, 'geaendert'], [3, 'entfallen'], [4, 'neu']])
    expect(v.abweichungen[0].felder).toEqual(['aufbau_start', 'status'])
  })
  it('leere Texte, null und Zahlenschreibweise gelten als gleich', () => {
    expect(vergleicheTerminplaene([t(1, { bemerkung: null, tage: 1 })], [t(1, { bemerkung: '', tage: 1.0 })]).abweichungen).toEqual([])
  })
  it('Fingerabdruck ist stabil und ändert sich mit dem Inhalt', () => {
    expect(terminFingerabdruck(t(1))).toBe(terminFingerabdruck(t(1)))
    expect(terminFingerabdruck(t(1))).not.toBe(terminFingerabdruck(t(1, { aufbau_start: '2026-02-02' })))
  })
})

describe('Kalender', () => {
  it('Tage von Start bis Ende, Fehler im Ende werden abgefangen', () => {
    expect(terminTage({ aufbau_start: '2026-01-30', aufbau_ende: '2026-02-02' })).toEqual(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02'])
    expect(terminTage({ aufbau_start: '2026-01-30', aufbau_ende: '2026-01-01' })).toEqual(['2026-01-30'])
    expect(terminTage({ aufbau_start: null, aufbau_ende: null })).toEqual([])
  })
  it('Monatsraster beginnt am Montag', () => {
    const w = monatsRaster(2026, 11)
    expect(w[0][0].datum).toBe('2026-10-26'); expect(w[0][6].datum).toBe('2026-11-01'); expect(w[0][0].imMonat).toBe(false); expect(w[1][0].imMonat).toBe(true)
    expect(w.length).toBe(6); expect(w[5][0].datum).toBe("2026-11-30"); expect(monatsRaster(2027, 2).length).toBe(4)
    expect(serieZuDatum(46048)).toBe('2026-01-26')
  })
})

const echt = '/mnt/user-data/uploads/4a94ed5c-Terminplan_Ger_stbau_2026_1.9.xlsx'
describe.skipIf(!existsSync(echt))('Originaldatei (nur lokal)', () => {
  it('60 Termine, Status und Markierungen', async () => {
    const X = await import('xlsx')
    const wb = X.read(readFileSync(echt), { cellStyles: true })
    const r = leseTerminplan(wb.Sheets['Gerüstbauaktivitäten'])
    expect(r.termine.length).toBe(60)
    expect(r.termine.filter((t) => t.markiert).map((t) => t.lfd_nr)).toEqual([54, 56, 57, 58, 59])
    expect(r.termine.filter((t) => t.status === 'vom_geruestbauer_verschoben').length).toBe(4)
    expect(r.termine.filter((t) => t.status === 'von_rwe_verschoben').length).toBe(1)
  })
})

import { terminplanDateiAus } from '@/lib/rwe-terminplan'
describe('Datei ablegen', () => {
  it('wählt die Excel-Datei', () => {
    expect(terminplanDateiAus([{ name: 'bild.png' }, { name: 'Terminplan 2027.XLSX' }])).toEqual({ ok: true, index: 1 })
    expect(terminplanDateiAus([{ name: 'a.xlsm' }])).toEqual({ ok: true, index: 0 })
  })
  it('verständliche Meldung ohne passende Datei', () => {
    const leer = terminplanDateiAus([]); expect(leer.ok).toBe(false); if (!leer.ok) expect(leer.meldung).toMatch(/herunterladen/)
    const pdf = terminplanDateiAus([{ name: 'plan.pdf' }]); expect(pdf.ok).toBe(false); if (!pdf.ok) expect(pdf.meldung).toMatch(/plan\.pdf/)
  })
})
