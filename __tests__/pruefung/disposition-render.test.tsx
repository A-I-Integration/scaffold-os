import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import DispositionPage from '@/app/disposition/page'
import { NAV_GRUPPEN } from '@/components/shell/nav-config'

describe('Disposition Darstellung', () => {
  it('zeigt die Tabs oben und den Wochenplan mit 7 Tagen', () => {
    const html = renderToStaticMarkup(<DispositionPage />)
    for (const t of ['plan', 'baustellen', 'ressourcen', 'fahrten', 'touren', 'mitarbeiter', 'aufgaben']) expect(html).toContain(`data-testid="dispo-tab-${t}"`)
    expect(html).toContain('data-testid="dispo-plan"')
    expect((html.match(/data-testid="dispo-neu-/g) || []).length).toBe(7)
  })
  it('Menü hat den Eintrag Disposition', () => {
    const alle = (NAV_GRUPPEN as { eintraege: { href: string }[] }[]).flatMap((g) => g.eintraege.map((e) => e.href))
    expect(alle).toContain('/disposition')
  })
})

describe('Alte Seiten', () => {
  it('Menü zeigt nur noch die Disposition statt Planung, Wochenplanung und Touren', () => {
    const alle = (NAV_GRUPPEN as { eintraege: { href: string }[] }[]).flatMap((g) => g.eintraege.map((e) => e.href))
    for (const alt of ['/planung', '/wochenplanung', '/touren']) expect(alle).not.toContain(alt)
  })
})
