import { describe, it, expect } from 'vitest'
import { makerZuGebaeude, pruefeMakerEingabe, makerGewicht, makerGrundriss, makerVorlage, makerKantenIndex, makerFormGrundriss, MAKER_VORLAGEN, MAKER_RUND_START, MAKER_VORNRUND_START, type MakerEingabe } from '../maker'
import { generateCADModel } from '@/lib/calculations/cad-engine'
import { STANDARD_SYSTEM_ID, findeSystem } from '@/lib/calculations/geruest-systeme'
import { normalisiereUmriss, umrissKanten, umrissFlaecheSigned } from '@/lib/calculations/cad-umriss'

const sys = findeSystem(STANDARD_SYSTEM_ID)!
const basis: MakerEingabe = { systemId: STANDARD_SYSTEM_ID, waende: makerVorlage('rechteck'), hoeheM: 6, breiteM: sys.rahmenBreitenM[0], treppe: true }
const modell = (e: MakerEingabe) => generateCADModel(makerZuGebaeude(e), e.systemId, e.breiteM)
const flaeche = (e: MakerEingabe) => Math.abs(umrissFlaecheSigned(makerGrundriss(e.waende).punkte))

describe('Gerüst-Maker: Grundriss', () => {
  it('alle Vorlagen schließen sich und sind gültig', () => {
    for (const v of MAKER_VORLAGEN) {
      const e = { ...basis, waende: makerVorlage(v.id) }
      expect(makerGrundriss(e.waende).schlussLuecke, v.id).toBeNull()
      expect(pruefeMakerEingabe(e), v.id).toEqual([])
    }
  })
  it('Flächen der Vorlagen stimmen (Rechteck 80, L 68, U 12×9−4×5=88, T 12×4+4×5=68)', () => {
    expect(flaeche({ ...basis, waende: makerVorlage('rechteck') })).toBeCloseTo(80, 5)
    expect(flaeche({ ...basis, waende: makerVorlage('l-form') })).toBeCloseTo(68, 5)
    expect(flaeche({ ...basis, waende: makerVorlage('u-form') })).toBeCloseTo(88, 5)
    expect(flaeche({ ...basis, waende: makerVorlage('t-form') })).toBeCloseTo(68, 5)
  })
  it('Seitenlängen verschieden: Rechteck 10×8 → 12 m Vorderseite lässt den Grundriss offen und nennt die Sollänge', () => {
    const w = makerVorlage('rechteck'); w[0].laengeM = 12
    const m = pruefeMakerEingabe({ ...basis, waende: w })
    expect(m.length).toBe(1)
    expect(m[0]).toMatch(/schließt sich nicht/)
    expect(m[0]).toMatch(/Seite 1 10 m oder Seite 3 12 m/)
  })
  it('L-Form mit eigenen Längen je Seite (14 / 5 / 4 / 3 / 10 / 8) ist gültig und baubar', () => {
    const w = makerVorlage('l-form'); w[0].laengeM = 14; w[4].laengeM = 10
    const e = { ...basis, waende: w }
    expect(pruefeMakerEingabe(e)).toEqual([])
    expect(modell(e).fieldCount).toBeGreaterThan(0)
  })
  it('weitere Seite: aus dem Rechteck wird mit zwei zusätzlichen Seiten eine L-Form (6 Seiten, Innenecke)', () => {
    const w = makerVorlage('rechteck')
    // Seite 2 (8 m) teilen: 5 m, Ecke innen, 3 m versetzt … entspricht der L-Vorlage
    const l = [w[0], { ...w[1], laengeM: 5 }, { laengeM: 4, ecke: 'innen' as const, geruest: true }, { laengeM: 3, ecke: 'aussen' as const, geruest: true }, { laengeM: 6, ecke: 'aussen' as const, geruest: true }, w[3]]
    expect(pruefeMakerEingabe({ ...basis, waende: l })).toEqual([])
  })
  it('zu kleine Grundfläche wird gemeldet', () => {
    const w = makerVorlage('rechteck'); w[0].laengeM = 1; w[2].laengeM = 1; w[1].laengeM = 3; w[3].laengeM = 3
    expect(pruefeMakerEingabe({ ...basis, waende: w }).join(' ')).toMatch(/Grundfläche/)
  })
  it('Vorschlag schließt den Grundriss tatsächlich', () => {
    const w = makerVorlage('l-form'); w[4].laengeM = 9
    const g = makerGrundriss(w)
    expect(g.vorschlaege.length).toBeGreaterThan(0)
    const v = g.vorschlaege[0]; const w2 = w.map((x) => ({ ...x })); w2[v.seite - 1].laengeM = v.laengeM
    expect(makerGrundriss(w2).schlussLuecke).toBeNull()
  })
  it('Kantenindex: Wand i entspricht der Engine-Kante mit gleichen Endpunkten (Spiegelung wie in makerZuGebaeude)', () => {
    for (const v of MAKER_VORLAGEN) {
      const g = makerGrundriss(makerVorlage(v.id))
      const punkte = g.punkte.map((p) => ({ x: p.x, z: -p.z }))
      const norm = normalisiereUmriss(punkte)
      const kanten = umrissKanten(norm)
      const idx = makerKantenIndex(punkte)
      const n = punkte.length
      for (let i = 0; i < n; i++) {
        const a = punkte[i], b = punkte[(i + 1) % n]
        const k = kanten[idx(i)]
        const gleich = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.abs(p.x - q.x) < 0.011 && Math.abs(p.z - q.z) < 0.011
        const k0 = (k as unknown as { a?: { x: number; z: number }; von?: { x: number; z: number } })
        const von = k0.a ?? k0.von!
        expect(gleich(von, a) || gleich(von, b), `${v.id} Wand ${i}`).toBe(true)
      }
    }
  })
})

describe('Gerüst-Maker: Modell', () => {
  it('gültige Eingabe: Modell mit Feldern; Rechteck-Vorlage', () => {
    expect(pruefeMakerEingabe(basis)).toEqual([])
    expect(modell(basis).fieldCount).toBeGreaterThan(0)
  })
  it('Gerüst nur an Seite 1: weniger Felder als an allen vier Seiten', () => {
    const w = makerVorlage('rechteck').map((x, i) => ({ ...x, geruest: i === 0 }))
    const nur1 = modell({ ...basis, waende: w }).fieldCount
    const alle = modell(basis).fieldCount
    expect(nur1).toBeGreaterThan(0)
    expect(nur1).toBeLessThan(alle)
  })
  it('Gerüst nur an Seite 1 liegt vorne (größtes z) – unabhängig von der Drehrichtung', () => {
    const w = makerVorlage('rechteck').map((x, i) => ({ ...x, geruest: i === 0 }))
    const m = modell({ ...basis, waende: w })
    const zs = m.components3D.filter((c) => c.type === 'frame').map((c) => c.position[2])
    expect(zs.length).toBeGreaterThan(0)
    expect(Math.min(...zs)).toBeGreaterThan(-3)
  })
  it('L-Form: mehr Seiten, mehr Felder als das umschließende Rechteck-Einzelseiten nicht erreichen; Treppe baubar', () => {
    const e = { ...basis, waende: makerVorlage('l-form') }
    const m = modell(e)
    expect(m.fieldCount).toBeGreaterThan(modell({ ...basis, waende: makerVorlage('rechteck').map((x, i) => ({ ...x, geruest: i < 2 })) }).fieldCount)
    expect(m.components3D.some((c) => c.type === 'stair')).toBe(true)
  })
  it('Treppe aus → keine Treppenbauteile', () => {
    expect(modell({ ...basis, treppe: false }).components3D.filter((c) => c.type === 'stair').length).toBe(0)
  })
  it('Flachdach: Gerüst reicht wie bisher bis zur Gebäudehöhe (Höhe 8 → 4 Lagen)', () => {
    expect(modell({ ...basis, hoeheM: 8 }).levelCount).toBe(4)
  })
})

describe('Gerüst-Maker: Prüfung', () => {
  it('meldet unbrauchbare Eingaben', () => {
    expect(pruefeMakerEingabe({ ...basis, hoeheM: 0 }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, breiteM: 9.99 }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, systemId: 'gibt-es-nicht' }).length).toBeGreaterThan(0)
    expect(pruefeMakerEingabe({ ...basis, waende: basis.waende.map((x) => ({ ...x, geruest: false })) }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, waende: basis.waende.slice(0, 3) }).length).toBeGreaterThan(0)
    const nan = makerVorlage('rechteck'); nan[1].laengeM = NaN
    expect(pruefeMakerEingabe({ ...basis, waende: nan }).length).toBe(1)
  })
  it('Gewicht: Positionen ohne Gewicht zählen nicht mit', () => {
    expect(makerGewicht([{ quantity: 2, weightKg: 10 }, { quantity: 5, weightKg: 0 }])).toEqual({ kg: 20, ohneGewicht: 1 })
  })
})

describe('Gerüst-Maker: rund und vorn rund', () => {
  const rund: MakerEingabe = { ...basis, form: 'rund', rund: { ...MAKER_RUND_START } }
  const vorn: MakerEingabe = { ...basis, form: 'vornrund', vornrund: { ...MAKER_VORNRUND_START, geruest: { ...MAKER_VORNRUND_START.geruest } } }
  it('Rund: gültig, Modell mit Feldern rundum, Gebäudemaße = Durchmesser', () => {
    expect(pruefeMakerEingabe(rund)).toEqual([])
    const g = makerZuGebaeude(rund)
    expect(g.lengthM).toBeCloseTo(10, 5); expect(g.widthM).toBeCloseTo(10, 5)
    expect(modell(rund).fieldCount).toBeGreaterThanOrEqual(12)
  })
  it('Rund: mehr Kanten → mehr Felder; Durchmesser und Kanten werden geprüft', () => {
    const wenig = modell({ ...rund, rund: { durchmesserM: 10, kanten: 8 } }).fieldCount
    const viel = modell({ ...rund, rund: { durchmesserM: 10, kanten: 24 } }).fieldCount
    expect(viel).toBeGreaterThan(wenig)
    expect(pruefeMakerEingabe({ ...rund, rund: { durchmesserM: 1, kanten: 12 } }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...rund, rund: { durchmesserM: 10, kanten: 4 } }).length).toBe(1)
  })
  it('Vorn rund: gültig; Kanten sind Rückseite, rechts, Bogen, links; Maße Breite × (gerade + Radius)', () => {
    expect(pruefeMakerEingabe(vorn)).toEqual([])
    const fg = makerFormGrundriss(vorn)!
    expect(fg.punkte.length).toBe(11)
    const zaehl = (g: string) => fg.gruppen.filter((x) => x === g).length
    expect([zaehl('rueck'), zaehl('rechts'), zaehl('links'), zaehl('bogen')]).toEqual([1, 1, 1, 8])
    const g = makerZuGebaeude(vorn)
    expect(g.lengthM).toBeCloseTo(8, 5); expect(g.widthM).toBeCloseTo(10, 5)
  })
  it('Vorn rund: nur Bogen eingerüstet → weniger Felder als rundum; keine Seite → Meldung', () => {
    const nurBogen: MakerEingabe = { ...vorn, vornrund: { ...vorn.vornrund!, geruest: { bogen: true, rueck: false, links: false, rechts: false } } }
    expect(modell(nurBogen).fieldCount).toBeGreaterThan(0)
    expect(modell(nurBogen).fieldCount).toBeLessThan(modell(vorn).fieldCount)
    expect(pruefeMakerEingabe({ ...vorn, vornrund: { ...vorn.vornrund!, geruest: { bogen: false, rueck: false, links: false, rechts: false } } }).length).toBe(1)
  })
  it('Vorn rund: Gerüst nur am Bogen steht vorn (größtes z), nicht hinten', () => {
    const nurBogen: MakerEingabe = { ...vorn, vornrund: { ...vorn.vornrund!, geruest: { bogen: true, rueck: false, links: false, rechts: false } } }
    const m = modell(nurBogen)
    const zs = m.components3D.filter((c) => c.type === 'frame').map((c) => c.position[2])
    const alle = modell(vorn).components3D.filter((c) => c.type === 'frame').map((c) => c.position[2])
    expect(Math.min(...zs)).toBeGreaterThan(Math.min(...alle) + 3)
  })
  it('Vorn rund: Treppe und Höhe wie beim eckigen Gebäude', () => {
    expect(modell({ ...vorn, hoeheM: 8 }).levelCount).toBe(4)
    expect(modell(vorn).components3D.some((c) => c.type === 'stair')).toBe(true)
  })
})
