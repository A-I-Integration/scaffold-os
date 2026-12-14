import { describe, it, expect } from 'vitest'
import { angebotWechsel, artVon, darfAbrechnen, verkaufStatusText } from '@/lib/herstellerverkauf'
import { ROLE_ACCESS } from '@/lib/seiten-rollen'
import { bereinigeVerkaufPositionen } from '@/lib/materialverkauf'

describe('Herstellerverkauf: Angebotsablauf', () => {
  it('Rechnung gibt es beim Herstellerverkauf erst nach der Annahme', () => {
    expect(darfAbrechnen('hersteller', null).ok).toBe(false)
    expect(darfAbrechnen('hersteller', 'versendet').ok).toBe(false)
    expect(darfAbrechnen('hersteller', 'abgelehnt').ok).toBe(false)
    expect(darfAbrechnen('hersteller', 'angenommen').ok).toBe(true)
  })
  it('der Lager-Verkauf braucht kein Angebot und bleibt wie bisher', () => {
    expect(darfAbrechnen('lager', null).ok).toBe(true)
  })
  it('Annahme oder Ablehnung geht erst nach dem Versand', () => {
    expect(angebotWechsel(null, 'angenommen').ok).toBe(false)
    expect(angebotWechsel(null, 'abgelehnt').ok).toBe(false)
    expect(angebotWechsel(null, 'versendet')).toEqual({ ok: true, neu: 'versendet' })
    expect(angebotWechsel('versendet', 'angenommen')).toEqual({ ok: true, neu: 'angenommen' })
    expect(angebotWechsel('versendet', 'abgelehnt')).toEqual({ ok: true, neu: 'abgelehnt' })
  })
  it('eine Entscheidung lässt sich zurücknehmen, ohne Entscheidung nicht', () => {
    expect(angebotWechsel('angenommen', 'offen')).toEqual({ ok: true, neu: 'versendet' })
    expect(angebotWechsel('abgelehnt', 'offen')).toEqual({ ok: true, neu: 'versendet' })
    expect(angebotWechsel('versendet', 'offen').ok).toBe(false)
    expect(angebotWechsel(null, 'offen').ok).toBe(false)
  })
  it('fehlende Art (Verkäufe vor der Erweiterung) zählt als Lager', () => {
    expect(artVon(undefined)).toBe('lager'); expect(artVon(null)).toBe('lager'); expect(artVon('hersteller')).toBe('hersteller')
  })
  it('Statustexte', () => {
    expect(verkaufStatusText('hersteller', 'entwurf', null)).toContain('noch nicht versendet')
    expect(verkaufStatusText('hersteller', 'entwurf', 'angenommen')).toBe('Vom Kunden angenommen')
    expect(verkaufStatusText('lager', 'entwurf', null)).toBe('Entwurf')
    expect(verkaufStatusText('hersteller', 'abgerechnet', 'angenommen')).toBe('Abgerechnet')
  })
  it('die Seite ist nur für Admin und Disposition freigegeben', () => {
    expect(ROLE_ACCESS['/herstellerverkauf']).toEqual(['admin', 'disponent'])
  })
})

describe('Herstellernummern im Angebot', () => {
  it('Positionsnummern des Herstellerangebots bleiben erhalten (auch Unterpositionen), ungültige werden verworfen', () => {
    const p = bereinigeVerkaufPositionen([
      { inventory_id: '', ohne_lager: true, sku: '1', bezeichnung: 'A', einheit: 'Stk.', menge: 1, einzelpreis: 1, hersteller_pos: '10' },
      { inventory_id: '', ohne_lager: true, sku: '2', bezeichnung: 'B', einheit: 'Stk.', menge: 1, einzelpreis: 1, hersteller_pos: '10.1' },
      { inventory_id: '', ohne_lager: true, sku: '3', bezeichnung: 'C', einheit: 'Stk.', menge: 1, einzelpreis: 1, hersteller_pos: 'x<b>' },
    ])
    expect(p.map((x) => x.hersteller_pos)).toEqual(['10', '10.1', undefined])
  })
})
