import { describe, it, expect } from 'vitest'
import { abArt, normalisiereSatz, normalisiereVorlage, setzeEin, vorlageFuer } from '../belegvorlage-maker'

describe('Belegvorlagen-Maker', () => {
  it('normalisiert KI-/Formular-Eingaben und begrenzt sie', () => {
    const v = normalisiereVorlage({ einleitung: ' Hallo {kunde} ', hinweise: [{ titel: 'A', text: 'x' }, { titel: '', text: '' }, 'kaputt'], schalter: { unterschrift: true, aufAbschlaege: 'ja' }, fremd: 1 })
    expect(v.einleitung).toBe('Hallo {kunde}')
    expect(v.hinweise).toEqual([{ titel: 'A', text: 'x' }])
    expect(v.schalter).toEqual({ aufAbschlaege: false, abzueglichRechnungen: false, zahlungsaufstellung: false, unterschrift: true })
    expect(v.einsatz).toBe('regel'); expect(normalisiereVorlage({ einsatz: 'immer' }).einsatz).toBe('immer'); expect(normalisiereVorlage({ einsatz: 'x' }).einsatz).toBe('regel')
    expect(normalisiereVorlage(null).hinweise).toEqual([])
    expect(normalisiereVorlage({ hinweise: Array.from({ length: 20 }, () => ({ titel: 't', text: 'x' })) }).hinweise).toHaveLength(8)
  })
  it('Satz: nur bekannte Arten', () => {
    expect(Object.keys(normalisiereSatz({ rechnung: { einleitung: 'a' }, quatsch: { einleitung: 'b' } }))).toEqual(['rechnung'])
  })
  it('gespeicherte Vorlage gewinnt, sonst gelten die Textfelder aus Phase 168', () => {
    const cs = { ab_begleittext: 'alt', ab_hinweis_diebstahl: 'D', ab_grussformel: 'G', belegvorlagen: { ab_mit_bestellnr: { einleitung: 'neu' } } }
    expect(vorlageFuer('ab_mit_bestellnr', cs).einleitung).toBe('neu')
    const alt = vorlageFuer('ab_ohne_bestellnr', cs)
    expect(alt.einleitung).toBe('alt'); expect(alt.hinweise[0].text).toBe('D'); expect(alt.schluss).toBe('G'); expect(alt.schalter.unterschrift).toBe(true)
    expect(vorlageFuer('rechnung', null).einleitung).toBe('')
  })
  it('wählt die AB-Vorlage nach Bestellnummer', () => {
    expect(abArt('B-1')).toBe('ab_mit_bestellnr'); expect(abArt('  ')).toBe('ab_ohne_bestellnr'); expect(abArt(null)).toBe('ab_ohne_bestellnr')
  })
  it('Platzhalter: bekannte werden ersetzt, unbekannte bleiben', () => {
    expect(setzeEin('{anrede} {kunde}, AB {ab_nummer} {x}', { kunde: 'Müller', ab_nummer: 'AB-1' })).toBe(' Müller, AB AB-1 {x}')
  })
})

import { waehleArt } from '../belegvorlage-maker'
describe('Einsatz der Vorlage', () => {
  const cs = (mit?: string, ohne?: string) => ({ belegvorlagen: { ...(mit ? { ab_mit_bestellnr: { einleitung: 'm', einsatz: mit } } : {}), ...(ohne ? { ab_ohne_bestellnr: { einleitung: 'o', einsatz: ohne } } : {}) } })
  it('ohne Einstellung gilt die Regel', () => {
    expect(waehleArt('ab_mit_bestellnr', null)).toBe('ab_mit_bestellnr'); expect(waehleArt('ab_ohne_bestellnr', cs('regel', 'regel'))).toBe('ab_ohne_bestellnr')
  })
  it('„immer“ gewinnt für alle Belege der Gruppe', () => {
    expect(waehleArt('ab_ohne_bestellnr', cs('immer', 'regel'))).toBe('ab_mit_bestellnr'); expect(waehleArt('ab_mit_bestellnr', cs('regel', 'immer'))).toBe('ab_ohne_bestellnr')
  })
  it('„nie“ weicht auf die andere Vorlage der Gruppe aus; gibt es keine, bleibt die Regel', () => {
    expect(waehleArt('ab_mit_bestellnr', cs('nie', 'regel'))).toBe('ab_ohne_bestellnr'); expect(waehleArt('ab_mit_bestellnr', cs('nie', 'nie'))).toBe('ab_mit_bestellnr')
    expect(waehleArt('rechnung', { belegvorlagen: { rechnung: { einleitung: 'r', einsatz: 'nie' } } })).toBe('rechnung')
  })
})
