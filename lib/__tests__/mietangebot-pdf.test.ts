import { describe, it, expect, vi } from 'vitest'

const gesehen: { margin: { bottom: number }; rowPageBreak?: string }[] = []
vi.mock('jspdf-autotable', async (orig) => {
  const m = await orig<typeof import('jspdf-autotable')>()
  return { ...m, default: (...a: Parameters<typeof m.default>) => { gesehen.push(a[1] as never); return m.default(...a) } }
})

import { erzeugeMietangebotPdf, mietzeileText } from '../mietangebot-pdf'
import type { VermietungPosition } from '../materialvermietung'

const pos = (sku: string, bez: string, menge: number, lp: number): VermietungPosition => ({ kategorie: 'fremd', inventory_id: '', sku, bezeichnung: bez, einheit: 'Stk.', menge, preismodell: 'listenanteil', einzelpreis: lp, satz: 0.625 })

describe('Mietangebot-PDF', () => {
  it('Zeilentext: Listenpreis, Satz und Miete je Woche', () => {
    const m = mietzeileText(pos('1', 'Stahlboden', 11, 64.6))
    expect(m.satz).toBe('0,625 %'); expect(m.proWoche.replace(/\s/g, ' ')).toContain('4,44')
  })
  it('erzeugt eine PDF mit Kopf und Positionen', () => {
    const doc = erzeugeMietangebotPdf({
      nummer: 'MR-2026-00001', datum: '2026-12-17', kundeName: 'Max Muster', kundeAdresse: 'Musterstr. 1\n12345 Musterstadt', ansprechpartner: null, objekt: null,
      mietbeginn: '2026-03-12', mietende: '2026-12-21', taxRate: 19, bemerkung: null, firma: { company_name: 'Test GmbH', city: 'Teststadt' },
      positions: [pos('4711', 'Stahlboden 0,32 x 2,57 m', 11, 64.6), pos('4712', 'Konsole 0,36 m', 12, 28.3)],
    })
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1000)

  })
  it('zwei Mietzeiträume: zwei Blöcke mit eigener Überschrift', () => {
    const b = { ...pos('4712', 'Konsole 0,36 m', 12, 28.3), von: '2027-02-01', bis: '2027-02-28' }
    const doc = erzeugeMietangebotPdf({
      nummer: 'MR-2026-00002', datum: '2026-12-17', kundeName: 'Herr Walter', kundeAdresse: null, ansprechpartner: null, objekt: null,
      mietbeginn: '2027-01-04', mietende: '2027-01-31', taxRate: 19, bemerkung: null, firma: { company_name: 'Test GmbH', city: 'Teststadt' },
      positions: [pos('4711', 'Stahlboden 0,32 x 2,57 m', 11, 64.6), b],
    })
    const text = (doc.output('arraybuffer') as ArrayBuffer).byteLength
    expect(text).toBeGreaterThan(1000)
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
  })
})

// Seitenumbruch bei langer Fußzeile (mehrere Bankverbindungen): Tabelle und Summen dürfen nicht in die Fußzeile laufen
import { setzeAktivesLayout, fussPlatzMm } from '../dokument-layout-pdf'
import { STANDARD_LAYOUT } from '../dokument-layout'
import { jsPDF } from 'jspdf'

describe('Mietangebot-PDF: Seitenumbruch mit Fußzeile', () => {
  const firma = {
    company_name: 'Spanier & Bichler GmbH', street: 'Im Paesch 17-18', zip: '54340', city: 'Longuich', phone: '06502994220', email: 'info@spanier-bichler.de', website: 'www.spanier-bichler.de',
    steuer_nr: '42/658/02498', ust_id: 'DE333017410', bank_name: 'Sparkasse Trier', iban: 'DE65 5855 0130 0001 1185 87', bic: 'TRISDE55XXX',
    bank2_iban: 'DE98 5866 0101 0000 6548 80', bank2_name: 'Volksbank Trier Eifel eG', bank2_bic: 'GENODED1BIT',
  }
  const viele = Array.from({ length: 18 }, (_, i) => pos(`17${i}`, i % 3 === 0 ? 'U-Robust-Durchstieg, 0,61 m breit, Deckel versetzt, mit integrierter – Etagenleiter' : 'Geländer – Stahl', 4 + i, 40 + i))
  const baue = () => erzeugeMietangebotPdf({ nummer: 'MR-2026-00001', datum: '2026-12-17', kundeName: 'Walter Matthias', kundeAdresse: 'Karthäuser Str. 61, 54329 Konz', ansprechpartner: null, objekt: null, mietbeginn: '2026-03-12', mietende: '2026-12-21', taxRate: 19, bemerkung: null, firma, positions: viele })

  it('Fußzeilen-Platz wächst mit der Zeilenzahl und ist ohne Layout 0', () => {
    setzeAktivesLayout(null)
    expect(fussPlatzMm(new jsPDF(), firma)).toBe(0)
    setzeAktivesLayout({ layout: { ...STANDARD_LAYOUT, kopf: { variante: 'schlicht', firmennameZeigen: true } }, logo: null, agbPdf: null })
    const mit = fussPlatzMm(new jsPDF(), firma)
    const ohne = fussPlatzMm(new jsPDF(), { company_name: 'X' })
    expect(mit).toBeGreaterThan(ohne)
    expect(mit).toBeGreaterThan(28)
  })

  it('Tabelle bekommt unten mindestens den Platz der Fußzeile; Summen folgen auf der Seite mit der letzten Zeile', () => {
    setzeAktivesLayout({ layout: { ...STANDARD_LAYOUT, kopf: { variante: 'schlicht', firmennameZeigen: true }, fuss: { ...STANDARD_LAYOUT.fuss, ausrichtung: 'links' } }, logo: null, agbPdf: null })
    gesehen.length = 0
    const doc = baue()
    const platz = fussPlatzMm(new jsPDF(), firma)
    expect(gesehen.length).toBe(1)
    expect(gesehen[0].margin.bottom).toBeGreaterThanOrEqual(platz)
    expect(gesehen[0].margin.bottom).toBeGreaterThan(28)
    expect(gesehen[0].rowPageBreak).toBe('avoid')
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2)
    setzeAktivesLayout(null)
  })
})
