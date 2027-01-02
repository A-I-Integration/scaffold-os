import { describe, it, expect } from 'vitest'
import { koordinaten, karteEinbettungUrl, karteGrossUrl, KARTE_QUELLE } from '../karte'

describe('koordinaten', () => {
  it('nimmt Zahlen und Text mit Komma', () => {
    expect(koordinaten(51.94, 6.83)).toEqual({ lat: 51.94, lng: 6.83 })
    expect(koordinaten('51,94', '6,83')).toEqual({ lat: 51.94, lng: 6.83 })
  })
  it('lehnt leere, ungültige und unmögliche Werte ab', () => {
    for (const [a, b] of [[null, 6], [51, undefined], ['', ''], ['x', 6], [95, 6], [51, 181], [0, 0], [NaN, 1]] as const) expect(koordinaten(a, b), `${a}/${b}`).toBeNull()
  })
})

describe('Karten-Adressen', () => {
  const k = { lat: 51.9432, lng: 6.8321 }
  it('Einbettung: OpenStreetMap, Markierung in der Mitte, Ausschnitt um die Baustelle', () => {
    const u = karteEinbettungUrl(k)
    expect(u.startsWith('https://www.openstreetmap.org/export/embed.html?bbox=')).toBe(true)
    expect(u).toContain('marker=51.943200%2C6.832100')
    const bbox = decodeURIComponent(u.split('bbox=')[1].split('&')[0]).split(',').map(Number)
    expect(bbox[0]).toBeLessThan(k.lng); expect(bbox[2]).toBeGreaterThan(k.lng)
    expect(bbox[1]).toBeLessThan(k.lat); expect(bbox[3]).toBeGreaterThan(k.lat)
  })
  it('Link zur großen Karte', () => {
    expect(karteGrossUrl(k)).toBe('https://www.openstreetmap.org/?mlat=51.943200&mlon=6.832100#map=17/51.943200/6.832100')
  })
  it('Quellenangabe vorhanden', () => { expect(KARTE_QUELLE).toContain('OpenStreetMap') })
})
