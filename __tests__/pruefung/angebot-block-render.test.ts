import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AngebotBlock from '@/components/aufmaß/AngebotBlock'

// Rauchtest (Server-Rendering, ohne Laden): Der Block „Angebot“ im Projekt-Cockpit.
const render = (data: Record<string, unknown>, darfBuero = true) =>
  renderToStaticMarkup(createElement(AngebotBlock, { projektId: 'p1', projekt: { name: 'Ahaus', data, customer_id: 'k1' }, darfBuero }))

describe('Angebot im Projekt', () => {
  it('ohne Berechnung: Hinweis und Weg zu Schritt 6, keine Versand-Knöpfe', () => {
    const html = render({})
    expect(html).toContain('id="cockpit-angebot"')
    expect(html).toContain('Noch keine Berechnung')
    expect(html).toContain('Angebot berechnen')
    expect(html).toContain('/aufmass/schritt6?id=p1')
    expect(html).not.toContain('data-testid="angebot-mail"')
  })
  it('mit Berechnung: Wert, Stand, Ansehen, PDF, Versand und Link zum Anpassen', () => {
    const html = render({ kiResult: { totalAreaM2: 120, suggestedPrice: 18076 }, preisModus: 'ki', angebotsStatus: 'versendet' })
    expect(html).toContain('18.076,00 € netto')
    expect(html).toContain('Kalkulation')
    expect(html).toContain('120 m²')
    expect(html).toContain('Angebot versendet')
    expect(html).toContain('data-testid="angebot-ansehen"')
    expect(html).toContain('data-testid="angebot-pdf"')
    expect(html).toContain('data-testid="angebot-mail"')
    expect(html).toContain('Zusatzpositionen und Berechnung (Schritt 6)')
  })
  it('„Kunde hat angenommen“ nur solange das Angebot nicht angenommen ist; danach das Lager-Ergebnis', () => {
    const offen = render({ kiResult: { totalAreaM2: 10, suggestedPrice: 100 }, angebotsStatus: 'versendet' })
    expect(offen).toContain('data-testid="angebot-annehmen"')
    const zu = render({ kiResult: { totalAreaM2: 10, suggestedPrice: 100 }, angebotsStatus: 'angenommen', lagerAutomatikErgebnis: { reserviert: [{ name: 'Rahmen', menge: 10, einheit: 'Stk' }], transportAngelegt: [], nichtGefunden: [], nichtGenugBestand: [], einheitenKonflikt: [] } })
    expect(zu).not.toContain('data-testid="angebot-annehmen"')
    expect(zu).toContain('Angebot angenommen')
    expect(zu).toContain('Lager und Fahrt nach Angebots-Annahme')
  })
  it('„Als versendet eintragen“ nur bei erstelltem Angebot mit Büro-Rolle; bei Versand mit Eintrag steht das Datum da', () => {
    const roh = { kiResult: { totalAreaM2: 10, suggestedPrice: 100 } }
    expect(render({ ...roh, angebotsStatus: 'erstellt' })).toContain('Als versendet eintragen')
    expect(render({ ...roh, angebotsStatus: 'erstellt' }, false)).not.toContain('data-testid="angebot-versand-eintragen"')
    expect(render({ ...roh, angebotsStatus: 'angenommen' })).not.toContain('data-testid="angebot-versand-eintragen"')
    const v = render({ ...roh, angebotsStatus: 'versendet', angebotVersand: { am: '2026-12-10', weg: 'Kundenportal' } })
    expect(v).toContain('versendet am 10.12.2026 · Kundenportal')
    expect(v).toContain('Versand ändern')
  })
  it('„Preis und Miete ändern“ nur mit Büro-Rolle und Berechnung', () => {
    expect(render({ kiResult: { totalAreaM2: 10, suggestedPrice: 100 } })).toContain('data-testid="angebot-preise"')
    expect(render({ kiResult: { totalAreaM2: 10, suggestedPrice: 100 } }, false)).not.toContain('data-testid="angebot-preise"')
    expect(render({})).not.toContain('data-testid="angebot-preise"')
  })
  it('ohne Büro-Rolle: ansehen und PDF ja, Versand nein', () => {
    const html = render({ kiResult: { totalAreaM2: 10, suggestedPrice: 100 } }, false)
    expect(html).toContain('data-testid="angebot-pdf"')
    expect(html).not.toContain('data-testid="angebot-mail"')
  })
})
