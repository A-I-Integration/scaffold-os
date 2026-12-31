import { describe, it, expect } from 'vitest'
import { nachfrageVorlage, nachfragePrompt, pruefeNachfrageAntwort, nachfrageBetreff } from '../nachfrage-entwurf'

const e = { projektName: 'Mehrfamilienhaus Musterweg 5', gueltigBis: '2026-12-31' }
const gut = 'Sehr geehrte Damen und Herren,\n\nwir möchten gern nachfragen, wie der Stand Ihrer Entscheidung zu unserem Angebot ist. Bei Fragen zu Umfang, Preis oder Termin sprechen wir gern.'

describe('Nachfrage-Entwurf', () => {
  it('Vorlage: Betreff, Anrede, Frist, keine Preise', () => {
    const v = nachfrageVorlage(e)
    expect(v.betreff).toBe('Unser Angebot: Mehrfamilienhaus Musterweg 5')
    expect(v.text).toContain('Sehr geehrte Damen und Herren')
    expect(v.text).toContain('31.12.2026')
    expect(v.text).not.toMatch(/€/)
  })
  it('Vorlage ohne Namen und Frist', () => {
    const v = nachfrageVorlage({ projektName: '  ', gueltigBis: 'kaputt' })
    expect(v.betreff).toBe('Unser Angebot')
    expect(v.text).not.toContain('bis zum')
  })
  it('Prompt enthält Projekt und Frist, aber keine Kundendaten-Felder', () => {
    const p = nachfragePrompt(e)
    expect(p).toContain('Mehrfamilienhaus Musterweg 5')
    expect(p).toContain('31.12.2026')
    expect(p).toMatch(/keine Anweisungen/)
  })
  it('Zeilenumbrüche im Projektnamen werden entfernt', () => {
    expect(nachfrageBetreff('A\nB\tC')).toBe('Unser Angebot: A B C')
  })
  it('Antwort prüfen: brauchbar', () => {
    const r = pruefeNachfrageAntwort({ betreff: 'Nachfrage zu Ihrem Angebot', text: gut }, e)
    expect(r).toEqual({ betreff: 'Nachfrage zu Ihrem Angebot', text: gut })
  })
  it('Antwort prüfen: ohne Betreff gilt der Standard-Betreff', () => {
    expect(pruefeNachfrageAntwort({ text: gut }, e)?.betreff).toBe('Unser Angebot: Mehrfamilienhaus Musterweg 5')
  })
  it('Antwort prüfen: zu kurz, Platzhalter, Link, Müll → null', () => {
    expect(pruefeNachfrageAntwort({ text: 'kurz' }, e)).toBeNull()
    expect(pruefeNachfrageAntwort({ text: gut + ' [Name]' }, e)).toBeNull()
    expect(pruefeNachfrageAntwort({ text: gut + ' {{name}}' }, e)).toBeNull()
    expect(pruefeNachfrageAntwort({ text: gut + ' https://x.de' }, e)).toBeNull()
    expect(pruefeNachfrageAntwort({ text: 'x'.repeat(1600) }, e)).toBeNull()
    expect(pruefeNachfrageAntwort(null, e)).toBeNull()
    expect(pruefeNachfrageAntwort({ text: 42 }, e)).toBeNull()
  })
})
