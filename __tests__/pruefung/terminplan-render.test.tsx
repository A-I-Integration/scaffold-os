import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import TerminplanSeite from '@/app/terminplan/page'

describe('Terminplan-Seite', () => {
  it('rendert Menüleiste, Mini-Monat, Ebenen und Zeitraster ohne Absturz', () => {
    const html = renderToStaticMarkup(<TerminplanSeite />)
    for (const id of ['terminplan-seite', 'terminplan-neu', 'terminplan-minimonat', 'terminplan-ebenen', 'terminplan-zeitraster', 'terminplan-ansicht-tag', 'terminplan-ansicht-woche', 'terminplan-ansicht-monat']) expect(html).toContain(id)
    expect(html).toContain('Meine Termine'); expect(html).toContain('Fahrzeugtermine'); expect(html).toContain('Einsätze'); expect(html).toContain('Aufgaben')
  })
})
