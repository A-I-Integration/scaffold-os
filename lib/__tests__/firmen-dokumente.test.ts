import { describe, it, expect } from 'vitest'
import { pruefeFirmenDokument, pruefeMitarbeiterAnzahl, pruefeVollstaendigkeit, FIRMEN_KATEGORIEN } from '../firmen-dokumente'

describe('pruefeFirmenDokument', () => {
  it('verlangt Kategorie und Bezeichnung', () => {
    expect(pruefeFirmenDokument({ kategorie: 'x', bezeichnung: 'a' }).ok).toBe(false)
    expect(pruefeFirmenDokument({ kategorie: 'bg', bezeichnung: ' ' }).ok).toBe(false)
  })
  it('übernimmt getrimmte Werte und Daten', () => {
    const r = pruefeFirmenDokument({ kategorie: 'krankenkasse', bezeichnung: ' AOK ', gueltig_bis: '2027-03-31', ausgestellt_am: '2026-12-01', aussteller: ' AOK Nordwest ' })
    expect(r).toMatchObject({ ok: true, bezeichnung: 'AOK', gueltig_bis: '2027-03-31', aussteller: 'AOK Nordwest', notiz: null })
  })
  it('lehnt ungültige Daten und umgekehrte Zeiträume ab', () => {
    expect(pruefeFirmenDokument({ kategorie: 'bg', bezeichnung: 'x', gueltig_bis: '31.12.2026' }).ok).toBe(false)
    expect(pruefeFirmenDokument({ kategorie: 'bg', bezeichnung: 'x', ausgestellt_am: '2026-05-01', gueltig_bis: '2026-04-01' }).ok).toBe(false)
  })
})

describe('pruefeVollstaendigkeit', () => {
  const heute = '2026-12-08'
  const alle = FIRMEN_KATEGORIEN.filter((k) => k.ausschreibung).map((k) => k.value)
  it('meldet fehlende Kategorien', () => {
    const r = pruefeVollstaendigkeit([], heute)
    expect(r.length).toBe(alle.length)
    expect(r.every((x) => x.status === 'fehlt')).toBe(true)
  })
  it('zählt nur Einträge mit Datei', () => {
    expect(pruefeVollstaendigkeit([{ id: '1', kategorie: 'bg', bezeichnung: 'BG', gueltig_bis: '2027-12-01' }], heute).find((x) => x.kategorie === 'bg')?.status).toBe('fehlt')
  })
  it('bestimmt den schwächsten Status je Kategorie', () => {
    const r = pruefeVollstaendigkeit([
      { id: '1', kategorie: 'krankenkasse', bezeichnung: 'AOK', gueltig_bis: '2027-12-01', file_name: 'a.pdf' },
      { id: '2', kategorie: 'krankenkasse', bezeichnung: 'TK', gueltig_bis: '2026-12-20', file_name: 'b.pdf' },
      { id: '3', kategorie: 'soka', bezeichnung: 'SOKA', gueltig_bis: '2026-11-01', file_name: 'c.pdf' },
      { id: '4', kategorie: 'bg', bezeichnung: 'BG', gueltig_bis: null, file_name: 'd.pdf' },
    ], heute)
    expect(r.find((x) => x.kategorie === 'krankenkasse')).toMatchObject({ status: 'bald', anzahl: 2 })
    expect(r.find((x) => x.kategorie === 'soka')?.status).toBe('abgelaufen')
    expect(r.find((x) => x.kategorie === 'bg')?.status).toBe('gueltig')
  })
  it('Erlaubnis Luxemburg und Sonstiges sind nicht Pflicht', () => {
    const r = pruefeVollstaendigkeit([], heute)
    expect(r.some((x) => x.kategorie === 'erlaubnis_luxemburg' || x.kategorie === 'sonstiges')).toBe(false)
  })
})

describe('Mitarbeiterzahl', () => {
  it('leer = keine Angabe; ganze Zahl 0 bis 100000; sonst Fehler', () => {
    expect(pruefeMitarbeiterAnzahl('')).toEqual({ ok: true, wert: null })
    expect(pruefeMitarbeiterAnzahl(null)).toEqual({ ok: true, wert: null })
    expect(pruefeMitarbeiterAnzahl(' 42 ')).toEqual({ ok: true, wert: 42 })
    expect(pruefeMitarbeiterAnzahl('0')).toEqual({ ok: true, wert: 0 })
    for (const v of ['-1', '4,5', '4.5', 'abc', '100001', '1e3']) expect(pruefeMitarbeiterAnzahl(v).ok).toBe(false)
  })
})
