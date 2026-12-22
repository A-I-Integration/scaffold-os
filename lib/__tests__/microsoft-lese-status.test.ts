import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const q = readFileSync('components/MicrosoftPostfach.tsx', 'utf8')

describe('Microsoft-Postfach: Anzeige des Lesezugriffs', () => {
  it('fragt den Status ab und zeigt erteilt / noch nicht erteilt', () => {
    expect(q).toContain("/api/outlook/mails?status=1")
    expect(q).toContain('data-testid="microsoft-lesen-erteilt"')
    expect(q).toContain('data-testid="microsoft-lesen-offen"')
    expect(q).toContain('Lesezugriff wird geprüft')
  })
  it('hat einen Knopf zum erneuten Prüfen und lässt den bisherigen Knopf bestehen', () => {
    expect(q).toContain('data-testid="microsoft-lesen-pruefen"')
    expect(q).toContain('data-testid="microsoft-lesen-erlauben"')
    expect(q).toContain('Lesezugriff erlauben (neu verbinden)')
  })
})
