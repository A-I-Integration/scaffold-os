import { describe, it, expect } from 'vitest'
import { pruefeLohnEingabe, stundenlohnAm, lohnVerlauf, stundensatzAusGehalt, wirksameLoehne, wirksamerStundenwert } from '../stundenlohn'

describe('Stundenlohn mit Gültigkeitsdatum', () => {
  it('liest Komma und Punkt, rundet auf Cent', () => {
    expect(pruefeLohnEingabe({ stundenlohn: '18,5', gueltig_ab: '2026-11-01' })).toMatchObject({ ok: true, stundenlohn: 18.5 })
    expect(pruefeLohnEingabe({ stundenlohn: '17.09', gueltig_ab: '2026-11-01' })).toMatchObject({ ok: true, stundenlohn: 17.09 })
    expect(pruefeLohnEingabe({ stundenlohn: 20.105, gueltig_ab: '2026-11-01' })).toMatchObject({ ok: true })
  })
  it('lehnt unlesbare, zu kleine, zu große Werte und fehlendes Datum ab', () => {
    expect(pruefeLohnEingabe({ stundenlohn: 'abc', gueltig_ab: '2026-11-01' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '', gueltig_ab: '2026-11-01' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '0', gueltig_ab: '2026-11-01' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '-5', gueltig_ab: '2026-11-01' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '900', gueltig_ab: '2026-11-01' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '18', gueltig_ab: '' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ stundenlohn: '18', gueltig_ab: '2026-13-40' }).ok).toBe(false)
  })
  it('Notiz wird gekürzt und leer zu null', () => {
    expect(pruefeLohnEingabe({ stundenlohn: '18', gueltig_ab: '2026-11-01', notiz: '  ' })).toMatchObject({ notiz: null })
    const r = pruefeLohnEingabe({ stundenlohn: '18', gueltig_ab: '2026-11-01', notiz: 'x'.repeat(400) })
    expect(r.ok && r.notiz!.length).toBe(300)
  })
  it('an einem Tag gilt der jüngste Eintrag, der nicht nach dem Tag beginnt', () => {
    const h = [{ stundenlohn: 17, gueltig_ab: '2026-01-01' }, { stundenlohn: 18.5, gueltig_ab: '2026-10-01' }, { stundenlohn: 20, gueltig_ab: '2027-01-01' }]
    expect(stundenlohnAm(h, '2025-12-31')).toBeNull()
    expect(stundenlohnAm(h, '2026-01-01')).toBe(17)
    expect(stundenlohnAm(h, '2026-09-30')).toBe(17)
    expect(stundenlohnAm(h, '2026-10-01')).toBe(18.5)
    expect(stundenlohnAm(h, '2026-12-31')).toBe(18.5)
    expect(stundenlohnAm(h, '2027-06-01')).toBe(20)
    expect(stundenlohnAm([], '2026-10-01')).toBeNull()
  })
  it('Verlauf neueste zuerst', () => {
    expect(lohnVerlauf([{ gueltig_ab: '2026-01-01' }, { gueltig_ab: '2027-01-01' }]).map((x) => x.gueltig_ab)).toEqual(['2027-01-01', '2026-01-01'])
  })
})

describe('Monatsgehalt als Lohnart', () => {
  it('prüft das Gehalt: Komma und Tausenderpunkt, Grenzen, Datum; Stundenlohn bleibt leer', () => {
    expect(pruefeLohnEingabe({ lohnart: 'gehalt', monatsgehalt: '3.500,00', gueltig_ab: '2026-12-15' })).toEqual({ ok: true, lohnart: 'gehalt', stundenlohn: null, monatsgehalt: 3500, gueltig_ab: '2026-12-15', notiz: null })
    expect(pruefeLohnEingabe({ lohnart: 'gehalt', monatsgehalt: 3500, gueltig_ab: '2026-12-15' })).toMatchObject({ ok: true, monatsgehalt: 3500 })
    for (const falsch of ['abc', '', '0', '-5', '100001']) expect(pruefeLohnEingabe({ lohnart: 'gehalt', monatsgehalt: falsch, gueltig_ab: '2026-12-15' }).ok).toBe(false)
    expect(pruefeLohnEingabe({ lohnart: 'gehalt', monatsgehalt: '3500', gueltig_ab: '' }).ok).toBe(false)
  })
  it('ohne Lohnart gilt weiter der Stundenlohn mit der Grenze von 500 €', () => {
    expect(pruefeLohnEingabe({ stundenlohn: '18', gueltig_ab: '2026-11-01' })).toMatchObject({ ok: true, lohnart: 'stunde', stundenlohn: 18, monatsgehalt: null })
    expect(pruefeLohnEingabe({ stundenlohn: '3500', gueltig_ab: '2026-11-01' }).ok).toBe(false)
  })
  it('Stundenwert = Gehalt ÷ (Wochenstunden × 52 ÷ 12); ohne Wochenstunden kein Wert', () => {
    expect(stundensatzAusGehalt(3500, 40)).toBe(20.1923)
    expect(stundensatzAusGehalt('2600', 30)).toBe(20)
    expect(stundensatzAusGehalt(3500, null)).toBeNull()
    expect(stundensatzAusGehalt(3500, 0)).toBeNull()
    expect(stundensatzAusGehalt(0, 40)).toBeNull()
  })
  it('wirksame Löhne mischen Stundenlohn und Gehalt im Verlauf; Gehalt ohne Wochenstunden entfällt', () => {
    const verlauf = [
      { lohnart: 'stunde' as const, stundenlohn: 17, gueltig_ab: '2026-01-01' },
      { lohnart: 'gehalt' as const, monatsgehalt: 2600, gueltig_ab: '2026-07-01' },
      { stundenlohn: 18, gueltig_ab: '2026-10-01' }, // älterer Datensatz ohne Lohnart
    ]
    expect(wirksameLoehne(verlauf, 30)).toEqual([{ stundenlohn: 17, gueltig_ab: '2026-01-01' }, { stundenlohn: 20, gueltig_ab: '2026-07-01' }, { stundenlohn: 18, gueltig_ab: '2026-10-01' }])
    expect(wirksameLoehne(verlauf, null).map((x) => x.gueltig_ab)).toEqual(['2026-01-01', '2026-10-01'])
    expect(stundenlohnAm(wirksameLoehne(verlauf, 30), '2026-08-15')).toBe(20)
    expect(wirksamerStundenwert({ lohnart: 'gehalt', monatsgehalt: 3500, gueltig_ab: '2026-01-01' }, 40)).toBe(20.1923)
  })
})

