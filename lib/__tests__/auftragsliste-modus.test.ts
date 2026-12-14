import { describe, it, expect } from 'vitest'
import { filtereZeilen, startFilterFuer, type AuftragsZeile } from '../auftragsliste'

const z = (id: string, phase: string): AuftragsZeile => ({ id, name: id, kunde: 'K', einsatzort: 'O', status: 'active', phase } as AuftragsZeile)
const liste = [z('a', 'anfrage'), z('b', 'angebot'), z('c', 'beauftragt'), z('d', 'aufbau'), z('e', ''), z('f', 'abgerechnet')]
const ids = (l: AuftragsZeile[]) => l.map((x) => x.id)

describe('Projektliste und Anfragen & Angebote (zwei Seiten, eine Tabelle)', () => {
  it('Projekte zeigen standardmäßig nur bestätigte Aufträge (inkl. ohne Phase und abgerechnet)', () => {
    expect(ids(filtereZeilen(liste, startFilterFuer('projekte')))).toEqual(['c', 'd', 'e', 'f'])
  })
  it('Anfragen & Angebote zeigen nur Anfrage und Angebot', () => {
    expect(ids(filtereZeilen(liste, startFilterFuer('anfragen')))).toEqual(['a', 'b'])
  })
  it('zusammen ist jede Zeile genau einmal sichtbar', () => {
    const alle = [...ids(filtereZeilen(liste, startFilterFuer('projekte'))), ...ids(filtereZeilen(liste, startFilterFuer('anfragen')))].sort()
    expect(alle).toEqual(ids(liste).sort())
  })
})
