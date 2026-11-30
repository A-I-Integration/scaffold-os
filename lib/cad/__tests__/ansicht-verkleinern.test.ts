import { describe, it, expect } from 'vitest'
import { zielGroesse } from '../ansicht-verkleinern'
describe('Ansicht verkleinern', () => {
  it('verkleinert proportional auf maxBreite', () => expect(zielGroesse(2800, 1400, 1400)).toEqual({ w: 1400, h: 700 }))
  it('vergrößert nie', () => expect(zielGroesse(800, 600, 1400)).toEqual({ w: 800, h: 600 }))
  it('leere Leinwand → 0', () => expect(zielGroesse(0, 600, 1400)).toEqual({ w: 0, h: 0 }))
})
