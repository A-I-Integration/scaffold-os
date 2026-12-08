import { describe, it, expect } from 'vitest'
import { lesePins, setzePin, entfernePin, zaehlePins, PIN_MAX } from '../aufmass-pins'

const s2 = { laenge: '10', hoehe: '6', abschnitte: [{ bezeichnung: 'Hof', laenge: '8', hoehe: '5' }] }

describe('Foto-Pins an der Fassade', () => {
  it('legt an, ändert und liest; andere Angaben bleiben', () => {
    const a = setzePin(s2, 0, { id: 'p1', xM: 3.204, yM: 4.1, notiz: ' Vordach ' }, 10, 6)
    if ('fehler' in a) throw new Error(a.fehler)
    expect(lesePins(a.step2, 0)).toEqual([{ id: 'p1', xM: 3.2, yM: 4.1, notiz: 'Vordach' }])
    expect(a.step2.laenge).toBe('10')
    const b = setzePin(a.step2, 0, { id: 'p1', xM: 3.2, yM: 4.1, notiz: 'Glasvordach', fotoPfad: 'projects/x/fotos/1.jpg', fotoName: 'a.jpg' }, 10, 6)
    if ('fehler' in b) throw new Error(b.fehler)
    expect(lesePins(b.step2, 0)).toEqual([{ id: 'p1', xM: 3.2, yM: 4.1, notiz: 'Glasvordach', fotoPfad: 'projects/x/fotos/1.jpg', fotoName: 'a.jpg' }])
  })
  it('weitere Fassade: eigener Speicherort, Maße bleiben', () => {
    const a = setzePin(s2, 1, { id: 'p2', xM: 1, yM: 1, notiz: '' }, 8, 5)
    if ('fehler' in a) throw new Error(a.fehler)
    expect((a.step2.abschnitte as Record<string, unknown>[])[0]).toMatchObject({ bezeichnung: 'Hof', laenge: '8' })
    expect(lesePins(a.step2, 1)).toHaveLength(1)
    expect(lesePins(a.step2, 0)).toEqual([])
    expect(zaehlePins(a.step2, 2)).toBe(1)
  })
  it('begrenzt die Lage auf die Fassade', () => {
    const a = setzePin(s2, 0, { id: 'p', xM: 12, yM: -1, notiz: '' }, 10, 6)
    expect('step2' in a && lesePins(a.step2, 0)[0]).toMatchObject({ xM: 10, yM: 0 })
  })
  it('lehnt ab: unbekannte Fassade, zu lange Notiz, ohne Maße, zu viele Pins', () => {
    expect('fehler' in setzePin(s2, 5, { id: 'p', xM: 1, yM: 1, notiz: '' }, 8, 5)).toBe(true)
    expect('fehler' in setzePin(s2, 0, { id: 'p', xM: 1, yM: 1, notiz: 'x'.repeat(201) }, 10, 6)).toBe(true)
    expect('fehler' in setzePin(s2, 0, { id: 'p', xM: 1, yM: 1, notiz: '' }, 0, 6)).toBe(true)
    let s: unknown = s2
    for (let i = 0; i < PIN_MAX; i++) { const r = setzePin(s, 0, { id: 'p' + i, xM: 1, yM: 1, notiz: '' }, 10, 6); if ('fehler' in r) throw new Error(r.fehler); s = r.step2 }
    expect('fehler' in setzePin(s, 0, { id: 'neu', xM: 1, yM: 1, notiz: '' }, 10, 6)).toBe(true)
    expect('step2' in setzePin(s, 0, { id: 'p3', xM: 2, yM: 2, notiz: 'geändert' }, 10, 6)).toBe(true)
  })
  it('entfernt einen Pin; beschädigte Einträge fallen beim Lesen weg', () => {
    const a = setzePin(s2, 0, { id: 'p1', xM: 1, yM: 1, notiz: '' }, 10, 6)
    if ('fehler' in a) throw new Error(a.fehler)
    const b = entfernePin(a.step2, 0, 'p1')
    expect('step2' in b && lesePins(b.step2, 0)).toEqual([])
    expect(lesePins({ pinsHaupt: [null, { id: 'x' }, { id: 'ok', x: '1,5', y: 2 }] }, 0)).toEqual([{ id: 'ok', xM: 1.5, yM: 2, notiz: '' }])
  })
})
