import { describe, it, expect } from 'vitest'
import { NOTIZ_ARTEN, NOTIZ_TEXT_MAX, notizFeldwert, notizZeit, pruefeNotiz, sortiereNotizen } from '../kunden-notizen'

const JETZT = '2026-12-20T17:00:00.000Z'
const U1 = '11111111-1111-4111-8111-111111111111'
const U2 = '22222222-2222-4222-8222-222222222222'

describe('Kundennotizen', () => {
  it('kennt vier Arten', () => {
    expect(NOTIZ_ARTEN).toEqual(['telefon', 'gespraech', 'termin', 'sonstiges'])
  })

  it('nimmt eine vollständige Notiz an und bereinigt sie', () => {
    const p = pruefeNotiz({ art: 'telefon', datum: '2026-12-19T09:30', text: '  Rückruf wegen Angebot\r\nPreis offen  ', project_id: U1, kontakt_id: U2 }, JETZT)
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.wert.art).toBe('telefon')
    expect(p.wert.text).toBe('Rückruf wegen Angebot\nPreis offen')
    expect(p.wert.project_id).toBe(U1)
    expect(p.wert.kontakt_id).toBe(U2)
    expect(new Date(p.wert.datum).getTime()).toBe(new Date('2026-12-19T09:30').getTime())
  })

  it('setzt ohne Datum „jetzt“ und ohne Art „Gespräch“; leere Zuordnung wird null', () => {
    const p = pruefeNotiz({ text: 'x', project_id: '', kontakt_id: null }, JETZT)
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.wert).toEqual({ art: 'gespraech', datum: JETZT, text: 'x', project_id: null, kontakt_id: null })
  })

  it('lehnt leeren Text, zu langen Text, falsche Art, falsches Datum und falsche IDs ab', () => {
    expect(pruefeNotiz({ text: '   ' }, JETZT)).toEqual({ ok: false, fehler: 'Die Notiz braucht einen Text.' })
    expect((pruefeNotiz({ text: 'a'.repeat(NOTIZ_TEXT_MAX + 1) }, JETZT) as { fehler: string }).fehler).toMatch(/zu lang/)
    expect((pruefeNotiz({ text: 'x', art: 'fax' }, JETZT) as { fehler: string }).fehler).toMatch(/Unbekannte Art/)
    expect((pruefeNotiz({ text: 'x', datum: 'gestern' }, JETZT) as { fehler: string }).fehler).toMatch(/Datum/)
    expect((pruefeNotiz({ text: 'x', project_id: 'abc' }, JETZT) as { fehler: string }).fehler).toMatch(/Baustellen-ID/)
    expect((pruefeNotiz({ text: 'x', kontakt_id: '123' }, JETZT) as { fehler: string }).fehler).toMatch(/Ansprechpartner-ID/)
    expect(pruefeNotiz(null, JETZT).ok).toBe(false)
  })

  it('sortiert nach Datum absteigend, bei gleichem Datum neuere Anlage zuerst', () => {
    const l = [
      { id: 'a', datum: '2026-01-01T10:00:00.000Z', created_at: '2026-01-01T10:00:00.000Z' },
      { id: 'b', datum: '2026-03-01T10:00:00.000Z', created_at: '2026-03-01T10:00:00.000Z' },
      { id: 'c', datum: '2026-01-01T10:00:00.000Z', created_at: '2026-01-02T10:00:00.000Z' },
    ]
    expect(sortiereNotizen(l).map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })

  it('formatiert Zeit und Feldwert, leer bei ungültigem Datum', () => {
    expect(notizZeit('2026-12-20T13:05:00')).toMatch(/20\.12\.2026/)
    expect(notizFeldwert('2026-12-20T13:05:00')).toBe('2026-12-20T13:05')
    expect(notizZeit('x')).toBe('')
    expect(notizFeldwert('x')).toBe('')
  })
})
