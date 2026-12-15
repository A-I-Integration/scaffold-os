import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import StundenlohnBlock from '@/components/StundenlohnBlock'

describe('Stundenlohn-Block', () => {
  it('zeigt Überschrift und Mitarbeiterauswahl, ohne vorbelegte Löhne', () => {
    const html = renderToStaticMarkup(createElement(StundenlohnBlock, { employees: [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }] }))
    expect(html).toContain('Stundenlohn'); expect(html).toContain('Max Muster'); expect(html).toContain('– Mitarbeiter wählen –')
    expect(html).not.toContain('stundenlohn-verlauf'); expect(html).not.toContain('€ pro Stunde')
  })
})

describe('Stundenlohn-Block mit Gehalt', () => {
  it('Überschrift nennt Stundenlohn und Gehalt; die Auswahl der Lohnart erscheint erst mit gewähltem Mitarbeiter', () => {
    const ohne = renderToStaticMarkup(createElement(StundenlohnBlock, { employees: [{ id: 'e1', first_name: 'Max', last_name: 'Muster' }] }))
    expect(ohne).toContain('Stundenlohn und Gehalt'); expect(ohne).not.toContain('lohnart-wahl')
    const mit = renderToStaticMarkup(createElement(StundenlohnBlock, { employees: [], festerMitarbeiter: 'e1' }))
    expect(mit).toContain('lohnart-wahl'); expect(mit).toContain('Monatsgehalt'); expect(mit).toContain('Stundenlohn in € (z. B. 18,50)')
  })
})

