import { describe, it, expect } from 'vitest'
import { standAusFeldmass, vorbelegungAusVorherigem, flaecheStand, konsolenLfmStand, felderStehen, wertStandAus, normalisiereStand, feldKey } from '../feldmass-stand'
import type { Feldmass } from '../feldmass'

const f = (b: string, h: string) => ({ breite: b, hoehe: h })
const FM: Feldmass = {
  hoehenZuschlagM: '2,00',
  seiten: [
    { name: 'Straßenseite', felder: [f('1,57', '6,20'), f('2,57', '6,20'), f('2,07', '8,20')], konsolen: [{ bezeichnung: 'Konsole groß', anzahl: '4', breite: '2,57' }] },
    { name: 'Rechte Seite', felder: [f('0,78', '6,20'), f('1,09', '6,20')], konsolen: [] },
  ],
}
const nur = (...keys: string[]) => (k: string) => keys.includes(k)

describe('Stand aus dem Feldmaß', () => {
  const alle = standAusFeldmass(FM, () => true)
  it('Fläche = Summe der Felder, die stehen', () => {
    expect(flaecheStand(alle)).toBe(9.73 + 15.93 + 16.97 + 4.84 + 6.76)
    const teil = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1)))
    expect(flaecheStand(teil)).toBe(25.66)
    expect(felderStehen(teil)).toBe(2)
    expect(flaecheStand(standAusFeldmass(FM, () => false))).toBe(0)
  })
  it('Konsolen zählen nur in lfm', () => {
    expect(konsolenLfmStand(standAusFeldmass(FM, nur(feldKey(0, 'k', 0))))).toBe(10.28)
    expect(flaecheStand(standAusFeldmass(FM, nur(feldKey(0, 'k', 0))))).toBe(0)
  })
})

describe('Teilabrechnungen: bisher / neu / offen', () => {
  const erster = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1))) // 65 %-Stand: 2 Felder Straßenseite
  it('Vorbelegung übernimmt, was schon stand', () => {
    expect([...vorbelegungAusVorherigem(FM, erster)].sort()).toEqual([feldKey(0, 'f', 0), feldKey(0, 'f', 1)].sort())
    expect(vorbelegungAusVorherigem(FM, null).size).toBe(0)
  })
  it('zweiter Stand: bisherige Felder „bisher“, dazugekommene „neu“', () => {
    const zweiter = standAusFeldmass(FM, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1), feldKey(0, 'f', 2), feldKey(1, 'f', 0), feldKey(0, 'k', 0)))
    const a = wertStandAus(zweiter, erster)
    expect(a.zeilen.map((z) => z.status)).toEqual(['bisher', 'bisher', 'neu', 'neu', 'offen'])
    expect(a.bisherM2).toBe(25.66)
    expect(a.neuM2).toBe(21.81) // 16,97 + 4,84
    expect(a.kumuliertM2).toBe(47.47)
    expect(a.neuLfm).toBe(10.28)
  })
  it('erste Abrechnung ohne Vorgänger: alles Gestellte ist neu', () => {
    const a = wertStandAus(erster, null)
    expect(a.neuM2).toBe(25.66)
    expect(a.bisherM2).toBe(0)
  })
  it('geänderte Maße eines Feldes zählen nicht mehr als „bisher“', () => {
    const geaendert: Feldmass = { ...FM, seiten: [{ ...FM.seiten[0], felder: [f('1,57', '6,20'), f('2,60', '6,20'), f('2,07', '8,20')] }, FM.seiten[1]] }
    const jetzt = standAusFeldmass(geaendert, nur(feldKey(0, 'f', 0), feldKey(0, 'f', 1)))
    const a = wertStandAus(jetzt, erster)
    expect(a.zeilen.map((z) => z.status).slice(0, 2)).toEqual(['bisher', 'neu'])
  })
})

describe('Speichern', () => {
  it('normalisiert defensiv', () => {
    const st = standAusFeldmass(FM, () => true)
    expect(normalisiereStand(JSON.parse(JSON.stringify(st)))).toEqual(st)
    expect(normalisiereStand('x')).toBeUndefined()
    expect(normalisiereStand({ seiten: [] })).toBeUndefined()
    expect(normalisiereStand({ seiten: [{ name: 'A', felder: [{ breite: '2,5', hoehe: 6, flaecheM2: 15, steht: 'ja' }] }] })?.seiten[0].felder[0].steht).toBe(false)
  })
})
