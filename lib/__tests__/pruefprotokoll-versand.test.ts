import { describe, expect, it } from 'vitest'
import { PRUEFPROTOKOLL_TESTADRESSE, baueProtokollMail, istLive, mitVersandVermerk, schonVersendet, sollProtokollSenden, waehleEmpfaenger } from '../pruefprotokoll-versand'

describe('Prüfprotokoll-Versand', () => {
  it('sendet nur bei Freigabe ohne offene Mängel', () => {
    expect(sollProtokollSenden({ freigegeben: true })).toBe(true)
    expect(sollProtokollSenden({ freigegeben: true, maengel_festgestellt: true, maengel_behoben: true })).toBe(true)
    expect(sollProtokollSenden({ freigegeben: true, maengel_festgestellt: true })).toBe(false)
    expect(sollProtokollSenden({ freigegeben: false })).toBe(false)
    expect(sollProtokollSenden(null)).toBe(false)
  })
  it('Testmodus ist der Standard: Mail nur an die Testadresse, nie an den Kunden', () => {
    expect(istLive(undefined)).toBe(false)
    expect(istLive('true')).toBe(false)
    expect(istLive('1')).toBe(true)
    const e = waehleEmpfaenger('kunde@firma.de', istLive(undefined))
    expect(e).toEqual({ to: PRUEFPROTOKOLL_TESTADRESSE, test: true, kundenEmail: 'kunde@firma.de' })
    expect(waehleEmpfaenger(null, false).to).toBe(PRUEFPROTOKOLL_TESTADRESSE)
  })
  it('live geht an den Kunden; ohne gültige Adresse kein Versand', () => {
    expect(waehleEmpfaenger(' kunde@firma.de ', true)).toEqual({ to: 'kunde@firma.de', test: false, kundenEmail: 'kunde@firma.de' })
    expect(waehleEmpfaenger('kein-mail', true).to).toBe('')
    expect(waehleEmpfaenger(null, true).to).toBe('')
  })
  it('Mailtext: Testkopf nur im Testmodus, Betreff mit [TEST]', () => {
    const o = { projekt: 'Haus Merola', adresse: 'Kordeler Straße 30', pruefdatum: '2026-12-12', naechstePruefung: '2026-12-19', firma: 'Spanier & Bichler' }
    const test = baueProtokollMail({ ...o, empfaenger: waehleEmpfaenger('kunde@firma.de', false) })
    expect(test.betreff.startsWith('[TEST] ')).toBe(true)
    expect(test.text).toContain('TESTMODUS')
    expect(test.text).toContain('kunde@firma.de')
    const live = baueProtokollMail({ ...o, empfaenger: waehleEmpfaenger('kunde@firma.de', true) })
    expect(live.betreff).toBe('Prüfprotokoll Gerüst – Haus Merola, Kordeler Straße 30')
    expect(live.text).not.toContain('TESTMODUS')
    expect(live.text).toContain('Prüfung vom 12.12.2026')
    expect(live.text).toContain('19.12.2026')
  })
  it('merkt sich den Versand je Ereignis, ohne andere Projektdaten zu verlieren', () => {
    const d = { step1: { a: 1 }, pruefprotokollVersand: { e1: { am: 'x', an: 'y', test: true } } }
    expect(schonVersendet(d, 'e1')).toBe(true)
    expect(schonVersendet(d, 'e2')).toBe(false)
    expect(schonVersendet(null, 'e1')).toBe(false)
    const neu = mitVersandVermerk(d, 'e2', { am: 'z', an: 'w', test: false }) as { step1: unknown; pruefprotokollVersand: Record<string, unknown> }
    expect(neu.step1).toEqual({ a: 1 })
    expect(Object.keys(neu.pruefprotokollVersand)).toEqual(['e1', 'e2'])
  })
})
