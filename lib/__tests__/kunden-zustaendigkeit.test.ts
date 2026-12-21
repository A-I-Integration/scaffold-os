import { describe, it, expect } from 'vitest'
import { VORGANGSARTEN, ansprechpartnerFuer, branchenAusFirma, normalisiereBranchen, normalisiereZustaendigkeit, zustaendigkeitText } from '../kunden-zustaendigkeit'

describe('Zuständigkeit je Ansprechpartner', () => {
  it('kennt sechs Vorgangsarten und bereinigt Listen', () => {
    expect(VORGANGSARTEN).toHaveLength(6)
    expect(normalisiereZustaendigkeit(['rechnung', 'Angebot', 'x', 'angebot', ''])).toEqual(['angebot', 'rechnung'])
    expect(normalisiereZustaendigkeit('auftrag,mahnung')).toEqual(['auftrag', 'mahnung'])
    expect(normalisiereZustaendigkeit(null)).toEqual([])
    expect(zustaendigkeitText(['rechnung', 'anfrage'])).toBe('Anfrage, Rechnung')
  })
  it('schlägt den Zuständigen vor, sonst den Hauptansprechpartner, sonst niemanden', () => {
    const k = [
      { id: 'a', name: 'Chef', is_primary: true, zustaendig_fuer: [] },
      { id: 'b', name: 'Buchhaltung', is_primary: false, zustaendig_fuer: ['rechnung', 'mahnung'] },
      { id: 'c', name: 'Einkauf', is_primary: false, zustaendig_fuer: ['angebot'] },
    ]
    expect(ansprechpartnerFuer(k, 'rechnung')).toMatchObject({ kontakt: { id: 'b' }, grund: 'zustaendig' })
    expect(ansprechpartnerFuer(k, 'angebot')).toMatchObject({ kontakt: { id: 'c' }, grund: 'zustaendig' })
    expect(ansprechpartnerFuer(k, 'baustelle')).toMatchObject({ kontakt: { id: 'a' }, grund: 'haupt' })
    expect(ansprechpartnerFuer([{ id: 'x', name: 'N', is_primary: false }], 'angebot')).toBeNull()
    expect(ansprechpartnerFuer([], 'angebot')).toBeNull()
  })
  it('bei mehreren Zuständigen gewinnt der Hauptansprechpartner', () => {
    const k = [
      { id: 'a', name: 'A', is_primary: false, zustaendig_fuer: ['angebot'] },
      { id: 'b', name: 'B', is_primary: true, zustaendig_fuer: ['angebot'] },
    ]
    expect(ansprechpartnerFuer(k, 'angebot')?.kontakt.id).toBe('b')
  })
})

describe('Branchenliste des Betriebs', () => {
  it('bereinigt, entdoppelt und sortiert', () => {
    expect(normalisiereBranchen(['Industrie', ' industrie ', '', 'Wohnungsbau', '<x>', 'Denkmalpflege'])).toEqual(['Denkmalpflege', 'Industrie', 'Wohnungsbau'])
    expect(normalisiereBranchen('A\nB;C')).toEqual(['A', 'B', 'C'])
    expect(branchenAusFirma(null)).toEqual([])
    expect(branchenAusFirma({ branchen: ['Z', 'A'] })).toEqual(['A', 'Z'])
  })
})
