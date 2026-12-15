import { describe, it, expect } from 'vitest'
import { erkenneKunde, vergleichsName } from '@/lib/anfragen'

const bestand = [
  { id: 'a', name: 'Domus HV GmbH', email: 'info@domus-hv.de' },
  { id: 'b', name: 'Antony Emil Sàrl Toiture', email: null },
  { id: 'c', name: 'AOK Rheinland-Pfalz/Saarland', email: 'service@aok.de' },
  { id: 'd', name: 'Müller Bau GmbH', email: null },
  { id: 'e', name: 'Müller Bau & Söhne KG', email: null },
  { id: 'f', name: 'Mueller Bau AG', email: null },
]

describe('Kunde zur Anfrage erkennen', () => {
  it('Vergleichsname ohne Rechtsform, Satzzeichen und Umlaute', () => {
    expect(vergleichsName('Müller Bau GmbH & Co. KG')).toBe('mueller bau')
    expect(vergleichsName('  Domus  HV ')).toBe('domus hv')
  })
  it('gleiche E-Mail gewinnt vor dem Namen', () => {
    const r = erkenneKunde({ absender_name: 'Frau Schmidt', absender_email: 'INFO@domus-hv.de' }, bestand)
    expect(r.eindeutig).toMatchObject({ id: 'a', grund: 'E-Mail' })
  })
  it('gleicher Name trotz anderer Rechtsform', () => {
    const r = erkenneKunde({ absender_firma: 'Domus HV', absender_name: 'Frau Schmidt' }, bestand)
    expect(r.eindeutig).toMatchObject({ id: 'a', grund: 'Name' })
  })
  it('Name steckt im Kundennamen (ähnlich)', () => {
    const r = erkenneKunde({ absender_firma: 'AOK Rheinland-Pfalz/Saarland Bezirksdirektion' }, bestand)
    expect(r.eindeutig).toMatchObject({ id: 'c', grund: 'ähnlicher Name' })
  })
  it('mehrere gleich gute Treffer: nichts wird vorgewählt, es gibt Kandidaten', () => {
    const r = erkenneKunde({ absender_firma: 'Müller Bau' }, bestand)
    expect(r.eindeutig).toBeNull()
    expect(r.kandidaten.map((k) => k.id).sort()).toEqual(['d', 'f'])
  })
  it('ein gleicher Name schlägt einen nur ähnlichen Namen', () => {
    const r = erkenneKunde({ absender_firma: 'Müller Bau & Söhne' }, bestand)
    expect(r.eindeutig).toMatchObject({ id: 'e', grund: 'Name' })
  })
  it('kein Treffer und zu kurze Namen erkennen nichts', () => {
    expect(erkenneKunde({ absender_firma: 'Zimmerei Huber' }, bestand).kandidaten).toHaveLength(0)
    expect(erkenneKunde({ absender_firma: 'Bau' }, [{ id: 'x', name: 'Bau Meier' }]).kandidaten).toHaveLength(0)
  })
  it('leere Eingaben treffen keinen Kunden ohne Namen/E-Mail', () => {
    expect(erkenneKunde({}, [{ id: 'x', name: '', email: '' }]).kandidaten).toHaveLength(0)
  })
})
