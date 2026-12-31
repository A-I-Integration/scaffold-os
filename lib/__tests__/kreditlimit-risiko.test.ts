import { describe, it, expect } from 'vitest'
import { beauftragtNichtAbgerechnet } from '../kreditlimit-risiko'
import { bonitaetHinweise } from '../kunden-bonitaet'

const beauftragt = { angebotsStatus: 'angenommen' }
const wert = (d: unknown) => Number((d as { wert?: number }).wert ?? 0)
const p = (id: string, data: Record<string, unknown>, name = id) => ({ id, name, data })

describe('beauftragt, noch nicht abgerechnet', () => {
  it('Rest = Angebot netto − abgerechnet netto', () => {
    const r = beauftragtNichtAbgerechnet([p('a', { ...beauftragt, wert: 10000 })], [{ project_id: 'a', status: 'offen', net_amount: 3000 }], wert)
    expect(r.summeNetto).toBe(7000)
    expect(r.posten[0]).toMatchObject({ angebotNetto: 10000, abgerechnetNetto: 3000, restNetto: 7000 })
  })
  it('zählt nur beauftragte Projekte, nicht offene, abgelehnte oder nicht beauftragte', () => {
    const projekte = [
      p('b', { ...beauftragt, wert: 1000 }),
      p('o', { angebotsStatus: 'versendet', wert: 5000 }),
      p('x', { angebotsStatus: 'abgelehnt', wert: 5000 }),
      p('n', { ...beauftragt, nichtBeauftragt: { grund: 'Preis' }, wert: 5000 }),
      p('k', { wert: 5000 }),
    ]
    expect(beauftragtNichtAbgerechnet(projekte, [], wert).summeNetto).toBe(1000)
  })
  it('stornierte Rechnungen zählen nicht, Gutschriften (negativ) mindern die Abrechnung', () => {
    const r = beauftragtNichtAbgerechnet([p('a', { ...beauftragt, wert: 10000 })], [
      { project_id: 'a', status: 'storniert', net_amount: 9000 },
      { project_id: 'a', status: 'offen', net_amount: 4000 },
      { project_id: 'a', status: 'offen', net_amount: -1000 },
    ], wert)
    expect(r.posten[0].abgerechnetNetto).toBe(3000)
    expect(r.summeNetto).toBe(7000)
  })
  it('voll oder mehr abgerechnet (Nachträge) ergibt keinen Rest und nie Minus', () => {
    const r = beauftragtNichtAbgerechnet([p('a', { ...beauftragt, wert: 1000 })], [{ project_id: 'a', status: 'bezahlt', net_amount: 1500 }], wert)
    expect(r.summeNetto).toBe(0)
    expect(r.posten).toEqual([])
  })
  it('Rechnungen anderer Projekte werden nicht angerechnet; beauftragt ohne Angebotswert wird gezählt, aber mit 0', () => {
    const r = beauftragtNichtAbgerechnet([p('a', { ...beauftragt, wert: 2000 }), p('z', { ...beauftragt })], [{ project_id: 'z', status: 'offen', net_amount: 500 }], wert)
    expect(r.summeNetto).toBe(2000)
    expect(r.ohneWert).toBe(1)
  })
  it('mehrere Projekte werden addiert und gerundet', () => {
    const r = beauftragtNichtAbgerechnet([p('a', { ...beauftragt, wert: 100.005 }), p('b', { ...beauftragt, wert: 200.1 })], [], wert)
    expect(r.summeNetto).toBe(300.11)
  })
})

describe('Kreditlimit mit beauftragten Leistungen', () => {
  it('Limit überschritten erst durch den Auftrag: Hinweis nennt beide Teile', () => {
    const h = bonitaetHinweise({ kreditlimit: 20000 }, 12000, 10000)
    expect(h[0].art).toBe('limit')
    expect(h[0].text).toContain('12.000,00 € offen')
    expect(h[0].text).toContain('10.000,00 € beauftragt')
    expect(h[0].text).toContain('22.000,00 €')
    expect(h[0].text).toContain('2.000,00 € darüber')
  })
  it('im Limit mit Auftrag: Stand mit beiden Beträgen', () => {
    const h = bonitaetHinweise({ kreditlimit: 20000 }, 5000, 10000)
    expect(h[0].art).toBe('ok')
    expect(h[0].text).toContain('15.000,00 €')
  })
  it('ohne Auftragswert verhält es sich wie vorher', () => {
    expect(bonitaetHinweise({ kreditlimit: 10000 }, 12500, 0)[0].text).toBe(bonitaetHinweise({ kreditlimit: 10000 }, 12500)[0].text)
    expect(bonitaetHinweise({ kreditlimit: 10000 }, 12500, null)[0].art).toBe('limit')
  })
  it('ohne Limit kein Hinweis, auch mit Auftrag', () => {
    expect(bonitaetHinweise({}, 0, 99999)).toEqual([])
  })
})
