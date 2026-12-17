import { describe, it, expect } from 'vitest'
import { pruefeAblage, endungVon, sauberDateiname, textZuHtml } from '../mail-ablegen'

const P = '11111111-1111-4111-8111-111111111111'
const JETZT = new Date('2026-12-17T10:00:00Z')
const ok = { project_id: P, richtung: 'gesendet', betreff: 'Anfrage Auffangnetze', gegenseite: 'NU GmbH', text: 'Hallo' }

describe('pruefeAblage', () => {
  it('nimmt eine gültige Mail an', () => {
    const r = pruefeAblage(ok, JETZT)
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.zeile.type).toBe('abgelegt'); expect(r.zeile.to_email).toBe('NU GmbH'); expect(r.zeile.sent_at).toBe(JETZT.toISOString()) }
  })
  it('lehnt fehlendes Projekt, Richtung, Betreff und Gegenseite ab', () => {
    expect(pruefeAblage({ ...ok, project_id: 'x' }, JETZT).ok).toBe(false)
    expect(pruefeAblage({ ...ok, richtung: 'egal' }, JETZT).ok).toBe(false)
    expect(pruefeAblage({ ...ok, betreff: '  ' }, JETZT).ok).toBe(false)
    expect(pruefeAblage({ ...ok, gegenseite: '', adresse: '' }, JETZT).ok).toBe(false)
  })
  it('lehnt ungültiges oder zukünftiges Datum ab, erlaubt frühere', () => {
    expect(pruefeAblage({ ...ok, datum: 'quatsch' }, JETZT).ok).toBe(false)
    expect(pruefeAblage({ ...ok, datum: '2027-01-01T00:00:00Z' }, JETZT).ok).toBe(false)
    const r = pruefeAblage({ ...ok, datum: '2026-12-16T08:00:00Z' }, JETZT)
    expect(r.ok && r.zeile.sent_at).toBe('2026-12-16T08:00:00.000Z')
  })
  it('kürzt zu langen Text', () => {
    const r = pruefeAblage({ ...ok, text: 'a'.repeat(60000) }, JETZT)
    expect(r.ok && r.zeile.text_inhalt.length).toBe(50000)
  })
})

describe('Hilfsfunktionen', () => {
  it('endungVon erlaubt nur bekannte Typen', () => {
    expect(endungVon('Mail.EML')).toBe('eml')
    expect(endungVon('x.exe')).toBeNull()
    expect(endungVon('ohne')).toBeNull()
  })
  it('sauberDateiname entfernt Pfad und Sonderzeichen', () => {
    expect(sauberDateiname('C:\\a\\b/Mail <1>.pdf')).toBe('Mail 1.pdf')
  })
  it('textZuHtml maskiert HTML', () => {
    expect(textZuHtml('<script>x</script>')).not.toContain('<script>')
  })
})
