import { describe, expect, it } from 'vitest'
import { dauerText, endeDatum, endeZeit, farbeFuerVariante, pruefeEinplanung, terminTitel } from '../auftrag-termin'

const basis = { project_id: '11111111-1111-4111-8111-111111111111', variante: 'fix', von: '2026-12-21', dauer_wert: '2', dauer_einheit: 'tage' }
describe('Einplanung', () => {
  it('Ende: Stunden = gleicher Tag, Tage/Wochen ab Starttag', () => {
    expect(endeDatum('2026-12-21', 3, 'stunden')).toBe('2026-12-21')
    expect(endeDatum('2026-12-21', 1, 'tage')).toBe('2026-12-21')
    expect(endeDatum('2026-12-21', 3, 'tage')).toBe('2026-12-23')
    expect(endeDatum('2026-12-28', 2, 'wochen')).toBe('2027-01-10')
    expect(endeDatum('2026-12-21', 1.5, 'tage')).toBe('2026-12-22')
  })
  it('Endzeit nur bei Stunden mit Startzeit', () => {
    expect(endeZeit('08:00', 2.5, 'stunden')).toBe('10:30')
    expect(endeZeit('23:00', 5, 'stunden')).toBe('23:59')
    expect(endeZeit(null, 2, 'stunden')).toBeNull()
    expect(endeZeit('08:00', 2, 'tage')).toBeNull()
  })
  it('Dauer ist Pflicht und muss größer 0 sein', () => {
    expect(pruefeEinplanung({ ...basis, dauer_wert: '' }).ok).toBe(false)
    expect(pruefeEinplanung({ ...basis, dauer_wert: '0' }).ok).toBe(false)
    expect(pruefeEinplanung({ ...basis, dauer_wert: '1,5' })).toMatchObject({ ok: true, wert: { dauer_wert: 1.5 } })
  })
  it('Regie nur bei Umbau, Subunternehmer-Name nur bei sub', () => {
    expect(pruefeEinplanung({ ...basis, regie: true })).toMatchObject({ ok: true, wert: { regie: false } })
    expect(pruefeEinplanung({ ...basis, variante: 'umbau', regie: true })).toMatchObject({ ok: true, wert: { regie: true } })
    expect(pruefeEinplanung({ ...basis, variante: 'sub', sub_name: 'Montage' })).toMatchObject({ ok: true, wert: { sub_name: 'Montage' } })
    expect(pruefeEinplanung({ ...basis, sub_name: 'x' })).toMatchObject({ ok: true, wert: { sub_name: null } })
  })
  it('lehnt Unsinn ab', () => {
    expect(pruefeEinplanung({ ...basis, project_id: 'x' }).ok).toBe(false)
    expect(pruefeEinplanung({ ...basis, variante: 'blau' }).ok).toBe(false)
    expect(pruefeEinplanung({ ...basis, von: '2026-02-31' }).ok).toBe(false)
    expect(pruefeEinplanung({ ...basis, dauer_einheit: 'jahre' }).ok).toBe(false)
  })
  it('Texte und Farben', () => {
    expect(dauerText(1, 'tage')).toBe('1 Tag'); expect(dauerText(2.5, 'wochen')).toBe('2,5 Wochen')
    expect(terminTitel('Trier, Nikolausstr. 20', 'umbau', true)).toBe('Trier, Nikolausstr. 20 · Umbau (Regie)')
    expect(farbeFuerVariante('fix')).toBe('#d9c2f5'); expect(farbeFuerVariante(null)).toBeNull()
  })
})
