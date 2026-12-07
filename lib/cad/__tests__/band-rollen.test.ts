import { describe, it, expect } from 'vitest'
import { rollZustand, rollSchritt } from '../band-rollen'

describe('Menüband seitlich rollen', () => {
  it('passt alles hinein: kein Pfeil', () => {
    expect(rollZustand(0, 1000, 1000)).toEqual({ links: false, rechts: false })
    expect(rollZustand(0, 1000, 1001.5)).toEqual({ links: false, rechts: false })
  })
  it('am Anfang: nur der Pfeil nach rechts', () => {
    expect(rollZustand(0, 1000, 1800)).toEqual({ links: false, rechts: true })
  })
  it('in der Mitte: beide Pfeile', () => {
    expect(rollZustand(300, 1000, 1800)).toEqual({ links: true, rechts: true })
  })
  it('am Ende: nur der Pfeil nach links, auch bei krummen Werten durch den Zoom', () => {
    expect(rollZustand(800, 1000, 1800)).toEqual({ links: true, rechts: false })
    expect(rollZustand(799.4, 1000, 1800.3)).toEqual({ links: true, rechts: false })
  })
  it('Schritt: gut drei Viertel der Breite, mindestens 120', () => {
    expect(rollSchritt(1000)).toBe(800)
    expect(rollSchritt(100)).toBe(120)
  })
})
