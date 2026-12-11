import { describe, it, expect } from 'vitest'
import { ladeVorschlag } from '@/lib/ladeliste-vorschlag'
import { leseZeilen } from '@/lib/schnellaufmass'
import { baueScaffoldInput } from '@/lib/aufmass-scaffold-input'
import { calculateScaffoldMaterial } from '@/lib/calculations/scaffold-engine'

describe('Vorschlag für die Ladeliste aus dem Aufmaß', () => {
  it('rechnet eine Flächenposition genau wie das Aufmaß nach Fassaden', () => {
    const v = ladeVorschlag(leseZeilen([{ text: 'Fassadengerüst Nord', art: 'flaeche', laenge: 20, hoehe: 8 }]))
    const direkt = calculateScaffoldMaterial(baueScaffoldInput({}, { laenge: '20', hoehe: '8' }, {}, {}) as never).materialList
    expect(v.abschnitte).toBe(1)
    expect(v.positionen.length).toBeGreaterThan(0)
    expect(v.positionen.map((p) => [p.articleNumber, p.quantity])).toEqual(direkt.filter((m) => m.quantity > 0).map((m) => [m.articleNumber, m.quantity]))
  })
  it('mehr Fläche braucht mehr Material; „Anzahl“ zählt als gleiche Abschnitte', () => {
    const summe = (roh: unknown[]) => ladeVorschlag(leseZeilen(roh)).positionen.reduce((s, p) => s + p.quantity, 0)
    const eine = summe([{ text: 'Giebel', art: 'flaeche', laenge: 10, hoehe: 6 }])
    const zwei = summe([{ text: 'Giebel', art: 'flaeche', laenge: 10, hoehe: 6, anzahl: 2 }])
    expect(zwei).toBeGreaterThan(eine)
    expect(ladeVorschlag(leseZeilen([{ text: 'Giebel', art: 'flaeche', laenge: 10, hoehe: 6, anzahl: 2 }])).abschnitte).toBe(2)
  })
  it('Stück, Länge und Pauschale ergeben keinen Vorschlag und werden gezählt', () => {
    const v = ladeVorschlag(leseZeilen([{ text: 'Treppenturm', art: 'stueck', anzahl: 1 }, { text: 'Auf- und Abbau', art: 'pauschal' }, { text: 'Konsole', art: 'laenge', laenge: 20 }]))
    expect(v).toEqual({ positionen: [], abschnitte: 0, ohneVorschlag: 3 })
  })
})
