import { describe, it, expect } from 'vitest'
import { pruefeKalenderEintrag } from '../betriebskalender'

describe('Betriebskalender-Prüfung', () => {
  it('nimmt gültige Einträge an, ein einzelner Tag braucht nur „Von“', () => {
    expect(pruefeKalenderEintrag({ art: 'betriebsferien', bezeichnung: ' Sommer ', von: '2026-08-03', bis: '2026-08-14' })).toEqual({ ok: true, art: 'betriebsferien', bezeichnung: 'Sommer', von: '2026-08-03', bis: '2026-08-14' })
    expect(pruefeKalenderEintrag({ art: 'feiertag', bezeichnung: 'Heiligabend', von: '2026-12-24' })).toMatchObject({ ok: true, bis: '2026-12-24' })
  })
  it.each([
    [{ art: 'x', bezeichnung: 'a', von: '2026-08-03', bis: '2026-08-04' }, 'Art'],
    [{ art: 'feiertag', bezeichnung: ' ', von: '2026-08-03', bis: '2026-08-04' }, 'Bezeichnung'],
    [{ art: 'feiertag', bezeichnung: 'a', von: '2026-02-30', bis: '2026-03-01' }, 'Datum'],
    [{ art: 'feiertag', bezeichnung: 'a', von: '2026-08-05', bis: '2026-08-04' }, 'nicht vor'],
    [{ art: 'betriebsferien', bezeichnung: 'a', von: '2026-01-01', bis: '2026-12-31' }, '120 Tage'],
  ])('lehnt %j ab', (e, wort) => {
    const r = pruefeKalenderEintrag(e)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fehler).toContain(wort)
  })
})

import { lohnausgleichVorschlag } from '../betriebskalender'
import { arbeitstage, kalenderTage } from '../urlaubskonto'
describe('Lohnausgleich im Gerüstbau: 24.12. und 31.12. in den Betriebsferien', () => {
  const ferien = { art: 'betriebsferien', von: '2026-12-22', bis: '2027-01-10' }
  it('schlägt beide Tage vor, solange sie nicht als freier Tag eingetragen sind', () => {
    expect(lohnausgleichVorschlag([ferien])).toEqual([{ tag: '2026-12-24', bezeichnung: 'Heiligabend (Lohnausgleich)' }, { tag: '2026-12-31', bezeichnung: 'Silvester (Lohnausgleich)' }])
  })
  it('Winterferien 22.12.2026–10.01.2027: 12 Arbeitstage, mit den beiden freien Tagen 10', () => {
    expect(arbeitstage(ferien.von, ferien.bis).length).toBe(12)
    const mit = [ferien, { art: 'feiertag', von: '2026-12-24', bis: '2026-12-24' }, { art: 'feiertag', von: '2026-12-31', bis: '2026-12-31' }]
    expect(arbeitstage(ferien.von, ferien.bis, kalenderTage({ anspruch: [], kalender: mit as never }).frei).length).toBe(10)
    expect(lohnausgleichVorschlag(mit)).toEqual([])
  })
  it('nur was in den Betriebsferien liegt und ein Arbeitstag ist', () => {
    expect(lohnausgleichVorschlag([{ art: 'betriebsferien', von: '2026-12-28', bis: '2027-01-08' }]).map((v) => v.tag)).toEqual(['2026-12-31'])
    expect(lohnausgleichVorschlag([{ art: 'betriebsferien', von: '2027-07-19', bis: '2027-08-06' }])).toEqual([])
    // 2027: der 24.12. ist ein Freitag, der 31.12. ein Freitag; 2028: beide fallen auf Sonntag
    expect(lohnausgleichVorschlag([{ art: 'betriebsferien', von: '2028-12-18', bis: '2029-01-05' }])).toEqual([])
    expect(lohnausgleichVorschlag([{ art: 'feiertag', von: '2026-12-24', bis: '2026-12-24' }])).toEqual([])
  })
})
