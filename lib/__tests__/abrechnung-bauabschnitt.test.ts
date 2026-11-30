import { describe, it, expect } from 'vitest'
import { pruefeAbrechnung, kontrolleBaustelle, type PruefRechnung } from '../abrechnung-pruefung'
import { neuesZwischenaufmassJePosition, markiereAbgerechnet, rechnungenAusAufmass, baueSchlussaufmassPositionen, type Zwischenaufmass } from '../zwischenaufmass'
import { pruefeAufmassBezug, aufmassStand } from '../aufmass-integritaet'

const r = (id: string, art: string, netto: number, abschnitt?: string, datum = '2026-11-01'): PruefRechnung => ({ id, invoice_number: 'R-' + id, invoice_type: art, status: 'offen', net_amount: netto, invoice_date: datum, bauabschnitt: abschnitt ?? null })
const codes = (x: { code: string }[]) => x.map((a) => a.code)
const pr = (art: string, netto: number, bestehende: PruefRechnung[], bauabschnitt?: string, auftragswert = 0) =>
  pruefeAbrechnung({ art, netto, auftragswert, bestehende, bauabschnitt, rechnungsdatum: '2026-12-01' })

describe('Prüfregeln mit Bauabschnitt', () => {
  it('ohne Bauabschnitt unverändert: zweite Schlussrechnung und Abschlag danach werden gemeldet', () => {
    expect(codes(pr('schluss', 100, [r('1', 'schluss', 500)]))).toContain('DOPPELTE_SCHLUSSRECHNUNG')
    expect(codes(pr('abschlag', 100, [r('1', 'schluss', 500)]))).toContain('ABSCHLAG_NACH_SCHLUSS')
  })
  it('Teilschluss Dach ist keine Doppelung zur Teilschlussrechnung Fassade', () => {
    expect(codes(pr('schluss', 800, [r('1', 'schluss', 500, 'Fassade')], 'Dach'))).toEqual([])
  })
  it('zweite Teilschlussrechnung desselben Abschnitts wird gemeldet (Groß-/Kleinschreibung egal)', () => {
    expect(codes(pr('schluss', 800, [r('1', 'schluss', 500, 'dach')], ' Dach '))).toContain('DOPPELTE_SCHLUSSRECHNUNG')
  })
  it('Schlussrechnung für den ganzen Auftrag neben Teilschlussrechnungen wird gemeldet, und umgekehrt', () => {
    expect(codes(pr('schluss', 800, [r('1', 'schluss', 500, 'Dach')]))).toContain('DOPPELTE_SCHLUSSRECHNUNG')
    expect(codes(pr('schluss', 800, [r('1', 'schluss', 500)], 'Dach'))).toContain('DOPPELTE_SCHLUSSRECHNUNG')
  })
  it('Abschlag Fassade nach Teilschluss Dach ist erlaubt, Abschlag Dach danach nicht', () => {
    const b = [r('1', 'schluss', 500, 'Dach')]
    expect(codes(pr('abschlag', 100, b, 'Fassade'))).toEqual([])
    expect(codes(pr('abschlag', 100, b, 'Dach'))).toContain('ABSCHLAG_NACH_SCHLUSS')
  })
  it('Teilschluss meldet nicht „schließt nicht ab“, weil er nur einen Abschnitt abschließt', () => {
    expect(codes(pr('schluss', 300, [r('1', 'abschlag', 200, 'Dach')], 'Dach', 10000))).toEqual([])
    // ohne Abschnitt gilt die Prüfung weiter
    expect(codes(pr('schluss', 300, [r('1', 'abschlag', 200)], undefined, 10000))).toContain('SCHLUSS_SCHLIESST_NICHT')
  })
  it('Überschreitung des Auftragswerts gilt weiter für den ganzen Auftrag', () => {
    expect(codes(pr('schluss', 9000, [r('1', 'abschlag', 2000, 'Fassade')], 'Dach', 10000))).toContain('UEBER_AUFTRAGSWERT')
  })
});

describe('Kontrollanzeige mit Bauabschnitt', () => {
  const k = (rechnungen: PruefRechnung[], angebot = 10000) => kontrolleBaustelle({ angebotNetto: angebot, nachtraegeBestaetigt: 0, nachtraegeAngefragt: 0, rechnungen: rechnungen as any }).abweichungen.map((a) => a.code)
  it('Teilschlussrechnungen für Dach und Fassade sind keine doppelte Schlussrechnung und kein „schließt nicht ab“', () => {
    expect(k([r('1', 'schluss', 4000, 'Dach'), r('2', 'schluss', 3000, 'Fassade')])).toEqual([])
  })
  it('zwei Schlussrechnungen im selben Abschnitt werden gemeldet', () => {
    expect(k([r('1', 'schluss', 4000, 'Dach'), r('2', 'schluss', 3000, 'dach')])).toContain('DOPPELTE_SCHLUSSRECHNUNG')
  })
  it('Abschlag nach Teilschluss gilt nur im selben Abschnitt', () => {
    const teil = r('1', 'schluss', 4000, 'Dach', '2026-11-10')
    expect(k([teil, r('2', 'abschlag', 1000, 'Fassade', '2026-11-20')])).toEqual([])
    expect(k([teil, r('3', 'abschlag', 1000, 'Dach', '2026-11-20')])).toContain('ABSCHLAG_NACH_SCHLUSS')
  })
  it('Schlussrechnung für den ganzen Auftrag prüft wie bisher', () => {
    expect(k([r('1', 'schluss', 4000)])).toContain('SCHLUSS_SCHLIESST_NICHT')
    expect(k([r('1', 'schluss', 10000)])).toEqual([])
  })
})

describe('Teilschluss je Abschnitt: Aufmaß und Abzug', () => {
  const pos = (bezeichnung: string, menge: number) => ({ bezeichnung, einheit: 'm²', einzelpreis: 10, menge })
  function za(liste: Zwischenaufmass[], abschnitt: string, menge: number, tag: string) {
    const e = neuesZwischenaufmassJePosition(liste, { stichtag: tag, positionen: [pos('Gerüst', menge)], abschnitt }, String(liste.length + 1).repeat(8))
    if (!e.ok) throw new Error(e.fehler)
    return [...liste, e.eintrag]
  }
  it('Schlussaufmaß Dach rechnet nur das Dach; Abzug nur die Abschläge des Dachs', () => {
    let l = za([], 'Dach', 100, '2026-11-01')
    l = za(l, 'Fassade', 200, '2026-11-01')
    l = markiereAbgerechnet(l, l[0].id, { id: 'rDach', nummer: 'R-1' }, '2026-11-05')
    l = markiereAbgerechnet(l, l[1].id, { id: 'rFas', nummer: 'R-2' }, '2026-11-05')
    l = za(l, 'Dach', 160, '2026-11-20') // Dach-Abbau: letzter Stand
    const letzterDach = l[2]
    const s = baueSchlussaufmassPositionen(letzterDach, l)
    expect(s.fehler).toBeNull()
    expect(s.positionen[0].menge).toBe(160) // Gesamtleistung Dach, nicht 360
    expect(s.bisherNetto).toBe(1000) // 100 m² × 10 € bereits über das Dach abgerechnet
    expect([...rechnungenAusAufmass(l, letzterDach.id)]).toEqual(['rDach']) // Abschlag der Fassade (rFas) wird nicht abgezogen
  })
  it('Server-Prüfung akzeptiert das Schlussaufmaß des Abschnitts, auch wenn die Fassade offen bleibt', () => {
    let l = za([], 'Dach', 100, '2026-11-01')
    l = za(l, 'Fassade', 200, '2026-11-01')
    const dach = l[0]
    const s = baueSchlussaufmassPositionen(dach, l)
    const erg = pruefeAufmassBezug({ rohListe: l, zaId: dach.id, stand: aufmassStand(dach), positionen: s.positionen, rechnungsart: 'schluss' })
    expect(erg.ok).toBe(true)
  })
  it('Server-Prüfung lehnt ein Schlussaufmaß ab, das nicht der letzte Stand des Abschnitts ist', () => {
    let l = za([], 'Dach', 100, '2026-11-01')
    l = za(l, 'Dach', 120, '2026-11-10')
    const alt = l[0]
    const erg = pruefeAufmassBezug({ rohListe: l, zaId: alt.id, stand: aufmassStand(alt), positionen: [pos('Gerüst', 100)], rechnungsart: 'schluss' })
    expect(erg.ok).toBe(false)
  })
})
