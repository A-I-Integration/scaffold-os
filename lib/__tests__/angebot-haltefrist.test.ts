import { describe, it, expect } from 'vitest'
import { erinnerungAusFirma, erinnerungsAufgabe, fristStand, fristZaehlt, gueltigBisAb, haltefristAusFirma, leseAngebotGueltigBis, plusTage, pruefeHaltefristEingabe, tageBisIso, wirksamesGueltigBis } from '../angebot-haltefrist'

describe('Angebotshaltefrist', () => {
  it('Firmen-Standard: 30 Tage und 5 Tage Erinnerung, wenn nichts eingetragen oder Unsinn', () => {
    expect(haltefristAusFirma(null)).toBe(30)
    expect(haltefristAusFirma({ angebot_haltefrist_tage: null })).toBe(30)
    expect(haltefristAusFirma({ angebot_haltefrist_tage: 0 })).toBe(30)
    expect(haltefristAusFirma({ angebot_haltefrist_tage: 400 })).toBe(30)
    expect(haltefristAusFirma({ angebot_haltefrist_tage: 14 })).toBe(14)
    expect(haltefristAusFirma({ angebot_haltefrist_tage: '21' })).toBe(21)
    expect(erinnerungAusFirma(null)).toBe(5)
    expect(erinnerungAusFirma({ angebot_erinnerung_tage: 0 })).toBe(0)
    expect(erinnerungAusFirma({ angebot_erinnerung_tage: 10 })).toBe(10)
  })

  it('prüft Eingaben der Einstellung', () => {
    expect(pruefeHaltefristEingabe('', 'haltefrist')).toEqual({ ok: true, wert: null })
    expect(pruefeHaltefristEingabe('14', 'haltefrist')).toEqual({ ok: true, wert: 14 })
    expect(pruefeHaltefristEingabe('0', 'haltefrist').ok).toBe(false)
    expect(pruefeHaltefristEingabe('0', 'erinnerung')).toEqual({ ok: true, wert: 0 })
    expect(pruefeHaltefristEingabe('1,5', 'haltefrist').ok).toBe(false)
    expect(pruefeHaltefristEingabe('366', 'erinnerung').ok).toBe(false)
  })

  it('rechnet Kalendertage, auch über Monats- und Jahresgrenzen', () => {
    expect(plusTage('2026-12-20', 30)).toBe('2027-01-19')
    expect(plusTage('2026-01-31', 1)).toBe('2026-02-01')
    expect(plusTage('2027-01-19', -5)).toBe('2027-01-14')
    expect(gueltigBisAb('2026-12-20', 14)).toBe('2027-01-03')
    expect(tageBisIso('2027-01-19', '2026-12-20')).toBe(30)
    expect(tageBisIso('2026-12-19', '2026-12-20')).toBe(-1)
  })

  it('liest „Gültig bis“ aus den Projektdaten, sonst Datum + Standard', () => {
    expect(leseAngebotGueltigBis({ angebotGueltigBis: '2027-01-15' })).toBe('2027-01-15')
    expect(leseAngebotGueltigBis({ angebotGueltigBis: '15.01.2027' })).toBeNull()
    expect(leseAngebotGueltigBis(null)).toBeNull()
    expect(wirksamesGueltigBis({ angebotGueltigBis: '2027-01-15' }, { angebot_haltefrist_tage: 14 }, '2026-12-20')).toBe('2027-01-15')
    expect(wirksamesGueltigBis({}, { angebot_haltefrist_tage: 14 }, '2026-12-20')).toBe('2027-01-03')
    expect(wirksamesGueltigBis({}, null, '2026-12-20')).toBe('2027-01-19')
  })

  it('Stand der Frist: ok, bald (innerhalb Erinnerung), heute, abgelaufen', () => {
    expect(fristStand('2027-01-19', '2026-12-20', 5)).toMatchObject({ stufe: 'ok', tage: 30 })
    expect(fristStand('2026-12-24', '2026-12-20', 5)).toMatchObject({ stufe: 'bald', tage: 4 })
    expect(fristStand('2026-12-20', '2026-12-20', 5).text).toContain('heute')
    expect(fristStand('2026-12-18', '2026-12-20', 5)).toMatchObject({ stufe: 'abgelaufen', tage: -2 })
    expect(fristStand('2026-12-18', '2026-12-20', 5).text).toContain('18.12.2026')
    // 0 Erinnerungstage: trotzdem am letzten Tag „bald“
    expect(fristStand('2026-12-21', '2026-12-20', 0).stufe).toBe('bald')
    expect(fristStand('2026-12-22', '2026-12-20', 0).stufe).toBe('ok')
  })

  it('Frist zählt nur für offene Angebote', () => {
    expect(fristZaehlt('erstellt')).toBe(true)
    expect(fristZaehlt(undefined)).toBe(true)
    expect(fristZaehlt('versendet')).toBe(true)
    expect(fristZaehlt('angenommen')).toBe(false)
    expect(fristZaehlt('abgelehnt')).toBe(false)
  })

  it('Erinnerungs-Aufgabe: Fälligkeit = Gültig-bis minus Tage; 0 = keine', () => {
    const a = erinnerungsAufgabe('2027-01-19', 5, 'Fassade Müller')
    expect(a).toMatchObject({ titel: 'Angebot nachfassen: Fassade Müller', faellig: '2027-01-14' })
    expect(a?.beschreibung).toContain('19.01.2027')
    expect(erinnerungsAufgabe('2027-01-19', 0, 'x')).toBeNull()
  })
})
