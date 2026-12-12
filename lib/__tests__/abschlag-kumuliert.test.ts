import { describe, it, expect } from 'vitest'
import { aufmassStand, pruefeAufmassBezug } from '../aufmass-integritaet'
import { neuesZwischenaufmassJePosition, baueKumulierteAbschlagPositionen, baueTeilleistungsPositionen, type Zwischenaufmass } from '../zwischenaufmass'
import { baueAbzugsPositionen } from '../schlussrechnung'

const P = (bezeichnung: string, menge: number, einzelpreis = 10, einheit = 'm²') => ({ bezeichnung, einheit, einzelpreis, menge })
const erst = (liste: Zwischenaufmass[], pos: ReturnType<typeof P>[], id: string, stichtag = '2026-03-01') => {
  const r = neuesZwischenaufmassJePosition(liste, { stichtag, positionen: pos, notiz: '' }, id)
  if (!r.ok) throw new Error(r.fehler)
  return [...liste, r.eintrag]
}
const roh = (l: Zwischenaufmass[]) => JSON.parse(JSON.stringify(l))
const abz = (nummer: string, netto: number) => baueAbzugsPositionen([{ id: nummer, nummer, datum: '2026-03-01', netto, ust: netto * 0.19, brutto: netto * 1.19, gezahlt: true, teilweise: false, abziehbar: true }])[0]

// ZA-01 (100 m², abgerechnet mit r1) und ZA-02 (160 m² kumuliert)
const liste = erst(erst([], [P('A', 100)], 'a').map((z) => ({ ...z, rechnungId: 'r1', rechnungNr: 'RE-1' })), [P('A', 160)], 'b', '2026-04-01')

describe('Abschlag nach Zwischenaufmaß, kumulierte Darstellung', () => {
  it('weist die Gesamtleistung aus und nennt die früheren Rechnungen', () => {
    const r = baueKumulierteAbschlagPositionen(liste[1], liste)
    expect(r.fehler).toBeNull()
    expect(r.positionen).toHaveLength(1)
    expect(r.positionen[0]).toMatchObject({ menge: 160, einzelpreis: 10, einheit: 'm²' })
    expect(r.vorherRechnungIds).toEqual(['r1'])
  })
  it('Gesamtleistung minus frühere Abschläge ergibt dasselbe wie die neue Menge', () => {
    const kum = baueKumulierteAbschlagPositionen(liste[1], liste)
    const neu = baueTeilleistungsPositionen(liste[1], liste)
    const summeKum = kum.positionen.reduce((s, p) => s + p.menge * p.einzelpreis, 0) - 100 * 10
    const summeNeu = neu.positionen.reduce((s, p) => s + p.menge * p.einzelpreis, 0)
    expect(summeKum).toBe(summeNeu)
  })
  it('bereits abgerechnetes Aufmaß wird abgelehnt', () => {
    expect(baueKumulierteAbschlagPositionen(liste[0], liste).fehler).toMatch(/bereits/)
  })
})

describe('Server-Prüfung der kumulierten Darstellung', () => {
  const z = liste[1]
  const pruefe = (positionen: unknown[], kumuliert = true) =>
    pruefeAufmassBezug({ rohListe: roh(liste), zaId: 'b', stand: aufmassStand(z), positionen: positionen as never, rechnungsart: 'abschlag', kumuliert })
  const kopf = { bezeichnung: 'x', menge: 160, einheit: 'm²', einzelpreis: 10 }

  it('Gesamtleistung plus Abzug früherer Abschläge ist zulässig; Abzugssumme wird für die Datenbankprüfung geliefert', () => {
    const r = pruefe([kopf, abz('RE-1', 1000)])
    expect(r).toMatchObject({ ok: true, kumuliert: { vorherRechnungIds: ['r1'], abzugNetto: 1000, anzahlAbzuege: 1 } })
  })
  it('falsche Gesamtmenge oder anderer Preis werden abgelehnt', () => {
    expect(pruefe([{ ...kopf, menge: 200 }, abz('RE-1', 1000)])).toMatchObject({ ok: false, fehler: { code: 'AUFMASS_KUMULIERT_ABWEICHUNG' } })
    expect(pruefe([{ ...kopf, einzelpreis: 12 }])).toMatchObject({ ok: false, fehler: { code: 'AUFMASS_KUMULIERT_ABWEICHUNG' } })
  })
  it('nach der Gesamtleistung sind nur Abzugszeilen erlaubt', () => {
    expect(pruefe([kopf, { bezeichnung: 'extra', menge: 1, einheit: 'Stk.', einzelpreis: 5 }])).toMatchObject({ ok: false })
    expect(pruefe([kopf, { bezeichnung: 'Rabatt', menge: 1, einheit: 'Pauschale', einzelpreis: -50 }])).toMatchObject({ ok: false })
  })
  it('ohne kumuliert-Kennzeichen gilt weiter nur die neue Menge', () => {
    expect(pruefe([kopf, abz('RE-1', 1000)], false)).toMatchObject({ ok: false, fehler: { code: 'AUFMASS_ABWEICHUNG' } })
    expect(pruefe(baueTeilleistungsPositionen(z, liste).positionen, false).ok).toBe(true)
  })
})
