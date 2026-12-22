import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { VERTRAGSPUNKTE, alleGeprueft, speichereStand, vertragsHinweis, vertragsStand, vertragspruefungAusData } from '@/lib/vertragspruefung'

const alle = Object.fromEntries(VERTRAGSPUNKTE.map((p) => [p.key, true]))

describe('Vertragsprüfung: Logik', () => {
  it('Stand: nicht begonnen, in Arbeit, abgeschlossen', () => {
    expect(vertragsStand(vertragspruefungAusData({}))).toBe('offen')
    expect(vertragsStand(vertragspruefungAusData({ vertragspruefung: { punkte: { leistung: true } } }))).toBe('teilweise')
    expect(vertragsStand(vertragspruefungAusData({ vertragspruefung: { punkte: alle, abgeschlossen: true, geprueftAm: '2026-12-22' } }))).toBe('abgeschlossen')
  })
  it('„abgeschlossen“ zählt nicht, wenn nicht alle Punkte abgehakt sind, und unbekannte Punkte fallen weg', () => {
    const v = vertragspruefungAusData({ vertragspruefung: { punkte: { leistung: true, fremd: true }, abgeschlossen: true, geprueftAm: '2026-12-22' } })
    expect(v.abgeschlossen).toBe(false)
    expect(v.geprueftAm).toBeNull()
    expect(Object.keys(v.punkte)).toEqual(['leistung'])
  })
  it('Abschließen verlangt alle Punkte; Speichern geht auch teilweise', () => {
    expect(speichereStand({ leistung: true }, '', true, '2026-12-22')).toEqual({ ok: false, fehler: 'Zum Abschließen bitte alle Punkte abhaken.' })
    const t = speichereStand({ leistung: true }, 'Notiz', false, '2026-12-22')
    expect(t.ok && t.wert.abgeschlossen).toBe(false)
    const a = speichereStand(alle, 'ok', true, '2026-12-22')
    expect(a.ok && a.wert.geprueftAm).toBe('2026-12-22')
    expect(alleGeprueft(alle)).toBe(true)
  })
  it('Hinweistexte vor „Auftrag erteilt“', () => {
    expect(vertragsHinweis('abgeschlossen')).toBeNull()
    expect(vertragsHinweis('teilweise')).toContain('noch nicht abgeschlossen')
    expect(vertragsHinweis('offen')).toContain('noch nicht begonnen')
  })
})

describe('Vertragsprüfung: Anbindung', () => {
  it('Anfrage-Seite zeigt die Checkliste und warnt vor dem Umwandeln in einen Auftrag', () => {
    const s = readFileSync('app/anfragen-angebote/[projektId]/page.tsx', 'utf8')
    expect(s).toContain('<VertragspruefungPanel')
    expect(s).toContain('vertragsHinweis(vertragsStand(vertrag))')
  })
  it('Auftragsliste warnt vor „Auftrag erteilt“, sperrt aber nicht', () => {
    const s = readFileSync('components/auftragsliste/AuftragslisteSeite.tsx', 'utf8')
    expect(s).toContain('vertragsHinweis(aktivZeile.vertragsStand)')
    expect(s).toContain('Trotzdem fortfahren?')
  })
  it('Panel speichert über das Projekt-Datenfeld', () => {
    const s = readFileSync('components/VertragspruefungPanel.tsx', 'utf8')
    expect(s).toContain('data: { vertragspruefung: s.wert }')
    expect(s).toContain('vertrag-abschliessen')
  })
})
