import { describe, it, expect } from 'vitest'
import { pruefeBetriebsferien, rundmailEmpfaenger, standardTexte, textAlsHtml, wochentagVon, datumDe } from '../betriebsferien'

const ok = { von: '2026-12-22', bis: '2027-01-08', wieder_ab: '2027-01-11', rundmail_betreff: 'B', rundmail_text: 'T', abwesenheit_text: 'A' }

describe('pruefeBetriebsferien', () => {
  it('gültige Eingabe', () => { expect(pruefeBetriebsferien(ok)).toMatchObject({ ok: true }) })
  it('Ende vor Beginn, Wiederkehr nicht nach dem Ende, fehlende Texte', () => {
    expect(pruefeBetriebsferien({ ...ok, bis: '2026-12-01' })).toMatchObject({ ok: false })
    expect(pruefeBetriebsferien({ ...ok, wieder_ab: '2027-01-08' })).toMatchObject({ ok: false })
    expect(pruefeBetriebsferien({ ...ok, von: '' })).toMatchObject({ ok: false })
    expect(pruefeBetriebsferien({ ...ok, rundmail_betreff: ' ' })).toMatchObject({ ok: false })
    expect(pruefeBetriebsferien({ ...ok, rundmail_text: '' })).toMatchObject({ ok: false })
  })
  it('unmögliches Datum wird abgelehnt', () => { expect(pruefeBetriebsferien({ ...ok, von: '2026-13-40' })).toMatchObject({ ok: false }) })
})

describe('Texte', () => {
  it('Datum und Wochentag', () => { expect(datumDe('2027-01-11')).toBe('11.01.2027'); expect(wochentagVon('2027-01-11')).toBe('Montag') })
  it('Vorschlag nennt Zeitraum, Wiederkehr und Firma', () => {
    const t = standardTexte({ firma: 'Muster GmbH', von: '2026-12-22', bis: '2027-01-08', wiederAb: '2027-01-11' })
    expect(t.betreff).toBe('Betriebsferien vom 22.12.2026 bis 08.01.2027')
    expect(t.rundmail).toContain('Montag, den 11.01.2027')
    expect(t.rundmail).toContain('Muster GmbH')
    expect(t.abwesenheit).toContain('22.12.2026')
  })
  it('ohne Firmenname kein „undefined“', () => {
    const t = standardTexte({ von: '2026-12-22', bis: '2027-01-08', wiederAb: '2027-01-11' })
    expect(t.rundmail).not.toMatch(/undefined|\(\)/)
  })
  it('HTML: Absätze, Umbrüche, Sonderzeichen entschärft', () => {
    expect(textAlsHtml('Hallo <b>\nWelt\n\nZweiter')).toBe('<p>Hallo &lt;b&gt;<br>Welt</p><p>Zweiter</p>')
  })
})

describe('rundmailEmpfaenger', () => {
  const kunden = [
    { id: 'k1', name: 'Bau A', email: 'a@x.de' }, { id: 'k2', name: 'Bau B', email: 'B@X.de ' }, { id: 'k3', name: 'Bau C', email: '' },
    { id: 'k4', name: 'Bau D', email: 'a@x.de' }, { id: 'k5', name: 'Bau E', email: 'e@x.de', is_active: false }, { id: 'k6', name: 'Bau F', email: 'f@x.de' }, { id: 'k7', name: 'Bau G', email: 'kaputt' },
  ]
  const projekte = [
    { customer_id: 'k1', dispo_phase: 'aufbau' }, { customer_id: 'k1', dispo_phase: 'standzeit' }, { customer_id: 'k2', dispo_phase: 'beauftragt' },
    { customer_id: 'k3', dispo_phase: 'abbau' }, { customer_id: 'k4', dispo_phase: 'aufbau' }, { customer_id: 'k5', dispo_phase: 'aufbau' },
    { customer_id: 'k6', dispo_phase: 'abgerechnet' }, { customer_id: 'k7', dispo_phase: 'planung' },
  ]
  it('nur laufende Aufträge, aktive Kunden, gültige Adresse; Doppel-Adressen einmal', () => {
    const r = rundmailEmpfaenger(kunden, projekte)
    expect(r.empfaenger.map(e => e.email)).toEqual(['a@x.de', 'B@X.de'])
    expect(r.empfaenger[0]).toMatchObject({ kundeId: 'k1', auftraege: 2 })
    expect(r.ohneEmail).toEqual(['Bau C', 'Bau G'])
  })
  it('Anfrage, Angebot, abgeschlossen und abgerechnet zählen nicht', () => {
    const r = rundmailEmpfaenger([{ id: 'k1', name: 'A', email: 'a@x.de' }], ['anfrage', 'angebot', 'abgeschlossen', 'abgerechnet'].map(p => ({ customer_id: 'k1', dispo_phase: p })))
    expect(r.empfaenger).toEqual([])
  })
})
