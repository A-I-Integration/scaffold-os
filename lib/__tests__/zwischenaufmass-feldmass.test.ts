import { describe, it, expect } from 'vitest'
import { neuesZwischenaufmass, normalisiereZwischenaufmasse, neueMengeM2, markiereAbgerechnet, type Zwischenaufmass } from '../zwischenaufmass'
import { standAusFeldmass, feldKey } from '../feldmass-stand'
import { erzeugeZwischenaufmassPdf } from '../zwischenaufmass-pdf'
import type { Feldmass } from '../feldmass'

const f = (b: string, h: string) => ({ breite: b, hoehe: h })
const FM: Feldmass = { hoehenZuschlagM: '2,00', seiten: [{ name: 'Straßenseite', felder: [f('1,57', '6,20'), f('2,57', '6,20'), f('2,07', '8,20')], konsolen: [] }, { name: 'Rechte Seite', felder: [f('0,78', '6,20')], konsolen: [] }] }
const nur = (...k: string[]) => (x: string) => k.includes(x)
const text = (doc: ReturnType<typeof erzeugeZwischenaufmassPdf>) => Buffer.from((doc.output('datauristring') as string).split(',')[1], 'base64').toString('latin1')

describe('Zwischenaufmaß mit Feldmaß-Stand', () => {
  const s1 = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1)))
  const r1 = neuesZwischenaufmass([], { stichtag: '2026-11-04', flaecheM2: 25.66, feldmass: s1 }, 'a')
  it('speichert den Stand am Zwischenaufmaß und übersteht Speichern/Laden', () => {
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    const geladen = normalisiereZwischenaufmasse(JSON.parse(JSON.stringify([r1.eintrag])))
    expect(geladen[0].feldmass).toEqual(s1)
    expect(geladen[0].flaecheM2).toBe(25.66)
  })
  it('ohne Feldmaß bleibt alles wie bisher', () => {
    const r = neuesZwischenaufmass([], { stichtag: '2026-11-04', flaecheM2: 10 }, 'b')
    expect(r.ok && 'feldmass' in r.eintrag).toBe(false)
  })
  it('zweite Abrechnung: neu = Zuwachs gegenüber dem abgerechneten Stand', () => {
    if (!r1.ok) return
    const ab = markiereAbgerechnet([r1.eintrag], 'a', { id: 'r1', nummer: 'RE-1' }, '2026-11-05')
    const s2 = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1), feldKey(0, 'f', 2), feldKey(1, 'f', 0)))
    const r2 = neuesZwischenaufmass(ab, { stichtag: '2026-11-20', flaecheM2: 43.47, feldmass: s2 }, 'c')
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    const liste: Zwischenaufmass[] = [...ab, r2.eintrag]
    expect(neueMengeM2(r2.eintrag, liste)).toBe(17.81)
    const t = text(erzeugeZwischenaufmassPdf({ kunde: 'Muster GmbH', adresse: 'Musterweg 1', z: r2.eintrag, liste, ansicht: 'kumuliert' }))
    expect(t).toContain('Feldma')
    expect(t).toContain('Stra')
    expect(t).toContain('16,97')
    expect(t).toContain('bereits abgerechnet')
    expect(t).toContain('17,81')
    const einzel = text(erzeugeZwischenaufmassPdf({ kunde: 'Muster GmbH', adresse: 'Musterweg 1', z: r2.eintrag, liste, ansicht: 'einzel' }))
    expect(einzel).toContain('nur neu gestellte Felder')
    expect(einzel).toContain('16,97')
    expect(einzel).not.toContain('9,73')
  })
  it('Zwischenaufmaß ohne Feldmaß: PDF ohne Feldmaß-Abschnitt', () => {
    const r = neuesZwischenaufmass([], { stichtag: '2026-11-04', flaecheM2: 10 }, 'b')
    if (!r.ok) return
    expect(text(erzeugeZwischenaufmassPdf({ kunde: 'K', adresse: 'A', z: r.eintrag, liste: [r.eintrag], ansicht: 'kumuliert' }))).not.toContain('Feldma')
  })
})
