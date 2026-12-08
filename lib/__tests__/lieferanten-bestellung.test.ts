import { describe, it, expect } from 'vitest'
import { zaehleStatus, sortiereUebersicht, rechnungVorbelegung, pruefeBestellung, pruefeAntwort, linkZustand, darfAntworten, oeffentlicheSicht, preisText, type Bestellung } from '@/lib/lieferanten-bestellung'

const basis: Bestellung = {
  id: 'i', project_id: 'p', token: 't', lieferant: 'Muster Aufzüge GmbH', geraet: 'Bauaufzug 500 kg', menge: 1, wunsch_von: '2027-01-11', wunsch_bis: null, hinweis: null,
  status: 'angefragt', antwort_von: null, antwort_am: null, liefertermin: null, geraete_nr: null, preis_netto: null, preis_einheit: null, antwort_hinweis: null,
  created_at: '2026-12-08T08:00:00Z', expires_at: '2027-02-06T08:00:00Z',
}
const jetzt = new Date('2026-12-10T10:00:00Z')

describe('Bestellung beim Lieferanten: Eingabe des Büros', () => {
  it('Pflichtfelder und Vorgaben', () => {
    expect(pruefeBestellung({ lieferant: ' Muster Aufzüge GmbH ', geraet: 'Bauaufzug 500 kg', wunsch_von: '2027-01-11' })).toEqual({ ok: true, werte: { lieferant: 'Muster Aufzüge GmbH', geraet: 'Bauaufzug 500 kg', menge: 1, wunsch_von: '2027-01-11', wunsch_bis: null, hinweis: null } })
    expect(pruefeBestellung({ geraet: 'x', wunsch_von: '2027-01-11' })).toEqual({ ok: false, fehler: 'Bitte den Lieferanten angeben.' })
    expect(pruefeBestellung({ lieferant: 'a', wunsch_von: '2027-01-11' }).ok).toBe(false)
    expect(pruefeBestellung({ lieferant: 'a', geraet: 'b', wunsch_von: '11.01.2027' }).ok).toBe(false)
    expect(pruefeBestellung({ lieferant: 'a', geraet: 'b', wunsch_von: '2027-01-11', menge: '0' }).ok).toBe(false)
    expect(pruefeBestellung({ lieferant: 'a', geraet: 'b', wunsch_von: '2027-01-11', menge: '1,5' }).ok).toBe(false)
  })
  it('„bis“ darf nicht vor dem Liefertermin liegen', () => {
    expect(pruefeBestellung({ lieferant: 'a', geraet: 'b', wunsch_von: '2027-01-11', wunsch_bis: '2027-01-10' })).toEqual({ ok: false, fehler: '„Voraussichtlich bis“ liegt vor dem Liefertermin.' })
    expect(pruefeBestellung({ lieferant: 'a', geraet: 'b', wunsch_von: '2027-01-11', wunsch_bis: '2027-03-01', menge: 2 }).ok).toBe(true)
  })
})

describe('Bestellung beim Lieferanten: Antwort über den Link', () => {
  it('Bestätigung braucht Namen und Liefertermin; Preis nur mit Bezug', () => {
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'Erika Beispiel', liefertermin: '2027-01-12', geraete_nr: ' A-17 ', preis: '180,00', einheit: 'woche' })).toEqual({ ok: true, werte: { status: 'bestaetigt', antwort_von: 'Erika Beispiel', liefertermin: '2027-01-12', geraete_nr: 'A-17', preis_netto: 180, preis_einheit: 'woche', antwort_hinweis: null } })
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'Erika Beispiel', liefertermin: '2027-01-12' })).toMatchObject({ ok: true, werte: { preis_netto: null, preis_einheit: null } })
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'E', liefertermin: '2027-01-12' }).ok).toBe(false)
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'Erika Beispiel' }).ok).toBe(false)
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'Erika Beispiel', liefertermin: '2027-01-12', preis: 'abc', einheit: 'woche' }).ok).toBe(false)
    expect(pruefeAntwort({ entscheidung: 'bestaetigt', name: 'Erika Beispiel', liefertermin: '2027-01-12', preis: '180', einheit: 'jahr' }).ok).toBe(false)
  })
  it('Ablehnung braucht einen Grund und speichert keine Liefer- oder Preisangaben', () => {
    expect(pruefeAntwort({ entscheidung: 'abgelehnt', name: 'Erika Beispiel' }).ok).toBe(false)
    expect(pruefeAntwort({ entscheidung: 'abgelehnt', name: 'Erika Beispiel', hinweis: 'kein Gerät frei', liefertermin: '2027-01-12', preis: '5' })).toEqual({ ok: true, werte: { status: 'abgelehnt', antwort_von: 'Erika Beispiel', liefertermin: null, geraete_nr: null, preis_netto: null, preis_einheit: null, antwort_hinweis: 'kein Gerät frei' } })
    expect(pruefeAntwort({ entscheidung: 'storniert', name: 'Erika Beispiel' }).ok).toBe(false)
  })
  it('Zustand des Links: storniert und abgelaufen nehmen keine Antwort mehr an', () => {
    expect(linkZustand(basis, jetzt)).toBe('offen')
    expect(linkZustand({ ...basis, status: 'bestaetigt' }, jetzt)).toBe('beantwortet')
    expect(linkZustand({ ...basis, status: 'storniert' }, jetzt)).toBe('storniert')
    expect(linkZustand({ ...basis, expires_at: '2026-12-09T00:00:00Z' }, jetzt)).toBe('abgelaufen')
    expect(['offen', 'beantwortet', 'storniert', 'abgelaufen'].map((z) => darfAntworten(z as 'offen'))).toEqual([true, true, false, false])
  })
  it('öffentliche Sicht gibt weder Lieferantennamen noch interne Nummern oder den Token heraus', () => {
    const s = oeffentlicheSicht({ ...basis, status: 'bestaetigt', antwort_von: 'Erika Beispiel', antwort_am: '2026-12-09T09:00:00Z', liefertermin: '2027-01-12', preis_netto: 180, preis_einheit: 'woche' }, 'Musterweg 1, 48691 Vreden', { name: 'Gerüstbau Muster', ort: '48691 Vreden', telefon: null }, jetzt)
    const text = JSON.stringify(s)
    for (const geheim of ['"id"', 'project_id', 'token', 'created_by', 'Muster Aufzüge']) expect(text).not.toContain(geheim)
    expect(s.bestellung).toEqual({ geraet: 'Bauaufzug 500 kg', menge: 1, wunsch_von: '2027-01-11', wunsch_bis: null, hinweis: null, lieferadresse: 'Musterweg 1, 48691 Vreden' })
    expect(s.antwort?.liefertermin).toBe('2027-01-12')
    expect(oeffentlicheSicht(basis, null, { name: null, ort: null, telefon: null }, jetzt).antwort).toBeNull()
  })
  it('Preistext', () => {
    expect(preisText({ preis_netto: 180, preis_einheit: 'woche' })).toBe('180,00 € netto pro Woche')
    expect(preisText({ preis_netto: null, preis_einheit: null })).toBe('kein Preis angegeben')
  })
})

describe('Aus der bestätigten Bestellung die externe Rechnung vorbelegen', () => {
  it('Lieferant und Notiz mit Gerät, Gerätenummer und zugesagtem Preis', () => {
    expect(rechnungVorbelegung({ ...basis, menge: 2, geraete_nr: 'A-17', preis_netto: 180, preis_einheit: 'woche' })).toEqual({ lieferant: 'Muster Aufzüge GmbH', notiz: '2 × Bauaufzug 500 kg, Gerät A-17, zugesagt 180,00 € netto pro Woche' })
    expect(rechnungVorbelegung(basis)).toEqual({ lieferant: 'Muster Aufzüge GmbH', notiz: '1 × Bauaufzug 500 kg' })
  })
})

describe('Übersicht über alle Baustellen', () => {
  const l = [
    { status: 'bestaetigt' as const, wunsch_von: '2027-01-05' },
    { status: 'angefragt' as const, wunsch_von: '2027-02-01' },
    { status: 'storniert' as const, wunsch_von: '2027-01-01' },
    { status: 'angefragt' as const, wunsch_von: '2027-01-20' },
  ]
  it('zählt je Stand', () => { expect(zaehleStatus(l)).toEqual({ angefragt: 2, bestaetigt: 1, abgelehnt: 0, storniert: 1 }) })
  it('Wartende zuerst, darin der früheste Liefertermin oben; die Eingabe bleibt unverändert', () => {
    expect(sortiereUebersicht(l).map((b) => `${b.status} ${b.wunsch_von}`)).toEqual(['angefragt 2027-01-20', 'angefragt 2027-02-01', 'bestaetigt 2027-01-05', 'storniert 2027-01-01'])
    expect(l[0].status).toBe('bestaetigt')
  })
})
