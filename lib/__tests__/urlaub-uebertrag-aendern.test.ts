import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'

const quelle = readFileSync('components/personal/UrlaubUebertragBlock.tsx', 'utf8')

describe('Resturlaub ändern', () => {
  it('bietet Ändern je Eintrag an und füllt die Felder vor', () => {
    expect(quelle).toContain('data-testid="urlaub-uebertrag-aendern"')
    expect(quelle).toContain('function aendernStarten')
    expect(quelle).toContain('setJahr(String(u.jahr))')
  })
  it('löscht beim Jahreswechsel den Eintrag mit dem falschen Jahr erst nach erfolgreichem Speichern', () => {
    const i = quelle.indexOf('async function speichern')
    const ok = quelle.indexOf('if (!ok) return', i)
    const del = quelle.indexOf('await loeschen(alt.id, false)', i)
    expect(ok).toBeGreaterThan(i)
    expect(del).toBeGreaterThan(ok)
    expect(quelle).toContain('String(alt.jahr) !== jahr.trim()')
  })
  it('fragt vor dem Löschen nach und zeigt das Herkunftsjahr', () => {
    expect(quelle).toContain("window.confirm('Diesen Resturlaub wirklich löschen?')")
    expect(quelle).toContain('(aus {u.jahr - 1})')
  })
})
