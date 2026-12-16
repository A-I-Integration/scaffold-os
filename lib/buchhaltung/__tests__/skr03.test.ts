import { describe, it, expect } from 'vitest'
import { SKR03_DATEN } from '../skr03-daten'
import { skr03Konten, skr03Art, kontoName, skr03Anzahl, SKR03_KLASSEN, NAME_MAX } from '../skr03'
import { KONTONUMMER } from '../journal'

describe('SKR 03', () => {
  it('Datenbestand: 4-stellig, eindeutig, aufsteigend, mit Namen', () => {
    const nr = SKR03_DATEN.map(([n]) => n)
    expect(nr.every((n) => KONTONUMMER.test(n) && n.length === 4)).toBe(true)
    expect(new Set(nr).size).toBe(nr.length)
    expect([...nr].sort()).toEqual(nr)
    expect(SKR03_DATEN.every(([, name]) => name.trim().length > 2 && !/\s{2,}|-$/.test(name))).toBe(true)
    expect(nr.length).toBeGreaterThan(1500)
  })
  it('bekannte Konten stimmen (Stichproben aus dem PDF)', () => {
    const d = new Map(SKR03_DATEN)
    expect(d.get('1200')).toBe('Bank')
    expect(d.get('1400')).toBe('Forderungen aus Lieferungen und Leistungen')
    expect(d.get('1576')).toBe('Abziehbare Vorsteuer 19 %')
    expect(d.get('1776')).toBe('Umsatzsteuer 19 %')
    expect(d.get('8400')).toBe('Erlöse 19 % USt')
    expect(d.get('0460')).toBe('Gerüst- und Schalungsmaterial')
    expect(d.get('4120')).toBe('Gehälter')
    expect(d.get('8955')).toBe('Umsatzsteuervergütungen nach § 24 UStG')
    expect(d.get('0601')).toBe('Anleihen, nicht konvertibel - Restlaufzeit bis 1 Jahr')
    expect(d.get('0997')).toBe('Pauschalwertberichtigung auf Forderungen - Restlaufzeit größer 1 Jahr')
  })
  it('Kontoart nach Klasse', () => {
    expect(skr03Art('1200')).toBe('bestand'); expect(skr03Art('3400')).toBe('aufwand'); expect(skr03Art('4120')).toBe('aufwand')
    expect(skr03Art('8400')).toBe('ertrag'); expect(skr03Art('2100')).toBe('aufwand'); expect(skr03Art('2650')).toBe('ertrag'); expect(skr03Art('9000')).toBe('bestand')
  })
  it('liefert nur die gewählten Klassen, Namen höchstens 120 Zeichen', () => {
    const k = skr03Konten(['8'])
    expect(k.length).toBe(skr03Anzahl()['8'])
    expect(k.every((x) => x.nummer.startsWith('8') && x.art === 'ertrag')).toBe(true)
    expect(skr03Konten(['0', '1', '2', '3', '4', '7', '8', '9']).every((x) => x.name.length <= NAME_MAX)).toBe(true)
    expect(skr03Konten([])).toEqual([])
    expect(kontoName('a '.repeat(100)).length).toBeLessThanOrEqual(NAME_MAX)
    expect(SKR03_KLASSEN.filter((c) => c.vorgewaehlt).map((c) => c.klasse)).not.toContain('2')
  })
})
