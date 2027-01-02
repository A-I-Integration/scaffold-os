import { describe, it, expect } from 'vitest'
import {
  pruefeNeuesTicket, pruefeAenderung, pruefeKommentar, ticketFrist, sortiereTickets,
  ticketNummer, istDatum, statusVerlaufText, prioVerlaufText,
} from '@/lib/tickets'

const ID = '7c44dead-83c3-4c2e-becb-dfcc4266a8ec'

describe('pruefeNeuesTicket', () => {
  it('nimmt ein Ticket nur mit Titel und setzt Standardwerte', () => {
    const r = pruefeNeuesTicket({ titel: '  Gerüst wackelt  ' })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.daten.titel).toBe('Gerüst wackelt')
      expect(r.daten.art).toBe('sonstiges')
      expect(r.daten.prioritaet).toBe('normal')
      expect(r.daten.kunde_id).toBeNull()
      expect(r.daten.faellig).toBeNull()
      expect(r.daten.beschreibung).toBeNull()
    }
  })
  it('lehnt zu kurzen oder zu langen Titel ab', () => {
    expect(pruefeNeuesTicket({ titel: 'ab' }).ok).toBe(false)
    expect(pruefeNeuesTicket({ titel: 'x'.repeat(201) }).ok).toBe(false)
    expect(pruefeNeuesTicket(null).ok).toBe(false)
  })
  it('prüft Art, Priorität, IDs und Datum', () => {
    expect(pruefeNeuesTicket({ titel: 'Test', art: 'quatsch' }).ok).toBe(false)
    expect(pruefeNeuesTicket({ titel: 'Test', prioritaet: 'sofort' }).ok).toBe(false)
    expect(pruefeNeuesTicket({ titel: 'Test', kunde_id: 'abc' }).ok).toBe(false)
    expect(pruefeNeuesTicket({ titel: 'Test', zugewiesen_an: 'abc' }).ok).toBe(false)
    expect(pruefeNeuesTicket({ titel: 'Test', faellig: '2027-02-30' }).ok).toBe(false)
    const ok = pruefeNeuesTicket({ titel: 'Test', art: 'schaden', prioritaet: 'dringend', kunde_id: ID, zugewiesen_an: ID, faellig: '2027-02-28', bezug_label: ' Hof 3 ' })
    expect(ok.ok).toBe(true)
    if (ok.ok) { expect(ok.daten.bezug_label).toBe('Hof 3'); expect(ok.daten.art).toBe('schaden') }
  })
  it('leere Strings für optionale Felder gelten als nicht gesetzt', () => {
    const r = pruefeNeuesTicket({ titel: 'Test', kunde_id: '', zugewiesen_an: '', faellig: '', art: '', prioritaet: '' })
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.daten.kunde_id).toBeNull(); expect(r.daten.art).toBe('sonstiges') }
  })
})

describe('pruefeAenderung', () => {
  it('lässt nur die vier Felder zu und ignoriert den Rest', () => {
    const r = pruefeAenderung({ status: 'erledigt', titel: 'böse', created_by: ID })
    expect(r).toEqual({ ok: true, patch: { status: 'erledigt' } })
  })
  it('lehnt leere und ungültige Änderungen ab', () => {
    expect(pruefeAenderung({}).ok).toBe(false)
    expect(pruefeAenderung({ titel: 'nur Titel' }).ok).toBe(false)
    expect(pruefeAenderung({ status: 'weg' }).ok).toBe(false)
    expect(pruefeAenderung({ prioritaet: 'x' }).ok).toBe(false)
    expect(pruefeAenderung({ zugewiesen_an: 'x' }).ok).toBe(false)
    expect(pruefeAenderung({ faellig: 'morgen' }).ok).toBe(false)
  })
  it('null oder leer entfernt Zuständigen und Fälligkeit', () => {
    expect(pruefeAenderung({ zugewiesen_an: null })).toEqual({ ok: true, patch: { zugewiesen_an: null } })
    expect(pruefeAenderung({ faellig: '' })).toEqual({ ok: true, patch: { faellig: null } })
  })
})

describe('Kommentar, Datum, Nummer', () => {
  it('Kommentar', () => {
    expect(pruefeKommentar('  ')).toEqual({ ok: false, fehler: 'Bitte einen Kommentar eingeben.' })
    expect(pruefeKommentar('x'.repeat(2001)).ok).toBe(false)
    expect(pruefeKommentar(' Rückruf erledigt ')).toEqual({ ok: true, text: 'Rückruf erledigt' })
  })
  it('istDatum', () => {
    expect(istDatum('2027-01-02')).toBe(true)
    expect(istDatum('2027-13-01')).toBe(false)
    expect(istDatum('2027-02-29')).toBe(false)
    expect(istDatum(20270102)).toBe(false)
  })
  it('ticketNummer', () => {
    expect(ticketNummer(12)).toBe('T-0012')
    expect(ticketNummer('3')).toBe('T-0003')
    expect(ticketNummer(12345)).toBe('T-12345')
    expect(ticketNummer(null)).toBe('T-?')
    expect(ticketNummer(0)).toBe('T-?')
  })
})

describe('Frist und Sortierung', () => {
  const heute = '2027-01-02'
  it('ticketFrist', () => {
    expect(ticketFrist({ status: 'erledigt', faellig: '2020-01-01' }, heute)).toBe('erledigt')
    expect(ticketFrist({ status: 'offen', faellig: null }, heute)).toBe('offen')
    expect(ticketFrist({ status: 'offen', faellig: '2027-01-01' }, heute)).toBe('ueberfaellig')
    expect(ticketFrist({ status: 'wartet', faellig: heute }, heute)).toBe('heute')
    expect(ticketFrist({ status: 'offen', faellig: '2027-01-03' }, heute)).toBe('offen')
  })
  it('sortiereTickets: Offene vor Erledigten, dann Priorität, Fälligkeit, neueste zuerst', () => {
    const t = (ticket_nr: number, status: string, prioritaet: string, faellig: string | null) => ({ ticket_nr, status, prioritaet, faellig })
    const liste = [
      t(1, 'erledigt', 'dringend', null),
      t(2, 'offen', 'normal', '2027-01-10'),
      t(3, 'offen', 'dringend', null),
      t(4, 'offen', 'normal', '2027-01-05'),
      t(5, 'offen', 'normal', null),
      t(6, 'offen', 'normal', null),
    ]
    expect(sortiereTickets(liste).map((x) => x.ticket_nr)).toEqual([3, 4, 2, 6, 5, 1])
    expect(liste[0].ticket_nr).toBe(1) // Eingabe bleibt unverändert
  })
  it('Verlauftexte', () => {
    expect(statusVerlaufText('offen', 'erledigt')).toBe('Status: Offen → Erledigt')
    expect(prioVerlaufText('normal', 'hoch')).toBe('Priorität: Normal → Hoch')
  })
})
