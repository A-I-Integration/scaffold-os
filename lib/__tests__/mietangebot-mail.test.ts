import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { mietangebotBetreff, mietangebotText, pruefeMietangebotMail } from '@/lib/mietangebot-mail'

describe('Mietangebot per Mail senden', () => {
  const ok = { empfaenger: 'kunde@beispiel.de', betreff: 'Mietangebot MA-1', text: 'Hallo', gespeichert: true }
  it('Betreff enthält die Nummer, Text hat Anrede mit und ohne Ansprechpartner', () => {
    expect(mietangebotBetreff('MA-2026-0001')).toBe('Mietangebot MA-2026-0001')
    expect(mietangebotText('Frau Muster')).toContain('Guten Tag Frau Muster,')
    expect(mietangebotText(null)).toMatch(/^Guten Tag,/)
  })
  it('Eingaben: gültig, sonst eine klare Meldung', () => {
    expect(pruefeMietangebotMail(ok)).toBeNull()
    expect(pruefeMietangebotMail({ ...ok, gespeichert: false })).toMatch(/speichern/)
    expect(pruefeMietangebotMail({ ...ok, empfaenger: 'kein-mail' })).toMatch(/Empfänger/)
    expect(pruefeMietangebotMail({ ...ok, betreff: ' ' })).toMatch(/Betreff/)
    expect(pruefeMietangebotMail({ ...ok, text: '' })).toMatch(/Nachricht/)
  })
  it('Die Vorschau bietet das Senden an: gleiche PDF, Absender-Wahl, Stand „versendet“', () => {
    const q = readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')
    expect(q).toContain('data-testid="mietangebot-senden"')
    expect(q).toContain('<AbsenderWahl zweck="angebot" />')
    expect(q).toContain("aktion: 'versendet'")
    expect(q).toContain('pdfBase64: vorschau.base64')
    expect(q).toContain('data-testid="mietangebot-herunterladen"')
  })
})
