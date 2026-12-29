import { describe, it, expect } from 'vitest'
import { erkenneStandgeruestTeilleistung, lvVorschlag, STANDARD_STUNDENSATZ, STANDARD_STUNDEN_PRO_QM } from '../lv-vorschlag'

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
