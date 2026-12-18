import { describe, it, expect } from 'vitest'
import { absageVorlage, absageBetreff } from '@/lib/absage-vorlage'

describe('Absageschreiben', () => {
  it('nennt das Projekt im Betreff', () => {
    expect(absageBetreff('Neubau Musterstraße 5')).toBe('Ihre Anfrage: Neubau Musterstraße 5')
  })
  it('kommt ohne Projektnamen aus und entfernt Zeilenumbrüche', () => {
    expect(absageBetreff('')).toBe('Ihre Anfrage')
    expect(absageBetreff(null)).toBe('Ihre Anfrage')
    expect(absageBetreff('A\nB')).toBe('Ihre Anfrage: A B')
  })
  it('begrenzt sehr lange Namen', () => {
    expect(absageBetreff('x'.repeat(500)).length).toBeLessThanOrEqual('Ihre Anfrage: '.length + 120)
  })
  it('Text enthält Dank und Absage, aber keine Begründung', () => {
    const t = absageVorlage('X').text
    expect(t).toContain('kein Angebot abzugeben')
    expect(t).toContain('Mit freundlichen Grüßen')
    expect(t.startsWith('Sehr geehrte Damen und Herren,')).toBe(true)
  })
})
