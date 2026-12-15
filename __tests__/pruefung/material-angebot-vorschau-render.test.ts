import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MaterialAngebotPanel from '@/components/kunden/MaterialAngebotPanel'

const verkauf = {
  nummer: 'MV-2026-00003', status: 'entwurf' as const, customer_name: 'TRI-KMS', customer_address: 'Musterstr. 1\n48691 Vreden', ansprechpartner: null,
  verkaufsdatum: '2026-12-14', tax_rate: 19, bemerkung: null, positions: [], lieferzeit: null, hinweise: null,
}

describe('Angebots-Panel: Vorschau', () => {
  it('bietet Vorschau neben Download und Senden an; das Fenster ist erst nach dem Klick offen', () => {
    const html = renderToStaticMarkup(createElement(MaterialAngebotPanel, { verkauf, kunde: { id: 'k1', email: 'kontakt@tri-kms.de' } }))
    expect(html).toContain('data-testid="mv-angebot-vorschau"')
    expect(html).toContain('data-testid="mv-angebot-vorschau-mail"')
    expect(html).toContain('data-testid="mv-angebot-pdf"')
    expect(html).not.toContain('mv-angebot-vorschau-fenster')
  })
  it('Empfänger ist die E-Mail des gewählten Kunden', () => {
    const html = renderToStaticMarkup(createElement(MaterialAngebotPanel, { verkauf, kunde: { id: 'k1', email: 'kontakt@tri-kms.de' } }))
    expect(html).toContain('value="kontakt@tri-kms.de"')
    expect(html).toContain('value="Angebot MV-2026-00003"')
  })
  it('Anleitung für den Auftragsfall erscheint nur, wenn der Kunde angenommen hat', () => {
    const k = { id: 'k1', email: 'kontakt@tri-kms.de' }
    const ohne = renderToStaticMarkup(createElement(MaterialAngebotPanel, { verkauf, kunde: k }))
    const mit = renderToStaticMarkup(createElement(MaterialAngebotPanel, { verkauf, kunde: k, auftrag: true }))
    expect(ohne).not.toContain('mv-auftrag-anleitung')
    for (const id of ['mv-auftrag-anleitung', 'mv-anleitung-upload', 'mv-anleitung-senden']) expect(mit).toContain(`data-testid="${id}"`)
    expect(mit).toContain('Aufbau- und Verwendungsanleitung senden')
  })
})
