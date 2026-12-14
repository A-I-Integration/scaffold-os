import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ProjektAbrechnung from '@/components/aufmaß/ProjektAbrechnung'

// Rauchtest (Server-Rendering, ohne Laden): Der Block „Abrechnung“ im Projekt-Cockpit.
const render = (projekt: { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }, darfBuero = true) =>
  renderToStaticMarkup(createElement(ProjektAbrechnung, { projektId: '11111111-1111-4111-8111-111111111111', projekt, darfBuero }))

describe('Abrechnung im Projekt', () => {
  it('ohne Büro-Rolle wird nichts angezeigt', () => {
    expect(render({ name: 'Ahaus', data: {}, customer_id: 'k1' }, false)).toBe('')
  })
  it('ohne Kunden: Hinweis mit Weg zu Schritt 1, keine Rechnungsknöpfe', () => {
    const html = render({ name: 'Merola', data: {}, customer_id: null })
    expect(html).toContain('id="cockpit-abrechnung"')
    expect(html).toContain('Für eine Rechnung fehlt der Kunde am Projekt.')
    expect(html).toContain('/aufmass/schritt1?id=11111111-1111-4111-8111-111111111111')
    expect(html).not.toContain('data-testid="abrechnung-knoepfe"')
  })
  it('mit Kunden: kein Hinweis; Rechnungen zu diesem Projekt werden angeboten', () => {
    const html = render({ name: 'Ahaus', data: {}, customer_id: 'k1' })
    expect(html).not.toContain('fehlt der Kunde')
    expect(html).toContain('Rechnungen zu diesem Projekt')
  })
  it('offenes Nachaufmaß: Hinweis, dass die Rechnung noch mit dem Angebots-Aufmaß rechnet', () => {
    const na = { angelegtAm: '2026-12-10T08:00:00Z', step2: { laenge: '20' }, stand: 'offen' }
    const html = render({ name: 'Ahaus', data: { nachaufmass: na }, customer_id: 'k1' })
    expect(html).toContain('Das Nachaufmaß vom 10.12.2026 ist noch nicht entschieden.')
    const ersetzt = render({ name: 'Ahaus', data: { nachaufmass: { ...na, stand: 'ersetzt', entschiedenAm: '2026-12-11T08:00:00Z' } }, customer_id: 'k1' })
    expect(ersetzt).toContain('rechnen mit dem Nachaufmaß vom 10.12.2026')
    expect(ersetzt).not.toContain('noch nicht entschieden')
  })
})
