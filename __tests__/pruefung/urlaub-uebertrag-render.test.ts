import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import UrlaubUebertragBlock from '@/components/personal/UrlaubUebertragBlock'

describe('Resturlaub-Block', () => {
  it('zeigt Eingabe, Speichern-Knopf und die Option für ganze Tage', () => {
    const html = renderToStaticMarkup(createElement(UrlaubUebertragBlock, { employeeId: '11111111-1111-4111-8111-111111111111' }))
    for (const id of ['urlaub-uebertrag-block', 'urlaub-uebertrag-jahr', 'urlaub-uebertrag-tage', 'urlaub-uebertrag-speichern', 'urlaub-rundung-ganz']) expect(html).toContain(`data-testid="${id}"`)
    expect(html).toContain('Resturlaub aus dem Vorjahr')
  })
})
