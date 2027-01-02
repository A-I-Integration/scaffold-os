import { describe, expect, it } from 'vitest'
import { istUuid, leadNotiz, leadStatus, leadZuKunde, sortiereLeads, type LeadTermin } from '../lead-uebernahme'

const lead = (o: Partial<LeadTermin> = {}): LeadTermin => ({
  id: 'a', datum: '2027-01-12', uhrzeit: '10:00', art: 'telefon', name: ' Max Muster ', firma: ' Muster Gerüstbau GmbH ',
  email: 'Max@Muster.DE', telefon: ' 02564 1234 ', nachricht: null, ...o,
})

describe('Lead übernehmen', () => {
  it('macht aus Firma den Kundennamen und aus der Person den Ansprechpartner', () => {
    const k = leadZuKunde(lead())
    expect(k.name).toBe('Muster Gerüstbau GmbH')
    expect(k.contact_person).toBe('Max Muster')
    expect(k.email).toBe('max@muster.de')
    expect(k.phone).toBe('02564 1234')
  })
  it('lässt eine fehlende Telefonnummer weg und setzt nie eine Newsletter-Einwilligung', () => {
    const k = leadZuKunde(lead({ telefon: null }))
    expect('phone' in k).toBe(false)
    expect(Object.keys(k).some((x) => x.includes('newsletter'))).toBe(false)
  })
  it('Notiz enthält Termin, Interessen und Nachricht', () => {
    const n = leadNotiz(lead({ art: 'videocall', interessen: ['cad', 'lager'], nachricht: ' Bitte Rückruf ' }))
    expect(n).toContain('Videocall am 12.01.2027, 10:00 Uhr')
    expect(n).toContain('Interessen: CAD & Punktwolke, Lager & Material.')
    expect(n).toContain('Nachricht: Bitte Rückruf')
  })
  it('Notiz ohne Interessen und Nachricht ist nur die Terminzeile', () => {
    expect(leadNotiz(lead())).toBe('Aus Terminbuchung: Telefonat am 12.01.2027, 10:00 Uhr.')
  })
  it('Status und Sortierung: neue zuerst', () => {
    expect(leadStatus(lead())).toBe('neu')
    expect(leadStatus(lead({ kunde_id: 'x' }))).toBe('uebernommen')
    const s = sortiereLeads([lead({ id: '1', kunde_id: 'x', datum: '2027-02-01' }), lead({ id: '2', datum: '2027-01-05' }), lead({ id: '3', datum: '2027-01-20' })])
    expect(s.map((x) => x.id)).toEqual(['3', '2', '1'])
  })
  it('istUuid', () => {
    expect(istUuid('7c44dead-83c3-4c2e-becb-dfcc4266a8ec')).toBe(true)
    expect(istUuid('x')).toBe(false)
    expect(istUuid(5)).toBe(false)
  })
})
