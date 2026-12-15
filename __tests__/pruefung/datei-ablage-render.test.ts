import { describe, it, expect } from 'vitest'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AnfrageBaustelleFelder from '@/components/AnfrageBaustelleFelder'
import DateiAblage from '@/components/DateiAblage'

// Rauchtest: Ablagefläche für Dateien im Dialog „Neue Anfrage“ und als Baustein
describe('Ablagefläche für Dateien', () => {
  it('die Baustellenfelder der neuen Anfrage haben eine Ablagefläche mit Dateifeld', () => {
    const html = renderToStaticMarkup(createElement(AnfrageBaustelleFelder, { wert: { name: '', adresse: '', beschreibung: '' } as never, onChange: () => {}, dateien: [], onDateien: () => {} }))
    expect(html).toContain('data-testid="anfrage-dateien"')
    expect(html).toContain('data-testid="anfrage-dateien-eingabe"')
    expect(html).toContain('hierher ziehen')
  })
  it('ohne onDateien gibt es keine Ablagefläche', () => {
    const html = renderToStaticMarkup(createElement(AnfrageBaustelleFelder, { wert: { name: '', adresse: '', beschreibung: '' } as never, onChange: () => {} }))
    expect(html).not.toContain('data-testid="anfrage-dateien"')
  })
  it('deaktiviert: Dateifeld gesperrt', () => {
    const html = renderToStaticMarkup(createElement(DateiAblage as ComponentType<Record<string, unknown>>, { accept: '.pdf', deaktiviert: true, onDateien: () => {} }, 'PDFs hierher'))
    expect(html).toContain('disabled')
    expect(html).toContain('opacity-50')
  })
})
