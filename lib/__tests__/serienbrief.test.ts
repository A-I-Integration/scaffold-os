import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { enthaelt, fuelle, platzhalterIn, PLATZHALTER, STANDARD_TEXT, unbekannte } from '@/lib/serienbrief'

describe('Serienbrief: Platzhalter', () => {
  it('füllt alle bekannten Platzhalter, auch mit Leerzeichen und Groß-/Kleinschreibung', () => {
    expect(fuelle('Hallo {{Name}}, {{ benutzername }} / {{PASSWORT}}', { Name: 'Anna', Benutzername: 'anna.b', Passwort: 'x7' })).toBe('Hallo Anna, anna.b / x7')
  })
  it('lässt fehlende Werte sichtbar stehen statt sie leer zu drucken', () => {
    expect(fuelle('Pw: {{Passwort}}', { Name: 'A' })).toBe('Pw: {{Passwort}}')
    expect(fuelle('Pw: {{Passwort}}', { Passwort: '' })).toBe('Pw: {{Passwort}}')
  })
  it('erkennt Tippfehler und das Passwort im Text', () => {
    expect(unbekannte('{{Name}} {{Namee}} {{Passwort}}')).toEqual(['Namee'])
    expect(enthaelt('Dein Passwort: {{Passwort}}', 'Passwort')).toBe(true)
    expect(enthaelt('Ohne', 'Passwort')).toBe(false)
    expect(platzhalterIn('{{Name}} und {{ Firma }}')).toEqual(['Name', 'Firma'])
  })
  it('die Standardvorlage benutzt nur bekannte Platzhalter', () => {
    expect(unbekannte(STANDARD_TEXT)).toEqual([])
    for (const p of ['Name', 'Benutzername', 'Passwort', 'Firma', 'Adresse']) expect(enthaelt(STANDARD_TEXT, p as (typeof PLATZHALTER)[number])).toBe(true)
  })
})

describe('Serienbrief: Oberfläche und Sicherheit', () => {
  const k = readFileSync('components/personal/Serienbrief.tsx', 'utf8')
  it('Passwörter werden nur nach Bestätigung vergeben und nicht fürs eigene Konto', () => {
    expect(k).toContain('window.confirm(')
    expect(k).toContain('NEUES Passwort')
    expect(k).toContain('mitPasswort && z.ich')
    expect(k).toContain("fetch('/api/admin/users/passwort'")
  })
  it('Passwörter werden nirgends gespeichert oder protokolliert', () => {
    expect(k).not.toMatch(/localStorage|sessionStorage|console\.(log|info|warn)/)
  })
  it('Reiter in Personal eingebaut', () => {
    const p = readFileSync('app/mitarbeiter/page.tsx', 'utf8')
    expect(p).toContain("{ key: 'serienbrief', label: '✉️ Serienbrief' }")
    expect(p).toContain("reiter === 'serienbrief' && <Serienbrief />")
  })
})

import { baueSerienbriefPdf } from '@/lib/serienbrief-pdf'
describe('Serienbrief: PDF', () => {
  it('ein Brief je Seite, langer Text läuft auf eine weitere Seite', () => {
    const kurz = baueSerienbriefPdf([{ betreff: 'A', text: 'Hallo' }, { betreff: 'B', text: 'Hallo' }], { name: 'Firma', ort: 'Ort' }, '21.12.2026')
    expect(kurz.getNumberOfPages()).toBe(2)
    const lang = baueSerienbriefPdf([{ betreff: 'A', text: Array.from({ length: 120 }, (_, i) => `Zeile ${i}`).join('\n') }], { name: 'Firma', ort: '' }, '21.12.2026')
    expect(lang.getNumberOfPages()).toBeGreaterThan(1)
  })
})
