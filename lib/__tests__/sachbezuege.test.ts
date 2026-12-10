import { describe, it, expect } from 'vitest'
import { pruefeSachbezug, sachbezugGiltIm, sachbezuegeImMonat } from '@/lib/sachbezuege'
import { lohnHinweise } from '@/lib/konditionen'
import { pruefeDokumentEingabe, istGutscheinKategorie, DOKUMENT_KATEGORIEN } from '@/lib/personal-dokumente'

describe('Monatliche Sachbezüge', () => {
  it('prüft Eingaben', () => {
    expect(pruefeSachbezug({ bezeichnung: 'Tankgutschein', betrag: '49,90', ab_monat: '2027-01' })).toMatchObject({ ok: true, betrag: 49.9, bis_monat: null })
    expect(pruefeSachbezug({ bezeichnung: ' ', betrag: 50, ab_monat: '2027-01' }).ok).toBe(false)
    expect(pruefeSachbezug({ bezeichnung: 'x', betrag: 0, ab_monat: '2027-01' }).ok).toBe(false)
    expect(pruefeSachbezug({ bezeichnung: 'x', betrag: 50, ab_monat: '2027-13' }).ok).toBe(false)
    expect(pruefeSachbezug({ bezeichnung: 'x', betrag: 50, ab_monat: '2027-03', bis_monat: '2027-02' }).ok).toBe(false)
  })
  it('gilt von ab bis bis, ohne Ende unbefristet', () => {
    const z = { ab_monat: '2027-01', bis_monat: '2027-03' }
    expect(sachbezugGiltIm(z, '2026-12')).toBe(false)
    expect(sachbezugGiltIm(z, '2027-01')).toBe(true)
    expect(sachbezugGiltIm(z, '2027-03')).toBe(true)
    expect(sachbezugGiltIm(z, '2027-04')).toBe(false)
    expect(sachbezugGiltIm({ ab_monat: '2027-01', bis_monat: null }, '2030-12')).toBe(true)
  })
  it('liefert Sonderzahlungs-Zeilen der Art sachbezug nur für geltende Einträge', () => {
    const rows = [
      { employee_id: 'a', bezeichnung: 'Tankgutschein', betrag: '50.00', ab_monat: '2027-01', bis_monat: null },
      { employee_id: 'b', bezeichnung: 'Tankgutschein', betrag: 30, ab_monat: '2027-02', bis_monat: null },
    ]
    expect(sachbezuegeImMonat(rows, '2027-01')).toEqual([{ employee_id: 'a', art: 'sachbezug', bezeichnung: 'Tankgutschein', betrag: 50, monat: '2027-01', notiz: null }])
    expect(sachbezuegeImMonat(rows, '2027-02')).toHaveLength(2)
    expect(sachbezuegeImMonat(null, '2027-02')).toEqual([])
  })
  it('zählt den Sachbezug zur 50-Euro-Freigrenze', () => {
    const h = lohnHinweise([{ art: 'sachbezug', betrag: 40, monat: '2027-01' }, { art: 'gutschein', betrag: 20, monat: '2027-01' }], '2027-01')
    expect(h).toHaveLength(1)
    expect(lohnHinweise([{ art: 'sachbezug', betrag: 50, monat: '2027-01' }], '2027-01')).toEqual([])
  })
  it('Dokumentkategorie sachbezug trägt Gutscheincode, Gruß und sichtbar ab', () => {
    expect(DOKUMENT_KATEGORIEN.some((k) => k.value === 'sachbezug')).toBe(true)
    expect(istGutscheinKategorie('sachbezug')).toBe(true)
    expect(istGutscheinKategorie('lehrgang')).toBe(false)
    const p = pruefeDokumentEingabe({ kategorie: 'sachbezug', bezeichnung: 'Tankgutschein Januar', gutschein_code: 'ABC-123', gruss: 'Danke', sichtbar_ab: '2027-01-01' } as any)
    expect(p).toMatchObject({ ok: true, gutschein_code: 'ABC-123', gruss: 'Danke', sichtbar_ab: '2027-01-01' })
  })
})
