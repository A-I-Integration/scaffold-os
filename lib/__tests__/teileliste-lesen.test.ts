import { describe, expect, it } from 'vitest'
import { leseTeileliste } from '@/lib/teileliste-lesen'
import type { PdfZeile } from '@/lib/fremdangebot-lesen'

const z = (...s: string[]): PdfZeile => ({ y: 0, zellen: s.map((t, i) => ({ x: i * 10, s: t })) })

// Zeilen wie in der Layher-Ladeliste „Layher Uni Standard Gerüst 1401109“ (Preisspalten leer)
const SEITE: PdfZeile[] = [
  z('Auftrag-Nr.:', 'Zusammenstellung'),
  z('Projekt:', 'Layher Uni Standard Gerüst 1401109'),
  z('Standhöhe: 9,38 m; Gerüsthöhe: 10,61 m; Arbeitshöhe: 11,38 m'),
  z('Zulässige Belastung 2 kN/m² auf maximal einer Arbeitsebene'),
  z('Pos. Anzahl Art.-Nr. Bezeichnung E.-Preis [€] Preis [€] E.-Gew. [kg] Gew. [kg]'),
  z('1', '21', '1205285', 'FG GEL', 'Ä', 'NDER 2.85 M', '3,60', '75,60'),
  z('2 8 1208285 FG DIAGONALE 3.35 M 4,10 32,80'),
  z('3 2 1208295 FG DIAGONALE 075X285 2.95 M 3,75 7,50'),
  z('4 1 1211285 FG BASISROHR 2.85 M 12,20 12,20'),
  z('5 5 1242285 FG DURCHSTIEGBRUECKE 2.85 M 21,60 108,00'),
  z('6 20 1250000 FG FEDERSTECKER 11 MM DORN 0,10 2,00'),
  z('7 10 1297008 FG ALU-STANDLEITER 75/8 SPR 8,60 86,00'),
  z('8 1 1300010 FG UNI MONTAGEHAKEN / O T19 (2er-SET) 1,20 1,20'),
  z('9 2 1323320 FG FAHRBALKEN M BUEGEL 3.2M VERST. 42,50 85,00'),
  z('10 4 1359200 FG PA-SPI-LENKROLLE 700 T19/O/D=200 6,80 27,20'),
  z('11 2 1438075 FG STIRN-BORDBRETT ORANGE 0.75 M 1,60 3,20'),
  z('12 2 1439285 FG LAENGS-BORDBRETT ORANGE 2.85 M 5,60 11,20'),
  z('Summe: 451,90 kg'),
]

describe('Teileliste einlesen', () => {
  it('liest alle 12 Positionen mit Anzahl, Art.-Nr., Bezeichnung und Gewichten', () => {
    const e = leseTeileliste([SEITE])
    expect(e.positionen).toHaveLength(12)
    expect(e.positionen[0]).toMatchObject({ pos: 1, anzahl: 21, artikelnr: '1205285', bezeichnung: 'FG GELÄNDER 2.85 M', einzelgewichtKg: 3.6, gewichtKg: 75.6, einzelpreis: null, preis: null })
    expect(e.positionen[7].bezeichnung).toBe('FG UNI MONTAGEHAKEN / O T19 (2er-SET)')
    expect(e.positionen[9].bezeichnung).toBe('FG PA-SPI-LENKROLLE 700 T19/O/D=200')
    expect(e.positionen[5]).toMatchObject({ anzahl: 20, bezeichnung: 'FG FEDERSTECKER 11 MM DORN', einzelgewichtKg: 0.1, gewichtKg: 2 })
  })
  it('Summe stimmt (451,90 kg) und es gibt keine Warnung', () => {
    const e = leseTeileliste([SEITE])
    expect(e.summeKgLaut).toBe(451.9)
    expect(e.summeKgBerechnet).toBe(451.9)
    expect(e.warnungen).toEqual([])
  })
  it('übernimmt den Kopf wörtlich', () => {
    const e = leseTeileliste([SEITE])
    expect(e.kopf.some((k) => k.startsWith('Projekt:') && k.includes('1401109'))).toBe(true)
    expect(e.kopf.some((k) => k.startsWith('Standhöhe: 9,38 m'))).toBe(true)
    expect(e.kopf.some((k) => k.startsWith('Zulässige Belastung'))).toBe(true)
  })
  it('liest auch vier Zahlen am Zeilenende (Einzelpreis, Preis, Einzelgewicht, Gewicht)', () => {
    const e = leseTeileliste([[z('1 2 1205285 FG GELÄNDER 2.85 M 10,00 20,00 3,60 7,20')]])
    expect(e.positionen[0]).toMatchObject({ einzelpreis: 10, preis: 20, einzelgewichtKg: 3.6, gewichtKg: 7.2 })
  })
  it('meldet falsche Rechnung, abweichende Summe und Lücken statt sie zu verstecken', () => {
    const e = leseTeileliste([[z('1 2 1205285 FG GELÄNDER 2.85 M 3,60 8,00'), z('3 1 1211285 FG BASISROHR 2.85 M 12,20 12,20'), z('Summe: 30,00 kg')]])
    expect(e.warnungen.some((w) => w.includes('2 × 3,6'))).toBe(true)
    expect(e.warnungen.some((w) => w.includes('weicht'))).toBe(true)
    expect(e.warnungen.some((w) => w.includes('lückenlos'))).toBe(true)
  })
  it('meldet, wenn nichts erkannt wird', () => {
    expect(leseTeileliste([[z('Irgendein Text')]]).warnungen[0]).toContain('keine Positionen')
  })
})
