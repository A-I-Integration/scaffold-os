import { describe, it, expect } from 'vitest'
import { STANDARD_EINSTELLUNGEN, normalisiereBonitaetEinstellungen, pruefeBonitaetEinstellungen, bewertungLabel } from '../bonitaet-einstellungen'
import { berechneScore, type ScoreEingabe } from '../kunden-score'

const basis: ScoreEingabe = { rechnungen: 3, ueberfaellig: 0, mahnungen: 0, zahlungsdauerTage: null, offen: 0, beauftragtNetto: 0, kreditlimit: null, vorkasse: false, bewertung: null }

describe('Bewertungseinstellungen', () => {
  it('leer oder unlesbar → Standard', () => {
    expect(normalisiereBonitaetEinstellungen(null)).toEqual(STANDARD_EINSTELLUNGEN)
    expect(normalisiereBonitaetEinstellungen('x')).toEqual(STANDARD_EINSTELLUNGEN)
  })
  it('übernimmt eigene Bezeichnung und Abzug, leere Bezeichnung → Standard', () => {
    const e = normalisiereBonitaetEinstellungen({ bezeichnungen: { C: 'Sperrkunde', B: '  ' }, abzuege: { C: '45', B: 'abc' } })
    expect(e.bezeichnungen.C).toBe('Sperrkunde')
    expect(e.bezeichnungen.B).toBe(STANDARD_EINSTELLUNGEN.bezeichnungen.B)
    expect(e.abzuege.C).toBe(45)
    expect(e.abzuege.B).toBe(15)
  })
  it('Grenzen: orange muss unter grün liegen, sonst Standard', () => {
    const e = normalisiereBonitaetEinstellungen({ gruenAb: 60, orangeAb: 70 })
    expect([e.gruenAb, e.orangeAb]).toEqual([75, 50])
    const ok = normalisiereBonitaetEinstellungen({ gruenAb: 85, orangeAb: 60 })
    expect([ok.gruenAb, ok.orangeAb]).toEqual([85, 60])
  })
  it('Prüfung meldet Fehler', () => {
    expect(pruefeBonitaetEinstellungen({ gruenAb: 50, orangeAb: 50 })).toMatch(/kleiner/)
    expect(pruefeBonitaetEinstellungen({ abzuege: { C: 150 } })).toMatch(/Stufe C/)
    expect(pruefeBonitaetEinstellungen({ gruenAb: 'x' })).toMatch(/Grün/)
    expect(pruefeBonitaetEinstellungen({ gruenAb: 80, orangeAb: 40, abzuege: { C: 20 } })).toBeNull()
    expect(pruefeBonitaetEinstellungen(null)).toBeNull()
  })
  it('Label nach Einstellung', () => {
    const e = normalisiereBonitaetEinstellungen({ bezeichnungen: { C: 'Sperrkunde' } })
    expect(bewertungLabel('C', e)).toBe('Sperrkunde')
    expect(bewertungLabel(null, e)).toBe('')
  })
  it('Score nutzt eigenen Abzug und eigene Ampel-Grenzen', () => {
    expect(berechneScore({ ...basis, bewertung: 'C' }).score).toBe(70)
    const e = normalisiereBonitaetEinstellungen({ abzuege: { C: 60 }, gruenAb: 90, orangeAb: 30 })
    const r = berechneScore({ ...basis, bewertung: 'C' }, e)
    expect(r.score).toBe(40)
    expect(r.ampel).toBe('orange')
    expect(berechneScore({ ...basis, bewertung: 'A' }, e).ampel).toBe('gruen')
    expect(berechneScore({ ...basis, bewertung: 'A' }, normalisiereBonitaetEinstellungen({ gruenAb: 98, orangeAb: 96 })).ampel).toBe('rot')
  })
})
