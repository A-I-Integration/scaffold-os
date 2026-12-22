import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { aenderungenJeKunde, pruefeAlle, pruefeKunde } from '../kunden-datenpruefung'

const k = (o: Record<string, unknown>) => ({ id: 'k1', name: 'Muster GmbH', ...o }) as never

describe('pruefeKunde', () => {
  it('sauberer Kunde ergibt keinen Befund', () => {
    expect(pruefeKunde(k({ email: 'a@b.de', phone: '+49 2564 12345', zip: '48691', city: 'Vreden', street: 'Weg 1' }))).toEqual([])
  })
  it('Telefon wird vereinheitlicht', () => {
    const b = pruefeKunde(k({ email: 'a@b.de', phone: '02564/12345' }))
    expect(b).toHaveLength(1)
    expect(b[0]).toMatchObject({ feld: 'phone', vorschlag: '+49 2564 12345' })
  })
  it('unbrauchbare Telefonnummer bleibt Hinweis ohne Vorschlag', () => {
    const b = pruefeKunde(k({ email: 'a@b.de', phone: '123' }))
    expect(b[0].feld).toBe('phone')
    expect(b[0].vorschlag).toBeUndefined()
  })
  it('E-Mail: Leerzeichen und Großbuchstaben werden korrigiert, kaputte nur gemeldet', () => {
    const a = pruefeKunde(k({ email: ' Info@Firma.DE ' }))
    expect(a[0]).toMatchObject({ feld: 'email', vorschlag: 'info@firma.de' })
    const b = pruefeKunde(k({ email: 'info@firma' }))
    expect(b[0].vorschlag).toBeUndefined()
  })
  it('PLZ mit Leerzeichen wird korrigiert, falsche nur gemeldet', () => {
    expect(pruefeKunde(k({ email: 'a@b.de', zip: '48 691', city: 'Vreden' }))[0]).toMatchObject({ feld: 'zip', vorschlag: '48691' })
    const f = pruefeKunde(k({ email: 'a@b.de', zip: '4869', city: 'Vreden' }))
    expect(f[0].vorschlag).toBeUndefined()
  })
  it('PLZ oder Ort fehlt, Hausnummer fehlt, kein Kontakt', () => {
    expect(pruefeKunde(k({ email: 'a@b.de', zip: '48691' })).map((x) => x.feld)).toContain('city')
    expect(pruefeKunde(k({ email: 'a@b.de', city: 'Vreden' })).map((x) => x.feld)).toContain('zip')
    expect(pruefeKunde(k({ email: 'a@b.de', street: 'Hauptstraße' })).map((x) => x.feld)).toContain('street')
    expect(pruefeKunde(k({ street: 'Postfach' })).map((x) => x.feld)).not.toContain('street')
    expect(pruefeKunde(k({})).map((x) => x.feld)).toContain('kontakt')
  })
  it('Name mit doppelten Leerzeichen, inaktive Kunden werden übersprungen', () => {
    expect(pruefeKunde(k({ email: 'a@b.de', name: ' Muster  GmbH ' }))[0]).toMatchObject({ feld: 'name', vorschlag: 'Muster GmbH' })
    expect(pruefeKunde(k({ is_active: false, name: ' x  ' }))).toEqual([])
  })
})

describe('Sammeln', () => {
  it('fasst Vorschläge je Kunde zusammen und lässt Hinweise weg', () => {
    const b = pruefeAlle([
      { id: 'a', name: 'A', email: ' X@Y.DE ', phone: '02564/1234', street: 'Weg' } as never,
      { id: 'b', name: 'B', email: 'b@b.de', zip: '4' } as never,
    ])
    const je = aenderungenJeKunde(b)
    expect(je.get('a')).toEqual({ email: 'x@y.de', phone: '+49 2564 1234' })
    expect(je.has('b')).toBe(false)
  })
})

describe('Einbindung', () => {
  it('Knopf in der Kundenliste, Import bleibt', () => {
    const s = readFileSync('app/kunden/page.tsx', 'utf8')
    expect(s).toContain('/kunden/daten-pruefen')
    expect(s).toContain('/kunden/import')
  })
  it('Seite speichert nur über den Kunden-PATCH und fragt vor „Alle“', () => {
    const s = readFileSync('app/kunden/daten-pruefen/page.tsx', 'utf8')
    expect(s).toContain("method: 'PATCH'")
    expect(s).toContain('window.confirm')
  })
})
