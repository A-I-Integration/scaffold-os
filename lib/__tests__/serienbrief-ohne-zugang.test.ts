import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'
import { kennungFuerMitarbeiter, mitarbeiterName, ohneZugang } from '../serienbrief'

const m = (o: Partial<{ id: string; first_name: string | null; last_name: string | null; email: string | null; status: string; user_id: string | null }>) =>
  ({ id: 'x', first_name: 'Max', last_name: 'Müller', email: null, status: 'active', user_id: null, ...o })

describe('Serienbrief: Mitarbeiter ohne Zugang', () => {
  it('listet nur aktive Mitarbeiter ohne Zugang und mit Namen', () => {
    const l = ohneZugang([m({ id: 'a' }), m({ id: 'b', user_id: 'u1' }), m({ id: 'c', status: 'inactive' }), m({ id: 'd', first_name: '', last_name: null })])
    expect(l.map((e) => e.id)).toEqual(['a'])
  })
  it('bildet den Namen aus Vor- und Nachname', () => {
    expect(mitarbeiterName(m({}))).toBe('Max Müller')
    expect(mitarbeiterName(m({ first_name: null }))).toBe('Müller')
  })
  it('nimmt die E-Mail als Kennung, sonst einen Benutzernamen ohne Umlaute', () => {
    expect(kennungFuerMitarbeiter(m({ email: 'max@firma.de' }))).toBe('max@firma.de')
    expect(kennungFuerMitarbeiter(m({}))).toBe('max.mueller@login.scaffoldos.de')
  })
  it('zählt bei vergebener Kennung hoch und lässt eine E-Mail nach dem ersten Versuch fallen', () => {
    expect(kennungFuerMitarbeiter(m({}), 2)).toBe('max.mueller2@login.scaffoldos.de')
    expect(kennungFuerMitarbeiter(m({ email: 'max@firma.de' }), 1)).toBe('max.mueller@login.scaffoldos.de')
  })
  it('liefert keine Kennung, wenn aus dem Namen nichts Brauchbares wird', () => {
    expect(kennungFuerMitarbeiter(m({ first_name: '??', last_name: '!!' }))).toBe('')
  })
})

describe('Serienbrief-Seite: Zugang für Mitarbeiter anlegen', () => {
  const q = readFileSync('components/personal/Serienbrief.tsx', 'utf8')
  it('legt Zugänge über die bestehende Schnittstelle mit der Rolle Mitarbeiter an', () => {
    expect(q).toContain("fetch('/api/admin/users', { method: 'POST'")
    expect(q).toContain("role: 'mitarbeiter'")
    expect(q).toContain('employee_id: e.id')
  })
  it('legt nur an, wenn {{Passwort}} im Text steht, und fragt vorher nach', () => {
    expect(q).toContain('mitPasswort ? neue.filter')
    expect(q).toContain('ein neuer Zugang (Rolle Mitarbeiter) angelegt')
  })
  it('probiert die nächste Kennung nur bei bereits vergebener Kennung', () => {
    expect(q).toContain('already|registered|exists|vergeben|bereits')
  })
})
