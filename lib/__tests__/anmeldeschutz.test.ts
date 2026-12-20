import { describe, it, expect } from 'vitest'
import { pruefeSperre, emailHash, MAX_FEHLVERSUCHE_EMAIL, MAX_FEHLVERSUCHE_IP, FENSTER_MINUTEN } from '../anmeldeschutz'

const jetzt = 1_800_000_000_000
const vorMin = (m: number) => jetzt - m * 60_000

describe('Anmeldeschutz', () => {
  it('sperrt nicht unter der Grenze', () => {
    const z = Array.from({ length: MAX_FEHLVERSUCHE_EMAIL - 1 }, (_, i) => vorMin(i + 1))
    expect(pruefeSperre(z, [], jetzt).gesperrt).toBe(false)
  })
  it('sperrt bei Erreichen der Grenze je E-Mail und nennt die Wartezeit', () => {
    const z = Array.from({ length: MAX_FEHLVERSUCHE_EMAIL }, (_, i) => vorMin(i + 1)) // 1..5 Minuten her
    const r = pruefeSperre(z, [], jetzt)
    expect(r.gesperrt).toBe(true)
    // ältester Versuch (5 Min her) fällt nach 10 weiteren Minuten aus dem Fenster
    expect(r.wartenMinuten).toBe(FENSTER_MINUTEN - 5)
  })
  it('zählt Versuche außerhalb des Fensters nicht', () => {
    const z = Array.from({ length: MAX_FEHLVERSUCHE_EMAIL }, (_, i) => vorMin(FENSTER_MINUTEN + 1 + i))
    expect(pruefeSperre(z, [], jetzt).gesperrt).toBe(false)
  })
  it('sperrt je IP erst bei höherer Grenze', () => {
    const z = (n: number) => Array.from({ length: n }, (_, i) => vorMin(1 + (i % 10)))
    expect(pruefeSperre([], z(MAX_FEHLVERSUCHE_IP - 1), jetzt).gesperrt).toBe(false)
    expect(pruefeSperre([], z(MAX_FEHLVERSUCHE_IP), jetzt).gesperrt).toBe(true)
  })
  it('E-Mail-Hash ignoriert Groß-/Kleinschreibung und Leerzeichen, verrät die Adresse nicht', () => {
    expect(emailHash(' Max@Firma.DE ')).toBe(emailHash('max@firma.de'))
    expect(emailHash('max@firma.de')).not.toContain('max')
    expect(emailHash('max@firma.de')).toHaveLength(64)
  })
})
