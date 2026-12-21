import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

describe('Sammelbaustelle anlegen (Projektliste)', () => {
  const q = readFileSync('components/auftragsliste/AuftragslisteSeite.tsx', 'utf8')
  it('Knopf und Eingabe nur in der Projektliste', () => {
    expect(q).toContain('data-testid="sammelbaustelle-neu"')
    expect(q).toContain("modus === 'projekte' && sammelOffen")
    expect(q).toContain('data-testid="sammelbaustelle-name"')
  })
  it('legt das Projekt nur mit Namen an (ohne Kunde und Adresse)', () => {
    expect(q).toContain("JSON.stringify({ name, status: 'active' })")
    expect(q).not.toContain('customer_id: ')
  })
  it('meldet Fehler und Verbindungsabbruch', () => {
    expect(q).toContain('keine Verbindung zum Server')
    expect(q).toContain('mindestens 3 Zeichen')
  })
})
