import { describe, it, expect } from 'vitest'
import { bereinige, fehlendePflicht, fragebogenDruckHtml, kanonisch, vorbelegung, FELDER } from '../personalfragebogen'

describe('Personalfragebogen', () => {
  it('Feld-Schlüssel sind eindeutig', () => { expect(new Set(FELDER.map((f) => f.key)).size).toBe(FELDER.length) })
  it('Mitarbeiter darf keine Arbeitgeber-Felder setzen (werden verworfen)', () => {
    const r = bereinige({ vorname: 'Max', personalnummer: '4711', lohn1_betrag: '1000' }, 'ma')
    expect(r.ok && r.daten).toEqual({ vorname: 'Max' })
  })
  it('prüft Datum, Auswahl, IBAN, Zahl, Länge, Typ', () => {
    expect(bereinige({ geburtsdatum: '2026-13-40' }, 'ma').ok).toBe(false)
    expect(bereinige({ geschlecht: 'x' }, 'ma').ok).toBe(false)
    expect(bereinige({ iban: 'DE00 1234' }, 'ma').ok).toBe(false)
    expect(bereinige({ urlaubsanspruch: 'abc' }, 'buero').ok).toBe(false)
    expect(bereinige({ vorname: 'a'.repeat(300) }, 'ma').ok).toBe(false)
    expect(bereinige({ vorname: 5 }, 'ma').ok).toBe(false)
    expect(bereinige('x', 'ma').ok).toBe(false)
  })
  it('gültige IBAN wird normalisiert, Haken nur bei true', () => {
    const r = bereinige({ iban: 'de89 3704 0044 0532 0130 00', barzahlung: true, rv_befreiung: false }, 'ma')
    expect(r.ok && r.daten).toEqual({ iban: 'DE89370400440532013000', barzahlung: true })
  })
  it('Pflichtangaben zum Abgeben', () => {
    expect(fehlendePflicht({}).length).toBeGreaterThan(5)
    const voll = { familienname: 'M', vorname: 'M', strasse: 's', plz: '1', ort: 'o', geburtsdatum: '2000-01-01', geschlecht: 'maennlich', staatsangehoerigkeit: 'deutsch', weitere_beschaeftigungen: 'nein', barzahlung: true }
    expect(fehlendePflicht(voll)).toEqual([])
    expect(fehlendePflicht({ ...voll, weitere_beschaeftigungen: 'ja' })).toContain('Weitere Beschäftigung 1: Arbeitgeber')
  })
  it('Prüfsumme-Grundlage ist unabhängig von der Reihenfolge', () => { expect(kanonisch({ b: '2', a: '1' })).toBe(kanonisch({ a: '1', b: '2' })) })
  it('Vorbelegung aus dem Stamm, ohne leere Werte', () => {
    const v = vorbelegung({ first_name: 'Max', last_name: 'Muster', personalnummer: '12' }, { strasse: 'Weg 1', plz: '', steuerklasse: 3 })
    expect(v.ma).toEqual({ familienname: 'Muster', vorname: 'Max', strasse: 'Weg 1', steuerklasse: '3' }); expect(v.buero).toEqual({ personalnummer: '12' })
  })
  it('Druck maskiert Eingaben und bettet nur gültige Unterschrift ein', () => {
    const h = fragebogenDruckHtml('A<b>', { vorname: '<script>x</script>' }, { bild: 'javascript:1', am: 'x' })
    expect(h).not.toContain('<script>'); expect(h).not.toContain('<img')
    expect(fragebogenDruckHtml('A', {}, { bild: 'data:image/png;base64,AAAA', am: '1', hash: 'h' })).toContain('<img')
  })
})
