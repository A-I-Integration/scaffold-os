import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { BEDARF_FRAGEN, LEERER_BEDARF, bedarfAusData, bedarfStand, bereinigeBedarf, fuegeAnforderungHinzu, offeneAnforderungenText, sortiereAnforderungen } from '../bedarfsanalyse'

describe('bereinigeBedarf', () => {
  it('behält gültige Antworten, wirft unbekannte Fragen, Werte und Unsinn weg', () => {
    const b = bereinigeBedarf({ antworten: { zufahrt: { wert: 'ja', notiz: '  enge Gasse  ' }, gibtsnicht: { wert: 'ja', notiz: '' }, schutz: { wert: 'vielleicht', notiz: '' }, termin: 'x' }, anforderungen: 5 })
    expect(b.antworten).toEqual({ zufahrt: { wert: 'ja', notiz: 'enge Gasse' } })
    expect(b.anforderungen).toEqual([])
    expect(bereinigeBedarf(null)).toEqual(LEERER_BEDARF())
    expect(bereinigeBedarf('abc')).toEqual(LEERER_BEDARF())
  })
  it('kürzt Notiz und Text, verwirft leere Anforderungen, setzt Quelle und vergibt eindeutige IDs', () => {
    const b = bereinigeBedarf({ anforderungen: [
      { id: 'a1', datum: '2026-12-01', quelle: 'mail', text: 'Schutzdach', beruecksichtigt: true },
      { id: 'a1', datum: '2026-12-02', quelle: 'fax', text: 'Netz' },
      { id: 'b', datum: 'kaputt', quelle: 'telefon', text: '   ' },
      { datum: '2026-12-03', text: 'x'.repeat(2000) },
    ], antworten: { zufahrt: { wert: 'nein', notiz: 'n'.repeat(999) } } })
    expect(b.anforderungen).toHaveLength(3)
    expect(new Set(b.anforderungen.map((x) => x.id)).size).toBe(3)
    expect(b.anforderungen[0]).toMatchObject({ quelle: 'mail', beruecksichtigt: true })
    expect(b.anforderungen[1].quelle).toBe('sonstiges')
    expect(b.anforderungen[2].text).toHaveLength(1000)
    expect(b.antworten.zufahrt!.notiz).toHaveLength(300)
  })
  it('begrenzt die Zahl der Anforderungen', () => {
    const viele = Array.from({ length: 250 }, (_, i) => ({ id: `i${i}`, datum: '2026-12-01', quelle: 'telefon', text: `A${i}` }))
    expect(bereinigeBedarf({ anforderungen: viele }).anforderungen).toHaveLength(200)
  })
  it('liest aus projects.data', () => {
    expect(bedarfAusData({ bedarf: { antworten: { schutz: { wert: 'ja', notiz: '' } } } }).antworten.schutz).toEqual({ wert: 'ja', notiz: '' })
    expect(bedarfAusData(null)).toEqual(LEERER_BEDARF())
    expect(bedarfAusData({})).toEqual(LEERER_BEDARF())
  })
})

describe('Stand und Anforderungen', () => {
  it('zählt beantwortete, unklare und offene Anforderungen', () => {
    expect(bedarfStand(LEERER_BEDARF()).text).toBe(`0 von ${BEDARF_FRAGEN.length} Fragen beantwortet`)
    const b = bereinigeBedarf({ antworten: { zufahrt: { wert: 'ja' }, schutz: { wert: 'nein' }, termin: { wert: 'unklar' } }, anforderungen: [{ id: 'a', datum: '2026-12-01', quelle: 'telefon', text: 'A' }, { id: 'b', datum: '2026-12-02', quelle: 'mail', text: 'B', beruecksichtigt: true }] })
    const s = bedarfStand(b)
    expect(s).toMatchObject({ beantwortet: 2, unklar: 1, offeneAnforderungen: 1, anforderungen: 2 })
    expect(s.text).toBe(`2 von ${BEDARF_FRAGEN.length} Fragen beantwortet · 1 unklar · 1 Anforderung noch nicht berücksichtigt`)
    expect(bedarfStand(bereinigeBedarf({ anforderungen: [{ id: 'b', datum: '2026-12-02', text: 'B', beruecksichtigt: true }] })).text).toContain('alle Anforderungen berücksichtigt')
  })
  it('fügt Anforderungen hinzu und prüft die Eingabe', () => {
    const b = LEERER_BEDARF()
    expect(fuegeAnforderungHinzu(b, { datum: '2026-12-22', quelle: 'telefon', text: '  ' }, 'x')).toMatchObject({ ok: false })
    expect(fuegeAnforderungHinzu(b, { datum: '22.12.2026', quelle: 'telefon', text: 'Netz' }, 'x')).toMatchObject({ ok: false })
    const r = fuegeAnforderungHinzu(b, { datum: '2026-12-22', quelle: 'vor_ort', text: ' Netz ' }, 'x')
    expect(r.ok && r.bedarf.anforderungen[0]).toEqual({ id: 'x', datum: '2026-12-22', quelle: 'vor_ort', text: 'Netz', beruecksichtigt: false })
  })
  it('sortiert offene zuerst, neueste zuerst, und liefert den Text der offenen', () => {
    const b = bereinigeBedarf({ anforderungen: [{ id: 'a', datum: '2026-12-01', text: 'alt offen' }, { id: 'b', datum: '2026-12-05', text: 'neu offen' }, { id: 'c', datum: '2026-12-09', text: 'erledigt', beruecksichtigt: true }] })
    expect(sortiereAnforderungen(b.anforderungen).map((x) => x.id)).toEqual(['b', 'a', 'c'])
    expect(offeneAnforderungenText(b)).toBe('- neu offen\n- alt offen')
    expect(offeneAnforderungenText(LEERER_BEDARF())).toBe('')
  })
  it('Fragenkatalog: eindeutige Schlüssel, keine Herstellernamen', () => {
    const keys = BEDARF_FRAGEN.map((f) => f.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(BEDARF_FRAGEN.map((f) => f.text).join(' ')).not.toMatch(/layher|peri|altrad|plettac/i)
  })
})

describe('Einbindung', () => {
  it('Panel hängt an der Anfrage und speichert über /api/projects in data.bedarf', () => {
    const seite = readFileSync('app/anfragen-angebote/[projektId]/page.tsx', 'utf8')
    expect(seite).toContain('<BedarfPanel')
    expect(seite).toContain('bedarfAusData(p.project?.data)')
    expect(readFileSync('components/BedarfPanel.tsx', 'utf8')).toContain('data: { bedarf: sauber }')
  })
})
