import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const q = readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')

describe('Materialvermietung: Speicherfehler sichtbar', () => {
  it('Fehler erscheint in der festen Leiste direkt am Speichern-Knopf', () => {
    const leiste = q.slice(q.indexOf('data-testid="vermietung-speichern-leiste"'))
    expect(leiste.indexOf('data-testid="vermietung-speicherfehler"')).toBeGreaterThan(-1)
    expect(leiste.indexOf('data-testid="vermietung-speicherfehler"')).toBeLessThan(leiste.indexOf('data-testid="vermietung-speichern"'))
  })
  it('Prüffehler und Serverfehler gehen in die Leiste, nicht nur nach oben', () => {
    const fn = q.slice(q.indexOf('async function speichern()'), q.indexOf('async function verwerfen()'))
    expect(fn).toContain('setSpeicherFehler(fehler[0])')
    expect(fn).toContain("setSpeicherFehler(r.error || 'Speichern fehlgeschlagen.')")
    expect(fn).not.toContain('setMeldung({ ok: false')
  })
  it('Verbindungsabbruch wird gemeldet und der Knopf ist beim Speichern gesperrt', () => {
    const fn = q.slice(q.indexOf('async function speichern()'), q.indexOf('async function verwerfen()'))
    expect(fn).toContain('keine Verbindung zum Server')
    expect(fn).toContain('setSpeichertGerade(true)')
    expect(q).toContain('disabled={laedt || speichertGerade}')
  })
})
