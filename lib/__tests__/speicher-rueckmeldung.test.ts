import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { bewerteAntwort, istSchreibAnfrage, istSpeicherText } from '@/lib/speicher-rueckmeldung'

describe('Speichern-Rückmeldung (zentral)', () => {
  it('erkennt Speichern-Knöpfe', () => {
    for (const t of ['Speichern', 'Entwurf speichern', ' Speichern & weiter ', '✓ Gespeichert', 'Änderungen speichern']) expect(istSpeicherText(t)).toBe(true)
    for (const t of ['Abbrechen', 'Löschen', 'Speicherort wählen', '', null, undefined]) expect(istSpeicherText(t as string)).toBe(false)
  })
  it('zählt nur schreibende Anfragen der eigenen Seite', () => {
    const o = 'https://scaffoldos.de'
    expect(istSchreibAnfrage('PATCH', '/api/projects', o)).toBe(true)
    expect(istSchreibAnfrage('post', 'https://scaffoldos.de/api/kunden', o)).toBe(true)
    expect(istSchreibAnfrage('GET', '/api/projects', o)).toBe(false)
    expect(istSchreibAnfrage('POST', '/api/auth/anmelden', o)).toBe(false)
    expect(istSchreibAnfrage('POST', 'https://fremd.example/x', o)).toBe(false)
  })
  it('bewertet Antworten: Erfolg nur ohne Fehler im Body', () => {
    expect(bewerteAntwort(200, { success: true })).toEqual({ ok: true, text: 'Gespeichert' })
    expect(bewerteAntwort(200, null).ok).toBe(true)
    expect(bewerteAntwort(200, { success: false, error: 'Der Kunde ist ungültig.' })).toEqual({ ok: false, text: 'Der Kunde ist ungültig.' })
    expect(bewerteAntwort(400, { error: 'Name erforderlich' }).text).toBe('Name erforderlich')
    expect(bewerteAntwort(500, null).text).toContain('500')
    expect(bewerteAntwort(401, null).text).toContain('Anmeldung')
    expect(bewerteAntwort(403, null).text).toContain('Berechtigung')
  })
  it('ist im Layout für alle Seiten eingebaut und gegen Doppeleinbau geschützt', () => {
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<SpeicherRueckmeldung />')
    const k = readFileSync('components/SpeicherRueckmeldung.tsx', 'utf8')
    expect(k).toContain('__speicherRueckmeldung')
    expect(k).toContain('data-testid="speicher-rueckmeldung"')
    expect(k).toContain('KEINE_VERBINDUNG')
  })
})
