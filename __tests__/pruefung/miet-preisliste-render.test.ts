import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MietPreislistePicker from '@/components/kunden/MietPreislistePicker'

describe('Mietpreisliste-Auswahl', () => {
  it('zeigt das Feld und den Knopf zum Pflegen; die Auswahl füllt sich erst nach dem Laden', () => {
    const html = renderToStaticMarkup(createElement(MietPreislistePicker, { tage: 5, onUebernehmen: () => {} }))
    expect(html).toContain('data-testid="vermietung-preisliste-panel"')
    expect(html).toContain('data-testid="vermietung-preisliste-pflege-toggle"')
    expect(html).not.toContain('vermietung-preisliste-uebernehmen')
  })
})
