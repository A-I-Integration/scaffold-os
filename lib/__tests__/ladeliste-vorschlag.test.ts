import { describe, it, expect } from 'vitest'
import { ladeVorschlag } from '@/lib/ladeliste-vorschlag'
import { leseZeilen } from '@/lib/schnellaufmass'
import { baueScaffoldInput } from '@/lib/aufmass-scaffold-input'
import { calculateScaffoldMaterial } from '@/lib/calculations/scaffold-engine'

describe('Vorschlag für die Ladeliste aus dem Aufmaß', () => {
  it('rechnet eine Flächenposition genau wie das Aufmaß nach Fassaden', () => {
    const v = ladeVorschlag(leseZeilen([{ text: 'Fassadengerüst Nord', art: 'flaeche', laenge: 20, hoehe: 8 }]), { systemId: 'layher-speedyscaf', feldlaengeM: 2.57 })
    const direkt = calculateScaffoldMaterial(baueScaffoldInput({}, { laenge: '20', hoehe: '8' }, { system: 'layher-speedyscaf', feldlange: '2.57' }, {}) as never).materialList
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

import { wahlNormal } from '@/lib/ladeliste-vorschlag'
import { GERUEST_SYSTEME, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'
describe('Vorschlag: Gerüstsystem und Feldlänge sind wählbar', () => {
  const zeilen = leseZeilen([{ text: 'Fassade', art: 'flaeche', laenge: 30, hoehe: 8 }])
  it('ohne Wahl gilt der Standard der Software, eine fremde Feldlänge fällt auf den Standard des Systems zurück', () => {
    expect(wahlNormal().systemId).toBe(STANDARD_SYSTEM_ID)
    expect(wahlNormal({ systemId: 'gibt-es-nicht' }).systemId).toBe(STANDARD_SYSTEM_ID)
    const layher = GERUEST_SYSTEME.find((s) => s.id === 'layher-speedyscaf')!
    expect(wahlNormal({ systemId: layher.id, feldlaengeM: 9.99 })).toEqual({ systemId: layher.id, feldlaengeM: layher.standardFeldlangeM })
  })
  it('jedes System der Auswahl ergibt einen Vorschlag', () => {
    for (const s of GERUEST_SYSTEME) expect(ladeVorschlag(zeilen, { systemId: s.id }).positionen.length, s.id).toBeGreaterThan(0)
  })
  it('die gewählte Feldlänge bestimmt die Mengen: längere Felder brauchen weniger Rahmen', () => {
    const s = GERUEST_SYSTEME.find((x) => x.feldlangenM.length > 1)!
    const kurz = Math.min(...s.feldlangenM), lang = Math.max(...s.feldlangenM)
    const rahmen = (f: number) => ladeVorschlag(zeilen, { systemId: s.id, feldlaengeM: f }).positionen.filter((p) => /^RA-/.test(p.articleNumber || '')).reduce((n, p) => n + p.quantity, 0)
    expect(rahmen(kurz)).toBeGreaterThan(rahmen(lang))
  })
})
