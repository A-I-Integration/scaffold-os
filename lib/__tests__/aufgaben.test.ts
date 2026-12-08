import { describe, it, expect } from 'vitest'
import { pruefeAufgabe, aufgabeStatus, bezugLink, sortiereAufgaben } from '../aufgaben'

const ID = '11111111-1111-4111-8111-111111111111'
describe('Aufgaben', () => {
  it('verlangt einen Titel und prüft Datum und Person', () => {
    expect('fehler' in pruefeAufgabe({ titel: '  ' })).toBe(true)
    expect('fehler' in pruefeAufgabe({ titel: 'x', faellig: '2026-02-30' })).toBe(true)
    expect('fehler' in pruefeAufgabe({ titel: 'x', zugewiesen_an: 'abc' })).toBe(true)
    const r = pruefeAufgabe({ titel: ' Angebot nachfassen ', faellig: '2026-12-10', zugewiesen_an: ID, bezug_art: 'angebot', bezug_label: 'A-1' })
    expect('wert' in r && r.wert.titel).toBe('Angebot nachfassen')
    expect('wert' in r && r.wert.bezug_art).toBe('angebot')
  })
  it('unbekannte Bezugsart wird allgemein', () => {
    const r = pruefeAufgabe({ titel: 'x', bezug_art: 'blabla' })
    expect('wert' in r && r.wert.bezug_art).toBe('allgemein')
  })
  it('Status', () => {
    expect(aufgabeStatus({ erledigt: true, faellig: '2020-01-01' }, '2026-12-04')).toBe('erledigt')
    expect(aufgabeStatus({ erledigt: false, faellig: '2026-12-03' }, '2026-12-04')).toBe('ueberfaellig')
    expect(aufgabeStatus({ erledigt: false, faellig: '2026-12-04' }, '2026-12-04')).toBe('heute')
    expect(aufgabeStatus({ erledigt: false, faellig: null }, '2026-12-04')).toBe('offen')
  })
  it('Links nur für bekannte Seiten', () => {
    expect(bezugLink('anfrage', ID)).toBe(`/externe-anfragen?id=${ID}`)
    expect(bezugLink('angebot', ID)).toBeNull()
    expect(bezugLink('kunde', null)).toBeNull()
  })
  it('Sortierung', () => {
    const s = sortiereAufgaben([{ erledigt: true, faellig: '2026-01-01' }, { erledigt: false, faellig: null }, { erledigt: false, faellig: '2026-12-05' }, { erledigt: false, faellig: '2026-12-01' }])
    expect(s.map((x) => x.faellig)).toEqual(['2026-12-01', '2026-12-05', null, '2026-01-01'])
  })
})

import { faelligeErinnerung, markiereErinnerung } from '../aufgaben'
describe('Erinnerung', () => {
  const a = { erledigt: false, faellig: '2026-12-04', zugewiesen_an: 'x' }
  it('heute fällig → einmal', () => {
    expect(faelligeErinnerung(a, '2026-12-04')).toBe('heute')
    expect(faelligeErinnerung({ ...a, erinnerungen: markiereErinnerung(null, 'heute', '2026-12-04') }, '2026-12-04')).toBeNull()
  })
  it('überfällig → einmal, erledigt/zukünftig/ohne Person nie', () => {
    expect(faelligeErinnerung(a, '2026-12-05')).toBe('ueberfaellig')
    expect(faelligeErinnerung({ ...a, erinnerungen: { ueberfaellig: '2026-12-05' } }, '2026-12-09')).toBeNull()
    expect(faelligeErinnerung({ ...a, erledigt: true }, '2026-12-05')).toBeNull()
    expect(faelligeErinnerung(a, '2026-12-03')).toBeNull()
    expect(faelligeErinnerung({ ...a, zugewiesen_an: null }, '2026-12-05')).toBeNull()
  })
})

import { leseErwaehnung } from '../aufgaben'
describe('Schnell zuweisen mit @Name', () => {
  const personen = [{ id: 'p1', name: 'Erika Beispiel' }, { id: 'p2', name: 'Max Muster' }, { id: 'p3', name: 'Erika Muster-Beispiel' }, { id: 'p4', name: 'Jonas Probe' }]
  it('voller Name hinter dem @', () => {
    expect(leseErwaehnung('Angebot schreiben @Max Muster', personen)).toEqual({ titel: 'Angebot schreiben', personId: 'p2', name: 'Max Muster' })
    expect(leseErwaehnung('Daten zum Abrechnen fehlen @jonas probe bis Freitag', personen)).toEqual({ titel: 'Daten zum Abrechnen fehlen bis Freitag', personId: 'p4', name: 'Jonas Probe' })
    expect(leseErwaehnung('@Erika Muster-Beispiel Aufmaß prüfen', personen)).toEqual({ titel: 'Aufmaß prüfen', personId: 'p3', name: 'Erika Muster-Beispiel' })
  })
  it('eindeutiger Vor- oder Nachname genügt', () => {
    expect(leseErwaehnung('Angebot schreiben @Jonas', personen)).toMatchObject({ titel: 'Angebot schreiben', personId: 'p4' })
    expect(leseErwaehnung('Rückruf @Probe', personen)).toMatchObject({ titel: 'Rückruf', personId: 'p4' })
  })
  it('mehrdeutig oder unbekannt: nichts wird zugewiesen, der Titel bleibt', () => {
    expect(leseErwaehnung('Angebot schreiben @Erika', personen)).toEqual({ titel: 'Angebot schreiben @Erika', personId: null, name: null })
    expect(leseErwaehnung('Angebot schreiben @Petra', personen).personId).toBeNull()
    expect(leseErwaehnung('Angebot schreiben', personen).personId).toBeNull()
    expect(leseErwaehnung('Angebot schreiben @', personen).personId).toBeNull()
  })
  it('eine E-Mail-Adresse im Titel ist keine Erwähnung', () => {
    expect(leseErwaehnung('Mail an max@muster.de schreiben', personen)).toEqual({ titel: 'Mail an max@muster.de schreiben', personId: null, name: null })
  })
})

import { sollBenachrichtigen, aufgabeLink, zuweisungsMail } from '../aufgaben'
describe('Mail „Neue Aufgabe zugewiesen“', () => {
  it('nur bei neuer Zuweisung an eine andere Person', () => {
    expect(sollBenachrichtigen({ neuZu: 'b', akteur: 'a' })).toBe(true)
    expect(sollBenachrichtigen({ neuZu: 'b', altZu: 'c', akteur: 'a' })).toBe(true)
    expect(sollBenachrichtigen({ neuZu: 'a', akteur: 'a' })).toBe(false)          // an sich selbst
    expect(sollBenachrichtigen({ neuZu: 'b', altZu: 'b', akteur: 'a' })).toBe(false) // Zuständigkeit unverändert
    expect(sollBenachrichtigen({ neuZu: null, akteur: 'a' })).toBe(false)
    expect(sollBenachrichtigen({ neuZu: 'b', akteur: 'a', erledigt: true })).toBe(false)
  })
  it('Link führt auf die Aufgabe', () => {
    expect(aufgabeLink('https://muster.scaffoldos.de/', 'abc')).toBe('https://muster.scaffoldos.de/aufgaben?aufgabe=abc')
  })
  it('Betreff und Inhalt mit Link, Angaben sind für HTML maskiert', () => {
    const m = zuweisungsMail({ id: 'id-1', titel: 'Angebot schreiben <b>', beschreibung: 'Zeile 1\nZeile 2', faellig: '2027-01-15', bezug_label: 'Musterbau & Co', vonName: 'Erika Beispiel', basis: 'https://muster.scaffoldos.de' })
    expect(m.subject).toBe('Neue Aufgabe: Angebot schreiben <b>')
    expect(m.html).toContain('Angebot schreiben &lt;b&gt;')
    expect(m.html).not.toContain('<b>')
    expect(m.html).toContain('href="https://muster.scaffoldos.de/aufgaben?aufgabe=id-1"')
    expect(m.html).toContain('15.01.2027')
    expect(m.html).toContain('Musterbau &amp; Co')
    expect(m.html).toContain('Erika Beispiel')
    expect(m.html).toContain('Zeile 1<br>Zeile 2')
  })
  it('ohne Zusatzangaben bleibt die Mail schlank', () => {
    const m = zuweisungsMail({ id: 'x', titel: 'Rückruf', basis: 'https://a.de' })
    expect(m.html).not.toContain('<table')
    expect(m.html).toContain('Aufgabe öffnen')
  })
})
