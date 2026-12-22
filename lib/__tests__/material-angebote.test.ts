import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { filtereAngebote, kundenLink, mieteZuZeile, sortiereAngebote, standText, verkaufZuZeile } from '../material-angebote'
import { verkaufStatusText } from '../herstellerverkauf'

const kid = '11111111-1111-4111-8111-111111111111'
const verkauf = (extra = {}) => verkaufZuZeile({ id: 'v1', nummer: 'MV-2026-00001', customer_id: kid, customer_name: 'Berthold Lösing GmbH & Co. KG', verkaufsdatum: '2026-12-22', netto: '4757.43', created_at: '2026-12-22T09:00:00Z', ...extra })
const miete = (extra = {}) => mieteZuZeile({ id: 'm1', nummer: 'MR-2026-00002', customer_id: kid, customer_name: 'Muster GmbH', netto_vorschau: 120, created_at: '2026-12-21T09:00:00Z', ...extra })

describe('Material-Angebote', () => {
  it('Verkauf: ohne Angebotsstand = Entwurf, mit Stand = versendet bzw. Entscheidung', () => {
    expect(standText(verkauf())).toBe('Entwurf')
    expect(standText(verkauf({ angebot_status: 'versendet', angebot_versendet_am: '2026-12-22T10:00:00Z' }))).toBe('Versendet')
    expect(standText(verkauf({ angebot_status: 'angenommen' }))).toBe('Angenommen')
    expect(standText(verkauf({ angebot_status: 'abgelehnt' }))).toBe('Abgelehnt')
    expect(verkauf().netto).toBeCloseTo(4757.43, 2)
  })
  it('Miete: verschickt, sobald angeboten_am gesetzt ist', () => {
    expect(standText(miete())).toBe('Entwurf')
    expect(standText(miete({ angeboten_am: '2026-12-22T10:00:00Z' }))).toBe('Versendet')
  })
  it('Sortierung: Offenes zuerst, dann neueste', () => {
    const l = sortiereAngebote([verkauf({ angebot_status: 'versendet', angebot_versendet_am: 'x' }), miete(), verkauf({ id: 'v2', nummer: 'MV-2026-00002', verkaufsdatum: '2026-12-23' })])
    expect(l.map((z) => z.nummer)).toEqual(['MV-2026-00002', 'MR-2026-00002', 'MV-2026-00001'])
  })
  it('Filter nach Art und Suchtext', () => {
    const l = [verkauf(), miete()]
    expect(filtereAngebote(l, '', 'miete').map((z) => z.art)).toEqual(['miete'])
    expect(filtereAngebote(l, 'lösing', 'alle')).toHaveLength(1)
    expect(filtereAngebote(l, 'mr-2026', 'alle')).toHaveLength(1)
  })
  it('Link führt zum Angebot beim Kunden; ohne Kunde kein Link', () => {
    expect(kundenLink(verkauf())).toBe(`/kunden/${kid}?verkauf=v1&tab=angebote`)
    expect(kundenLink(miete())).toBe(`/kunden/${kid}?tab=mvermietung`)
    expect(kundenLink(verkauf({ customer_id: null }))).toBeNull()
  })
  it('Lager-Verkauf zeigt nach dem Versand „Entwurf (Angebot versendet)“, sonst unverändert', () => {
    expect(verkaufStatusText('lager', 'entwurf', 'versendet')).toBe('Entwurf (Angebot versendet)')
    expect(verkaufStatusText('lager', 'entwurf', null)).toBe('Entwurf')
    expect(verkaufStatusText('lager', 'abgerechnet', 'versendet')).toBe('Abgerechnet')
  })
  it('Verdrahtung: Seite, Kundenseite und API', () => {
    expect(readFileSync('app/anfragen-angebote/page.tsx', 'utf8')).toContain('<MaterialAngebote />')
    expect(readFileSync('app/kunden/[id]/page.tsx', 'utf8')).toContain("aktion: 'versendet'")
    const api = readFileSync('app/api/material-angebote/route.ts', 'utf8')
    expect(api).toContain('pruefeRolle(ROLLEN.ADMIN_DISPO)')
    expect(api).toContain('angebot_status.is.null,angebot_status.eq.versendet')
    expect(api).not.toContain("status: 'angeboten'")
  })
})
