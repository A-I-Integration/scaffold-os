import { describe, it, expect } from 'vitest'
import { erkenneStandgeruestTeilleistung, istMonteurstunde, lvSchluessel, lvVorschlag, lvVorschlagMitGedaechtnis, STANDARD_STUNDENSATZ, STANDARD_STUNDEN_PRO_QM } from '../lv-vorschlag'

describe('Teilleistungen des Standgerüsts erkennen', () => {
  it('erkennt Aufbau, Vorhaltung und Abbau', () => {
    expect(erkenneStandgeruestTeilleistung('Aufbauen längenorientiert Standgerüst Arbeitsgerüst W06', 'm²')).toBe('aufbau')
    expect(erkenneStandgeruestTeilleistung('Gebrauchsüberlassung - Standgerüst', 'm²Wo')).toBe('vorhaltung')
    expect(erkenneStandgeruestTeilleistung('Gebrauchsüberlassung - Standgerüst', 'm2 Wo')).toBe('vorhaltung')
    expect(erkenneStandgeruestTeilleistung('Abbau - Standgerüst', 'm²')).toBe('abbau')
  })
  it('lässt andere Bauteile und Einheiten aus', () => {
    expect(erkenneStandgeruestTeilleistung('Aufbau - Schutzfolie unter Gerüststandflächen', 'm²')).toBeNull()
    expect(erkenneStandgeruestTeilleistung('Umbauen Außen-/ Fassadengerüst', 'm²')).toBeNull()
    expect(erkenneStandgeruestTeilleistung('Gebrauchsüberlassung - Belagsverbreiterung', 'mWo')).toBeNull()
    expect(erkenneStandgeruestTeilleistung('Aufbauen Dachfanggerüst Netz', 'm')).toBeNull()
    expect(erkenneStandgeruestTeilleistung('Abbau - Standgerüst', 'St')).toBeNull()
    expect(erkenneStandgeruestTeilleistung('Aufbau Raumgerüst Treppenhaus', 'St')).toBeNull()
  })
})

describe('Preisvorschlag je Teilleistung', () => {
  const g = { stundensatz: 60, stundenProQm: 0.2 }
  it('Aufbau und Abbau: Lohn je m² zur Hälfte, durch 0,75', () => {
    // 0,2 h × 60 € × 0,5 = 6,00 € Kosten → / 0,75 = 8,00 €
    expect(lvVorschlag('Aufbauen längenorientiert Standgerüst', 'm²', g)?.preis).toBe(8)
    expect(lvVorschlag('Abbau - Standgerüst', 'm²', g)?.preis).toBe(8)
  })
  it('ohne Einstellungen gelten die Engine-Standardwerte', () => {
    const erwartet = Math.round((STANDARD_STUNDEN_PRO_QM * STANDARD_STUNDENSATZ * 0.5 / 0.75) * 100) / 100
    expect(lvVorschlag('Abbau - Standgerüst', 'm²', {})?.preis).toBe(erwartet)
  })
  it('Vorhaltung nur mit eingegebenem Satz', () => {
    expect(lvVorschlag('Gebrauchsüberlassung - Standgerüst', 'm²Wo', g)).toBeNull()
    expect(lvVorschlag('Gebrauchsüberlassung - Standgerüst', 'm²Wo', { ...g, vorhaltesatzProQmWoche: 0.45 })?.preis).toBe(0.45)
    expect(lvVorschlag('Gebrauchsüberlassung - Standgerüst', 'm²Wo', { ...g, vorhaltesatzProQmWoche: 0 })).toBeNull()
  })
  it('liefert für fremde Positionen nichts', () => {
    expect(lvVorschlag('Baustelle einrichten', 'St', g)).toBeNull()
  })
})

describe('Preisgedächtnis: Schlüssel', () => {
  it('vereinheitlicht Schreibweise, Satzzeichen und Einheit', () => {
    expect(lvSchluessel('Aufbau - Schutzfolie unter Gerüststandflächen', 'm²')).toBe(lvSchluessel('  aufbau  schutzfolie UNTER Gerüststandflächen ', 'm2'))
    expect(lvSchluessel('Gebrauchsüberlassung - Standgerüst', 'm²Wo')).toBe(lvSchluessel('Gebrauchsueberlassung Standgeruest', 'm2 Wo'))
  })
  it('hält Maße auseinander und unterscheidet die Einheit', () => {
    expect(lvSchluessel('Treppenturm 3,5 m', 'St')).not.toBe(lvSchluessel('Treppenturm 7,0 m', 'St'))
    expect(lvSchluessel('Treppenturm 3,5 m', 'St')).toBe(lvSchluessel('Treppenturm 3,5 m', 'St'))
    expect(lvSchluessel('Gebrauchsüberlassung - Seitenschutz', 'mWo')).not.toBe(lvSchluessel('Gebrauchsüberlassung - Seitenschutz', 'm'))
  })
})

describe('Preisgedächtnis: Vorschlag', () => {
  const g = { stundensatz: 60, stundenProQm: 0.2 }
  const merk = { [lvSchluessel('Aufbauen Seitenschutz Gerüstlage', 'm')]: { preis: 3.2, aktualisiert: '2026-12-29T10:00:00Z' } }
  it('liefert den gemerkten Preis für dieselbe Position', () => {
    const v = lvVorschlagMitGedaechtnis('Aufbauen Seitenschutz Gerüstlage', 'm', g, merk)
    expect(v?.preis).toBe(3.2)
    expect(v?.art).toBe('gemerkt')
    expect(v?.hinweis).toMatch(/früher/)
  })
  it('gemerkter Preis schlägt die Berechnung, auch ohne Vorhaltesatz', () => {
    const m = { [lvSchluessel('Gebrauchsüberlassung - Standgerüst', 'm²Wo')]: { preis: 0.41 } }
    expect(lvVorschlagMitGedaechtnis('Gebrauchsüberlassung - Standgerüst', 'm²Wo', g, m)?.preis).toBe(0.41)
    expect(lvVorschlagMitGedaechtnis('Abbau - Standgerüst', 'm²', g, m)?.art).toBe('abbau')
  })
  it('ohne Treffer und ohne Regel: kein Vorschlag', () => {
    expect(lvVorschlagMitGedaechtnis('Aufbauen Dachfanggerüst Netz', 'm', g, merk)).toBeNull()
    expect(lvVorschlagMitGedaechtnis('Aufbauen Seitenschutz Gerüstlage', 'm', g, {})).toBeNull()
  })
  it('ignoriert unbrauchbare gemerkte Preise', () => {
    const m = { [lvSchluessel('Aufbauen Seitenschutz Gerüstlage', 'm')]: { preis: 0 } }
    expect(lvVorschlagMitGedaechtnis('Aufbauen Seitenschutz Gerüstlage', 'm', g, m)).toBeNull()
  })
})

describe('Monteurstunden', () => {
  it('erkennt die drei Qualifikationen, nicht Fahrer oder Fahrten', () => {
    expect(istMonteurstunde('Gerüstmonteurstunden "Vorarbeiter"', 'h')).toBe(true)
    expect(istMonteurstunde('Gerüstmonteurstunden "Facharbeiter"', 'h')).toBe(true)
    expect(istMonteurstunde('Gerüstmonteurstunden "Bauhelfer"', 'h')).toBe(true)
    expect(istMonteurstunde('Stunden LKW Fahrer', 'h')).toBe(false)
    expect(istMonteurstunde('An- und Abfahrt', 'St')).toBe(false)
    expect(istMonteurstunde('Gerüstmonteurstunden "Facharbeiter"', 'm')).toBe(false)
  })
  it('Stundensatz geteilt durch 0,75', () => {
    // 60 € / 0,75 = 80,00 €
    const v = lvVorschlag('Gerüstmonteurstunden "Bauhelfer"', 'h', { stundensatz: 60 })
    expect(v?.preis).toBe(80)
    expect(v?.art).toBe('stunden')
    expect(lvVorschlag('Stunden LKW Fahrer', 'h', { stundensatz: 60 })).toBeNull()
  })
  it('ohne Einstellung gilt der Engine-Standard', () => {
    expect(lvVorschlag('Gerüstmonteurstunden "Facharbeiter"', 'h', {})?.preis).toBe(Math.round((STANDARD_STUNDENSATZ / 0.75) * 100) / 100)
  })
})
