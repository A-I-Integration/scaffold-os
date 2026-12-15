import { describe, it, expect } from 'vitest'
import { pruefeAufgabe, aufgabeStatus, bezugLink, sortiereAufgaben, bereinigeErledigtNotiz, NOTIZ_MAX } from '../aufgaben'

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

import { abrechnungsAufgaben, erinnerungText } from '../aufgaben'
describe('Erinnerung, wenn eine Aufgabe nach drei Tagen noch offen ist', () => {
  const a = { erledigt: false, faellig: null, zugewiesen_an: 'u1', created_at: '2026-12-08T13:00:00Z' }
  it('genau einmal ab dem dritten Tag, auch ohne Fälligkeitsdatum', () => {
    expect(faelligeErinnerung(a, '2026-12-10')).toBeNull()
    expect(faelligeErinnerung(a, '2026-12-11')).toBe('offen3')
    expect(faelligeErinnerung(a, '2026-12-20')).toBe('offen3')
    expect(faelligeErinnerung({ ...a, erinnerungen: markiereErinnerung(null, 'offen3', '2026-12-11') }, '2026-12-12')).toBeNull()
  })
  it('nicht für erledigte oder nicht zugewiesene Aufgaben', () => {
    expect(faelligeErinnerung({ ...a, erledigt: true }, '2026-12-11')).toBeNull()
    expect(faelligeErinnerung({ ...a, zugewiesen_an: null }, '2026-12-11')).toBeNull()
  })
  it('Fälligkeit geht vor; am selben Tag gibt es keine zweite Mail, am nächsten Tag folgt „noch offen“', () => {
    const f = { ...a, faellig: '2026-12-11' }
    expect(faelligeErinnerung(f, '2026-12-11')).toBe('heute')
    const nach = { ...f, erinnerungen: markiereErinnerung(null, 'heute', '2026-12-11') }
    expect(faelligeErinnerung(nach, '2026-12-11')).toBeNull()
    expect(faelligeErinnerung(nach, '2026-12-12')).toBe('ueberfaellig')
  })
  it('Texte für die Mail', () => {
    expect(erinnerungText('offen3', a)).toBe('noch offen, angelegt am 08.12.2026')
    expect(erinnerungText('heute', { faellig: '2026-12-11' })).toBe('heute fällig')
    expect(erinnerungText('ueberfaellig', { faellig: '2026-12-04' })).toBe('überfällig seit 04.12.2026')
  })
})

describe('Noch abzurechnen als Aufgaben', () => {
  const punkte = [
    { projectId: 'p1', name: 'Halle Nord', kunde: 'Musterbau', fehlt: [] },
    { projectId: 'p2', name: 'Wohnhaus', kunde: 'Beispiel GmbH', fehlt: ['Aufmaß', '2 offene Regieberichte'] },
    { projectId: 'p3', name: 'Kirche', kunde: '', fehlt: [] },
  ]
  const offene = [
    { id: 'a1', titel: 'Rechnung schreiben', bezug_id: 'p1', erledigt: false, zugewiesen_name: 'Erika Beispiel' },
    { id: 'a2', titel: 'Alt', bezug_id: 'p3', erledigt: true, zugewiesen_name: 'Max Muster' },
  ]
  const l = abrechnungsAufgaben(punkte, offene)
  it('unverteilte Punkte stehen oben, verteilte nennen die Person', () => {
    expect(l.map((x) => [x.projectId, x.aufgabe?.zugewiesenName ?? null])).toEqual([['p2', null], ['p3', null], ['p1', 'Erika Beispiel']])
  })
  it('Titel und Bezug für die neue Aufgabe', () => {
    expect(l[0]).toMatchObject({ titel: 'Rechnung vorbereiten, es fehlt: Aufmaß, 2 offene Regieberichte', bezugLabel: 'Wohnhaus · Beispiel GmbH' })
    expect(l[1]).toMatchObject({ titel: 'Rechnung schreiben', bezugLabel: 'Kirche' })
  })
  it('eine erledigte Aufgabe zählt nicht als verteilt', () => { expect(l.find((x) => x.projectId === 'p3')?.aufgabe).toBeNull() })
  it('ohne Punkte bleibt die Liste leer', () => { expect(abrechnungsAufgaben([], offene)).toEqual([]) })
})

import { abrechnungLink } from '../aufgaben'
describe('Abrechnungspunkt ist anklickbar', () => {
  it('führt in den Kundenordner der Baustelle, ohne Kunden ins Aufmaß', () => {
    expect(abrechnungLink({ projectId: 'p1', customerId: 'k1' })).toBe('/kunden/k1?baustelle=p1')
    expect(abrechnungLink({ projectId: 'p1', customerId: null })).toBe('/aufmass/cockpit/p1')
    expect(abrechnungLink({ projectId: 'p1' })).toBe('/aufmass/cockpit/p1')
  })
  it('Beginn und Kunde bleiben an der Aufgabe erhalten', () => {
    expect(abrechnungsAufgaben([{ projectId: 'p1', name: 'Halle', kunde: 'Musterbau', fehlt: [], beginn: '2026-11-02', customerId: 'k1' }], [])[0]).toMatchObject({ beginn: '2026-11-02', customerId: 'k1' })
  })
})

describe('Notiz beim Erledigen', () => {
  it('trimmt, lässt Zeilenumbrüche stehen, entfernt Steuerzeichen, kürzt und macht leer zu null', () => {
    expect(bereinigeErledigtNotiz('  Zeile 1\nZeile 2  ')).toBe('Zeile 1\nZeile 2')
    expect(bereinigeErledigtNotiz('a\u0000b')).toBe('ab')
    expect(bereinigeErledigtNotiz('   ')).toBeNull()
    expect(bereinigeErledigtNotiz(undefined)).toBeNull()
    expect(bereinigeErledigtNotiz(42)).toBeNull()
    expect(bereinigeErledigtNotiz('x'.repeat(NOTIZ_MAX + 50))).toHaveLength(NOTIZ_MAX)
  })
})

