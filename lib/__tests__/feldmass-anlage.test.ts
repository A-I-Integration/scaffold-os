import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { neuesZwischenaufmass, markiereAbgerechnet, type Zwischenaufmass } from '../zwischenaufmass'
import { standAusFeldmass, feldKey } from '../feldmass-stand'
import { erzeugeFeldmassAnlagePdf, feldmassZurRechnung } from '../feldmass-anlage'
import { anlageAnRechnungHaengen } from '../aufmass-anlage-client'
import type { Feldmass } from '../feldmass'

const f = (b: string, h: string) => ({ breite: b, hoehe: h })
const FM: Feldmass = { hoehenZuschlagM: '2,00', seiten: [{ name: 'Straßenseite', felder: [f('1,57', '6,20'), f('2,57', '6,20'), f('2,07', '8,20')], konsolen: [{ bezeichnung: 'Konsole groß', anzahl: '4', breite: '2,57' }] }, { name: 'Rechte Seite', felder: [f('0,78', '6,20')], konsolen: [] }] }
const nur = (...k: string[]) => (x: string) => k.includes(x)
const kopf = { absender: 'Gerüstbau Muster · Weg 1 · 48691 Vreden', empfaenger: 'Kunde GmbH · Straße 2 · 48691 Vreden', bauvorhaben: 'Longuich', rechnungNr: 'RE-2', datum: '2026-11-20' }
const text = (doc: jsPDF) => Buffer.from((doc.output('datauristring') as string).split(',')[1], 'base64').toString('latin1')

function zweiAbrechnungen(): Zwischenaufmass[] {
  const s1 = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1)))
  const r1 = neuesZwischenaufmass([], { stichtag: '2026-11-04', flaecheM2: 25.66, feldmass: s1 }, 'a')
  if (!r1.ok) throw new Error('r1')
  const ab = markiereAbgerechnet([r1.eintrag], 'a', { id: 'r1', nummer: 'RE-1' }, '2026-11-05')
  const s2 = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1), feldKey(0, 'f', 2), feldKey(1, 'f', 0), feldKey(0, 'k', 0)))
  const r2 = neuesZwischenaufmass(ab, { stichtag: '2026-11-20', flaecheM2: 43.47, feldmass: s2 }, 'b')
  if (!r2.ok) throw new Error('r2')
  return markiereAbgerechnet([...ab, r2.eintrag], 'b', { id: 'r2', nummer: 'RE-2' }, '2026-11-21')
}

describe('Feldmaß-Anlage zur Rechnung', () => {
  it('findet das Zwischenaufmaß über die Rechnungsnummer', () => {
    const liste = zweiAbrechnungen()
    expect(feldmassZurRechnung(liste, 'RE-2')?.id).toBe('b')
    expect(feldmassZurRechnung(liste, ' RE-1 ')?.id).toBe('a')
    expect(feldmassZurRechnung(liste, 'RE-9')).toBeNull()
    expect(feldmassZurRechnung(liste, '')).toBeNull()
    expect(feldmassZurRechnung(undefined, 'RE-1')).toBeNull()
  })
  it('Zwischenaufmaß ohne Feldmaß-Stand liefert keine Anlage', () => {
    const r = neuesZwischenaufmass([], { stichtag: '2026-11-04', flaecheM2: 10 }, 'x')
    if (!r.ok) throw new Error('x')
    const ab = markiereAbgerechnet([r.eintrag], 'x', { id: 'r', nummer: 'RE-5' }, '2026-11-05')
    expect(feldmassZurRechnung(ab, 'RE-5')).toBeNull()
  })
  it('zweite Rechnung zeigt bereits abgerechnete und neue Felder mit den richtigen Summen', () => {
    const liste = zweiAbrechnungen()
    const z = feldmassZurRechnung(liste, 'RE-2')!
    const t = text(erzeugeFeldmassAnlagePdf({ z, liste, kopf }))
    expect(t).toContain('Feldma')
    expect(t).toContain('RE-2')
    expect(t).toContain('ZA-02')
    expect(t).toContain('bereits abgerechnet')
    expect(t).toContain('16,97')
    expect(t).toContain('9,73')
    expect(t).toContain('4,84')
    expect(t).toContain('21,81')
    expect(t).toContain('47,47')
    expect(t).toContain('10,28')
  })
  it('hängt sich als eigene Seite hinter die Rechnung', () => {
    const liste = zweiAbrechnungen()
    const z = feldmassZurRechnung(liste, 'RE-2')!
    const doc = new jsPDF()
    erzeugeFeldmassAnlagePdf({ z, liste, kopf }, { anhaengenAn: doc })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
  })
  it('Browser-Rechnung bekommt die Feldmaß-Anlage, auch ohne Zusammenstellung zum Aufmaß', async () => {
    const liste = zweiAbrechnungen()
    const z = feldmassZurRechnung(liste, 'RE-2')!
    const doc = new jsPDF()
    const n = await anlageAnRechnungHaengen(doc, 'id', async () => ({ success: true, vorhanden: false, feldmass: { z, liste, kopf } }))
    expect(n).toBe(2)
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
  })
})
