import { describe, it, expect } from 'vitest'
import { angebotWege } from '@/lib/angebot-wege'

describe('Angebot zu einer Anfrage: Wege', () => {
  it('bietet Freies Angebot, Angebot aus LV, Angebot mit Aufmaß und KI-Angebot an', () => {
    const w = angebotWege({ id: 'p1', kundeId: 'k1' })
    expect(w.map((x) => x.art)).toEqual(['frei', 'lv', 'aufmass', 'ki'])
    expect(w[0].href).toBe('/freies-angebot/neu?projekt=p1&kunde=k1')
    expect(w[1].href).toBe('/freies-angebot/neu?projekt=p1&kunde=k1&lv=1')
    expect(w[2].href).toBe('/aufmass/cockpit/p1')
    expect(w[3].href).toBe('/aufmass/ki-angebot')
  })
  it('ohne Kunden ohne Vorbelegung, damit die Baustelle nicht ohne Kunden gesetzt wird', () => {
    expect(angebotWege({ id: 'p1' })[0].href).toBe('/freies-angebot/neu')
    expect(angebotWege({ id: 'p1' })[1].href).toBe('/freies-angebot/neu?lv=1')
  })
  it('öffnet ein vorhandenes Freies Angebot statt ein zweites anzulegen', () => {
    const f = angebotWege({ id: 'p1', kundeId: 'k1', freiesAngebot: { id: 'fa9' } })[0]
    expect(f.href).toBe('/freies-angebot/fa9')
    expect(f.titel).toBe('Freies Angebot öffnen')
    expect(angebotWege({ id: 'p1', kundeId: 'k1', freiesAngebot: { id: 'fa9' } })[1].href).toBe('/freies-angebot/fa9?lv=1')
  })
})
