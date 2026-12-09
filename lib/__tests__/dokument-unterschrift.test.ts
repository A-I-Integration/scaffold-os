import { describe, it, expect } from 'vitest'
import { pruefeUnterschriftBild } from '../dokument-unterschrift'

const png = (n: number) => 'data:image/png;base64,' + 'A'.repeat(n)
describe('Unterschrift prüfen', () => {
  it('akzeptiert ein PNG', () => expect(pruefeUnterschriftBild(png(400)).ok).toBe(true))
  it('lehnt falsches Format, leer, zu klein, zu groß und Müll ab', () => {
    expect(pruefeUnterschriftBild('data:image/jpeg;base64,AAAA').ok).toBe(false)
    expect(pruefeUnterschriftBild(undefined).ok).toBe(false)
    expect(pruefeUnterschriftBild(png(50)).ok).toBe(false)
    expect(pruefeUnterschriftBild(png(300_000)).ok).toBe(false)
    expect(pruefeUnterschriftBild('data:image/png;base64,<script>' + 'A'.repeat(300)).ok).toBe(false)
  })
})
