import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MaterialBlock from '@/components/aufmaß/MaterialBlock'

// Rauchtest (Server-Rendering, ohne Laden): Der Block „Material für das Lager“ im Projekt-Cockpit.
const render = (data: Record<string, unknown>, darfLager = true) =>
  renderToStaticMarkup(createElement(MaterialBlock, { projektId: 'p1', projekt: { name: 'Ahaus', adresse: 'Markt 5', data }, darfLager }))
const ki = { materialList: [{ name: 'Rahmen', quantity: 10, unit: 'Stk' }, { name: 'Belag', quantity: 4, unit: 'Stk' }] }

describe('Material für das Lager im Projekt', () => {
  it('ohne berechnete Stückliste erscheint der Block nicht (die Ladeliste von Hand hat ihren eigenen)', () => {
    expect(render({})).toBe('')
    expect(render({ ladeliste: { positionen: [{ name: 'Kupplung', quantity: 4 }] } })).toBe('')
  })
  it('mit Stückliste: Stand, Verladeliste als PDF/Excel, ans Lager geben mit Aufbautag', () => {
    const html = render({ kiResult: ki })
    expect(html).toContain('id="cockpit-material"')
    expect(html).toContain('2 Artikel · 14 Stück')
    expect(html).toContain('data-testid="material-pdf"')
    expect(html).toContain('data-testid="material-excel"')
    expect(html).toContain('data-testid="material-an-lager"')
    expect(html).toContain('/materialmanager?projekt=p1')
  })
  it('schon beim Lager: Stand mit Aufbautag und „Zurücknehmen“ statt des Knopfes', () => {
    const html = render({ kiResult: ki, ladelisteLager: { anLagerAm: '2026-12-15T05:00:00.000Z', aufbauAm: '2026-12-18' } })
    expect(html).toContain('data-testid="material-lager-stand"')
    expect(html).toContain('data-testid="material-lager-zurueck"')
    expect(html).not.toContain('data-testid="material-an-lager"')
  })
  it('ohne Büro-Rolle: Liste und Verladeliste ja, ans Lager geben nein', () => {
    const html = render({ kiResult: ki }, false)
    expect(html).toContain('data-testid="material-pdf"')
    expect(html).not.toContain('data-testid="material-lager"')
  })
})
