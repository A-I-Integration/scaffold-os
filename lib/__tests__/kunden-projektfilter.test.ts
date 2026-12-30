import { describe, it, expect } from 'vitest'
import { standGruppe, projektJahr, verfuegbareJahre, zaehleStand, filtereProjekte } from '../kunden-projektfilter'

const p = (id: string, created_at: string, data: unknown) => ({ id, created_at, data })
const liste = [
  p('1', '2026-02-01T10:00:00Z', { angebotsStatus: 'angenommen' }),
  p('2', '2026-03-01T10:00:00Z', { angebotsStatus: 'abgelehnt' }),
  p('3', '2025-11-01T10:00:00Z', { angebotsStatus: 'versendet' }),
  p('4', '2025-05-01T10:00:00Z', { angebotsStatus: 'versendet', nichtBeauftragt: { grund: 'absage_kunde' } }),
  p('5', '2025-06-01T10:00:00Z', null),
]
describe('Projektfilter beim Kunden', () => {
  it('Stand-Gruppen; nicht beauftragt hat Vorrang und ist von abgelehnt getrennt', () => {
    expect(liste.map((x) => standGruppe(x.data))).toEqual(['beauftragt', 'abgelehnt', 'offen', 'nicht_beauftragt', 'ohne_angebot'])
  })
  it('Jahre absteigend, ungültiges Datum ignoriert', () => {
    expect(verfuegbareJahre([...liste, p('x', 'kaputt', {})])).toEqual(['2026', '2025'])
    expect(projektJahr(undefined)).toBe('')
  })
  it('Zählung', () => {
    expect(zaehleStand(liste)).toEqual({ offen: 1, beauftragt: 1, abgelehnt: 1, nicht_beauftragt: 1, ohne_angebot: 1 })
  })
  it('Filter nach Jahr, Stand und beidem', () => {
    expect(filtereProjekte(liste, '2025', 'alle').map((x) => x.id)).toEqual(['3', '4', '5'])
    expect(filtereProjekte(liste, 'alle', 'abgelehnt').map((x) => x.id)).toEqual(['2'])
    expect(filtereProjekte(liste, '2025', 'nicht_beauftragt').map((x) => x.id)).toEqual(['4'])
    expect(filtereProjekte(liste, 'alle', 'alle')).toHaveLength(5)
  })
})
