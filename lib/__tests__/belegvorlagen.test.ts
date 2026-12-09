import { describe, it, expect } from 'vitest'
import { einsetzen, pruefeBelegvorlagen, waehleAngebotstext, STANDARD_TEXTE } from '../belegvorlagen'

describe('Belegvorlagen', () => {
  it('setzt Platzhalter ein; unbekannte bleiben stehen', () => {
    const t = einsetzen('Sehr geehrter {anrede} {kunde}, Ihre Bestellnummer: {bestellnummer}. {irgendwas}', { anrede: 'Herr', kunde: 'Müller', bestellnummer: 'B-42' })
    expect(t).toBe('Sehr geehrter Herr Müller, Ihre Bestellnummer: B-42. {irgendwas}')
  })

  it('leere Vorlage ergibt leeren String', () => {
    expect(einsetzen('', { kunde: 'X' })).toBe('')
    expect(einsetzen(null, {})).toBe('')
  })

  it('wählt Angebotstext nach Kundenart', () => {
    const v = { angebotstextGewerblich: 'gewerblich', angebotstextPrivat: 'privat' }
    expect(waehleAngebotstext(v, 'gewerblich')).toBe('gewerblich')
    expect(waehleAngebotstext(v, 'privat')).toBe('privat')
  })

  it('Validierung: Textlänge', () => {
    expect(pruefeBelegvorlagen({ angebotstextGewerblich: 'ok' })).toBeNull()
    expect(pruefeBelegvorlagen({ angebotstextGewerblich: 'x'.repeat(5001) })).toContain('zu lang')
    expect(pruefeBelegvorlagen({ abGrussformel: 'x'.repeat(1001) })).toContain('Grußformel')
  })

  it('STANDARD_TEXTE enthält plausible Vorbelegungen', () => {
    expect(STANDARD_TEXTE.abBegleittext).toContain('bestätigen')
    expect(STANDARD_TEXTE.abHinweisDiebstahl).toContain('Mietrecht')
    expect(STANDARD_TEXTE.abHinweisParabolspiegel).toContain('Parabolspiegel')
  })
})
