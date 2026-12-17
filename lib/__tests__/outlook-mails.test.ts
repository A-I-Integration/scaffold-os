import { describe, it, expect } from 'vitest'
import { suchtextFuer, bewerte, sortiere, normalisiere, richtungVon, gegenseiteVon, graphIdGueltig, freitextSuche, bedeutsameWoerter } from '../outlook-mails'

const mail = (o: Partial<ReturnType<typeof normalisiere>> = {}) => ({ id: 'x'.repeat(30), betreff: 'Test', vonName: 'A', vonAdresse: 'a@b.de', an: [], datum: '2026-12-01T10:00:00Z', hatAnhang: false, vorschau: '', abgelegt: false, ...o })

describe('outlook-mails', () => {
  it('baut den Suchtext aus Kunde und Projekt, ohne allgemeine Wörter', () => {
    expect(suchtextFuer({ kundeEmail: 'Fam@Lorscheider.de', projektName: 'Umbau MFH Lorscheider Georgstr. 30', adresse: '54296 Trier-Irsch' })).toBe('fam@lorscheider.de OR lorscheider OR georgstr OR trier-irsch')
  })
  it('lässt unsichere Zeichen aus der Freitext-Suche weg', () => {
    expect(freitextSuche('Müller "AND" (x)*')).toBe('Müller AND x')
  })
  it('bewertet Treffer mit Kunden-Adresse am höchsten', () => {
    const k = { kundeEmail: 'k@x.de', projektName: 'Lorscheider' }
    expect(bewerte(mail({ vonAdresse: 'k@x.de' }), k)).toBeGreaterThan(bewerte(mail({ betreff: 'Nichts' }), k))
    expect(bewerte(mail({ betreff: 'AW: Lorscheider Gerüst' }), k)).toBe(3)
  })
  it('sortiert abgelegte Mails nach hinten', () => {
    const r = sortiere([mail({ id: 'a'.repeat(30), abgelegt: true, vonAdresse: 'k@x.de' }), mail({ id: 'b'.repeat(30) })], { kundeEmail: 'k@x.de' })
    expect(r[0].id).toBe('b'.repeat(30))
  })
  it('erkennt Richtung und Gegenseite', () => {
    const m = mail({ vonAdresse: 'Info@Firma.de', vonName: 'Firma', an: [{ name: 'NU', adresse: 'nu@x.de' }] })
    expect(richtungVon(m, 'info@firma.de')).toBe('gesendet')
    expect(gegenseiteVon(m, 'gesendet').adresse).toBe('nu@x.de')
    expect(richtungVon(m, 'andere@firma.de')).toBe('erhalten')
    expect(gegenseiteVon(m, 'erhalten').adresse).toBe('Info@Firma.de')
  })
  it('wandelt die Graph-Antwort um und erkennt die Kategorie', () => {
    const n = normalisiere({ id: 'AAMk' + 'x'.repeat(30), subject: 'Hi', from: { emailAddress: { name: 'J', address: 'j@x.de' } }, toRecipients: [{ emailAddress: { name: 'M', address: 'm@x.de' } }], receivedDateTime: '2026-12-01T10:00:00Z', hasAttachments: true, bodyPreview: 'Text', categories: ['In SCAFFOLD OS abgelegt'] })
    expect(n).toMatchObject({ betreff: 'Hi', vonAdresse: 'j@x.de', hatAnhang: true, abgelegt: true })
    expect(n.an[0].adresse).toBe('m@x.de')
  })
  it('prüft die Mail-ID', () => {
    expect(graphIdGueltig('AAMkAGI2' + 'x'.repeat(20))).toBe(true)
    expect(graphIdGueltig('../etc')).toBe(false)
    expect(graphIdGueltig('a/b' + 'x'.repeat(30))).toBe(false)
  })
  it('ignoriert Zahlen und kurze Wörter', () => { expect(bedeutsameWoerter('Haus 30 Weg am See')).toEqual([]) })
})
