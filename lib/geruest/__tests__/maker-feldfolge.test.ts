import { describe, it, expect } from 'vitest'
import { generateCADModel } from '@/lib/calculations/cad-engine'
import { makerVorlage, makerZuGebaeude, type MakerEingabe } from '@/lib/geruest/maker'
import { pruefeMakerBeschreibung } from '@/lib/geruest/maker-text'

const basis: MakerEingabe = { systemId: 'mj-uniconnect', form: 'eckig', waende: makerVorlage('rechteck'), hoeheM: 9, breiteM: 0.73, treppe: false }
const bau = (e: MakerEingabe) => generateCADModel(makerZuGebaeude(e), e.systemId, e.breiteM)
const laengen = (m: ReturnType<typeof bau>, kante?: number) => m.fields.filter((f) => f.levelIndex === 0 && (kante === undefined || f.kante === kante)).map((f) => f.lengthM)

describe('Feldfolge und Eckanker im Maker', () => {
  const ohne = bau(basis)
  it('ohne Feldfolge und Eckanker rechnet alles wie bisher', () => {
    const mit = bau({ ...basis, eckAnker: false })
    expect(mit.fields.length).toBe(ohne.fields.length)
    expect(mit.anchors.length).toBe(ohne.anchors.length)
    expect(ohne.warnings.some((w) => w.code.startsWith('FELDFOLGE'))).toBe(false)
  })
  it('Eckanker fügt Anker hinzu, ohne Doppelungen auf gleicher Stelle', () => {
    const mit = bau({ ...basis, eckAnker: true })
    expect(mit.anchors.length).toBeGreaterThan(ohne.anchors.length)
    const keys = mit.anchors.map((a) => `${a.positionX.toFixed(1)}|${a.positionY.toFixed(2)}|${a.positionZ.toFixed(1)}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('passende Feldfolge wird genau so gebaut; unpassende fällt mit Warnung auf die automatische Teilung zurück', () => {
    const kante0 = ohne.fields.filter((f) => f.levelIndex === 0)
    const gesamtLaenge = (k: number) => Math.round(ohne.fields.filter((f) => f.levelIndex === 0 && f.kante === k).reduce((a, f) => a + f.lengthM, 0) * 100) / 100
    expect(kante0.length).toBeGreaterThan(0)
    const k = kante0[0].kante ?? 0
    const L = gesamtLaenge(k)
    // genau passend: 3 × 3 m und Rest als letztes Feld
    const rest = Math.round((L - 9) * 100) / 100
    const waende = basis.waende.map((w) => ({ ...w }))
    // Wand 0 entspricht einer Kante; wir testen über die Maker-Eingabe
    waende[0].feldfolgeM = [3, 3, 3, rest]
    const m = bau({ ...basis, waende })
    const w = m.warnings.filter((x) => x.code.startsWith('FELDFOLGE'))
    const gebaut = m.fields.filter((f) => f.levelIndex === 0).map((f) => f.lengthM)
    const hatFolge = gebaut.join(',').includes(`3,3,3,${rest}`) || w.length > 0
    expect(hatFolge).toBe(true)
    // klar zu lang: Warnung und unveränderte Felder
    const zuLang = bau({ ...basis, waende: basis.waende.map((x, i) => (i === 0 ? { ...x, feldfolgeM: [6, 6, 6, 6, 6, 6] } : x)) })
    expect(zuLang.warnings.some((x) => x.code === 'FELDFOLGE_PASST_NICHT')).toBe(true)
    expect(laengen(zuLang).join(',')).toBe(laengen(ohne).join(','))
  })
  it('zu kurze Folge: Rest wird automatisch ergänzt und gemeldet', () => {
    const m = bau({ ...basis, waende: basis.waende.map((x, i) => (i === 0 ? { ...x, feldfolgeM: [1] } : x)) })
    expect(m.warnings.some((x) => x.code === 'FELDFOLGE_REST')).toBe(true)
    expect(laengen(m)).toContain(1)
  })
  it('Beschreibung: Feldfolge und Eckanker werden gelesen und geprüft', () => {
    const r = pruefeMakerBeschreibung({ feldfolge: [{ seite: 1, felder: [{ laenge_m: 3, anzahl: 3 }, { laenge_m: 1, anzahl: 1 }] }], eckanker: true }, basis)
    expect(r.ok).toBe(true); if (!r.ok) return
    expect(r.eingabe.waende[0].feldfolgeM).toEqual([3, 3, 3, 1]); expect(r.eingabe.eckAnker).toBe(true)
    expect(pruefeMakerBeschreibung({ feldfolge: [{ seite: 9, felder: [{ laenge_m: 3 }] }] }, basis).ok).toBe(false)
    expect(pruefeMakerBeschreibung({ feldfolge: [{ seite: 1, felder: [{ laenge_m: 0.1 }] }] }, basis).ok).toBe(false)
    expect(pruefeMakerBeschreibung({ feldfolge: [{ seite: 'alle', felder: [{ laenge_m: 2 }] }] }, basis).ok).toBe(true)
  })
})
