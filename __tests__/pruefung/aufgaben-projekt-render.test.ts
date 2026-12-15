import { describe, it, expect, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AufgabenEntwurf from '@/components/AufgabenEntwurf'
import ProjektAufgaben from '@/components/aufmaß/ProjektAufgaben'
import NeueAnfrageDialog from '@/components/NeueAnfrageDialog'

describe('Aufgaben bei Anfrage und Projekt', () => {
  it('Entwurf zeigt Zeilen, Vorschläge und eigene Aufgabe', () => {
    const html = renderToStaticMarkup(createElement(AufgabenEntwurf, { liste: [{ titel: 'Genehmigung einholen', zugewiesen_an: '', faellig: '' }], onChange: () => {}, personen: [{ id: 'p1', name: 'Petra' }] }))
    expect(html).toContain('data-testid="aufgaben-entwurf-zeile"')
    expect(html).toContain('Genehmigung einholen')
    expect(html).toContain('Petra')
    expect(html).toContain('data-testid="aufgabe-neu"')
  })
  it('ohne Personenliste gibt es kein Auswahlfeld (nur eigene Aufgaben)', () => {
    const html = renderToStaticMarkup(createElement(AufgabenEntwurf, { liste: [{ titel: 'A', zugewiesen_an: '', faellig: '' }], onChange: () => {}, personen: [] }))
    expect(html).not.toContain('data-testid="aufgabe-person"')
  })
  it('Projektblock hat Anker und Überschrift', () => {
    const html = renderToStaticMarkup(createElement(ProjektAufgaben, { projektId: 'x', projekt: { name: 'Muster' } }))
    expect(html).toContain('id="cockpit-aufgaben"')
    expect(html).toContain('Aufgaben zum Projekt')
  })
  it('Dialog Neue Anfrage enthält den Abschnitt Aufgaben', () => {
    const html = renderToStaticMarkup(createElement(NeueAnfrageDialog, { onZu: () => {} } as never))
    expect(html).toContain('Aufgaben (optional)')
  })
  it('Dialog Neue Anfrage: erst Kunde / Firma, darunter der Ansprechpartner (Hauptkontakt)', () => {
    const html = renderToStaticMarkup(createElement(NeueAnfrageDialog, { onZu: () => {} } as never))
    expect(html).toContain('Kunde / Firma')
    expect(html).toContain('Telefon der Firma')
    expect(html).toContain('E-Mail der Firma')
    expect(html).toContain('data-testid="anfrage-ansprechpartner"')
    expect(html).toContain('als Hauptkontakt angelegt')
    expect(html.indexOf('Kunde / Firma')).toBeLessThan(html.indexOf('data-testid="anfrage-ansprechpartner"'))
  })
})
