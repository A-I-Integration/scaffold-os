import { describe, expect, it } from 'vitest'
import { mailEntwurf, naechsterStatus } from '@/lib/fremdangebot-status'

describe('Status Nachunternehmer-Angebot', () => {
  it('beauftragen nur aus Entwurf', () => {
    expect(naechsterStatus('entwurf', 'beauftragen')).toEqual({ ok: true, status: 'beauftragt' })
    expect(naechsterStatus('beauftragt', 'beauftragen').ok).toBe(false)
    expect(naechsterStatus('freigemeldet', 'beauftragen').ok).toBe(false)
  })
  it('freimelden erst nach Beauftragung', () => {
    expect(naechsterStatus('entwurf', 'freimelden')).toMatchObject({ ok: false })
    expect(naechsterStatus('beauftragt', 'freimelden')).toEqual({ ok: true, status: 'freigemeldet' })
    expect(naechsterStatus('freigemeldet', 'freimelden').ok).toBe(false)
  })
  it('zurücksetzen nur wenn nicht Entwurf', () => {
    expect(naechsterStatus('freigemeldet', 'zuruecksetzen')).toEqual({ ok: true, status: 'entwurf' })
    expect(naechsterStatus('entwurf', 'zuruecksetzen').ok).toBe(false)
  })
  it('Mailentwurf nennt Bezeichnung, Baustelle, Nummer', () => {
    const m = mailEntwurf('beauftragen', { bezeichnung: 'Personenauffangnetze', baustelle: 'Halle 7', angebotsnummer: 'A-1' })
    expect(m.betreff).toContain('Personenauffangnetze')
    expect(m.nachricht).toContain('Halle 7')
    expect(m.nachricht).toContain('A-1')
    expect(mailEntwurf('freimelden', { bezeichnung: 'X', baustelle: null }).nachricht).toContain('Demontage')
  })
})

import { nochZuBeauftragen } from '@/lib/fremdangebot-status'
describe('nochZuBeauftragen', () => {
  it('liefert nur Angebote im Entwurf, fehlender Status zählt als Entwurf', () => {
    const l = [{ id: 'a', status: 'entwurf' }, { id: 'b', status: 'beauftragt' }, { id: 'c', status: 'freigemeldet' }, { id: 'd' }, { id: 'e', status: null }]
    expect(nochZuBeauftragen(l).map((x) => x.id)).toEqual(['a', 'd', 'e'])
  })
  it('verträgt leere Eingaben', () => { expect(nochZuBeauftragen(undefined)).toEqual([]); expect(nochZuBeauftragen(null)).toEqual([]) })
})
