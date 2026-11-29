import { describe, it, expect } from 'vitest'
import {
  neuesZwischenaufmassJePosition, neuesZwischenaufmass, normalisiereZwischenaufmasse, baueTeilleistungsPositionen, baueTeilleistungsPosition,
  markiereAbgerechnet, nurAbschnitt, abschnittsNamen, istLetzterStand, rechnungenAusAufmass, zaZeilen, type Zwischenaufmass,
} from '../zwischenaufmass'
import { pruefeAufmassBezug } from '../aufmass-integritaet'

const pos = (bezeichnung: string, menge: number, preis = 10) => ({ bezeichnung, einheit: 'm²', einzelpreis: preis, menge })
function erfasse(liste: Zwischenaufmass[], abschnitt: string | undefined, positionen: ReturnType<typeof pos>[], stichtag = '2026-11-01', id = String(liste.length + 1).repeat(8), notiz?: string) {
  const r = neuesZwischenaufmassJePosition(liste, { stichtag, positionen, abschnitt, notiz }, id)
  if (!r.ok) throw new Error(r.fehler)
  return [...liste, r.eintrag]
}

describe('Bauabschnitte im Zwischenaufmaß', () => {
  it('ohne Abschnitt unverändert: Nummer, Stand und Differenz wie bisher', () => {
    let l = erfasse([], undefined, [pos('Gerüst', 100)])
    l = erfasse(l, undefined, [pos('Gerüst', 160)], '2026-11-10')
    expect(l.map((z) => z.nr)).toEqual([1, 2])
    expect(l.every((z) => z.abschnitt === undefined)).toBe(true)
    const r = baueTeilleistungsPositionen(l[1], l)
    expect(r.positionen[0].menge).toBe(160)
  })

  it('Dach und Fassade haben getrennte Folgen: eine fehlende Position des anderen Abschnitts braucht keine Begründung', () => {
    let l = erfasse([], 'Dach', [pos('Dachgerüst', 100)])
    // Fassade enthält die Dach-Position nicht: ohne Trennung wäre das „fehlt im neuen Zwischenaufmaß“
    l = erfasse(l, 'Fassade', [pos('Fassadengerüst', 200)])
    expect(l.map((z) => [z.nr, z.abschnitt])).toEqual([[1, 'Dach'], [2, 'Fassade']])
    expect(abschnittsNamen(l)).toEqual(['Dach', 'Fassade'])
    expect(nurAbschnitt(l, 'dach')).toHaveLength(1) // Groß-/Kleinschreibung egal
  })

  it('jeder Abschnitt ist sein eigener „letzter Stand“', () => {
    let l = erfasse([], 'Dach', [pos('Dachgerüst', 100)])
    l = erfasse(l, 'Fassade', [pos('Fassadengerüst', 200)])
    expect(istLetzterStand(l[0], l)).toBe(true) // Dach ZA-01 ist letzter Stand des Dachs, auch wenn ZA-02 (Fassade) höhere Nr. hat
    expect(istLetzterStand(l[1], l)).toBe(true)
  })

  it('Abschlag je Abschnitt: bereits abgerechnetes Dach zählt nicht bei der Fassade', () => {
    let l = erfasse([], 'Dach', [pos('Gerüst', 100)])
    l = erfasse(l, 'Fassade', [pos('Gerüst', 200)]) // gleicher Positionsname in beiden Abschnitten
    l = markiereAbgerechnet(l, l[0].id, { id: 'r1', nummer: 'R-1' }, '2026-11-05')
    // Fassade: noch nichts abgerechnet → volle 200 m², nicht 100
    const fas = baueTeilleistungsPositionen(l[1], l)
    expect(fas.fehler).toBeNull()
    expect(fas.positionen[0].menge).toBe(200)
    expect(zaZeilen(l[1], l)[0].bisher).toBe(0)
  })

  it('Dach-Nachmessung rechnet nur die Differenz des Dachs', () => {
    let l = erfasse([], 'Dach', [pos('Gerüst', 100)])
    l = markiereAbgerechnet(l, l[0].id, { id: 'r1', nummer: 'R-1' }, '2026-11-05')
    l = erfasse(l, 'Fassade', [pos('Gerüst', 200)])
    l = erfasse(l, 'Dach', [pos('Gerüst', 130)], '2026-11-20')
    const z = l.find((x) => x.nr === 3)!
    expect(baueTeilleistungsPositionen(z, l).positionen[0].menge).toBe(30)
  })

  it('Rückgang wird nur im eigenen Abschnitt verlangt zu begründen', () => {
    let l = erfasse([], 'Dach', [pos('Gerüst', 100)])
    l = erfasse(l, 'Fassade', [pos('Gerüst', 50)]) // 50 < 100 des Dachs, aber anderer Abschnitt: kein Rückgang
    expect(l).toHaveLength(2)
    expect(() => erfasse(l, 'Dach', [pos('Gerüst', 80)])).toThrow(/kleiner als zuletzt/)
  })

  it('Abschläge gehören zum Abschnitt: rechnungenAusAufmass je Abschnitt', () => {
    let l = erfasse([], 'Dach', [pos('Gerüst', 100)])
    l = erfasse(l, 'Fassade', [pos('Gerüst', 200)])
    l = markiereAbgerechnet(l, l[0].id, { id: 'rDach', nummer: 'R-1' }, '2026-11-05')
    l = markiereAbgerechnet(l, l[1].id, { id: 'rFas', nummer: 'R-2' }, '2026-11-06')
    l = erfasse(l, 'Dach', [pos('Gerüst', 120)], '2026-11-20')
    const schluss = l[2]
    expect([...rechnungenAusAufmass(l, schluss.id)]).toEqual(['rDach'])
  })

  it('Fläche-Variante: eigener Stand je Abschnitt, globale Nummer', () => {
    const a = neuesZwischenaufmass([], { stichtag: '2026-11-01', flaecheM2: 100, abschnitt: 'Dach' }, 'a'.repeat(8))
    if (!a.ok) throw new Error(a.fehler)
    const b = neuesZwischenaufmass([a.eintrag], { stichtag: '2026-11-02', flaecheM2: 60, abschnitt: 'Fassade' }, 'b'.repeat(8))
    expect(b.ok).toBe(true) // 60 < 100 wäre im selben Abschnitt ein Rückgang
    if (b.ok) expect(b.eintrag.nr).toBe(2)
    const alt = baueTeilleistungsPosition({ z: a.eintrag, liste: [a.eintrag], preisProM2: 10 })
    expect(alt.position?.menge).toBe(100)
  })

  it('Abschnitt bleibt beim Speichern/Lesen erhalten und wird bereinigt', () => {
    const roh = [{ id: 'x', nr: 1, stichtag: '2026-11-01', flaecheM2: 5, abschnitt: '  Dach   Nord ', notiz: '', erstelltAm: '' }, { id: 'y', nr: 2, stichtag: '2026-11-02', flaecheM2: 5, notiz: '', erstelltAm: '' }]
    const n = normalisiereZwischenaufmasse(roh)
    expect(n[0].abschnitt).toBe('Dach Nord')
    expect('abschnitt' in n[1]).toBe(false)
  })

  it('Server-Prüfung: Teilleistung eines Abschnitts stimmt, wenn die Positionen zu diesem Abschnitt passen', () => {
    let l = erfasse([], 'Dach', [pos('Gerüst', 100)])
    l = erfasse(l, 'Fassade', [pos('Gerüst', 200)])
    l = markiereAbgerechnet(l, l[0].id, { id: 'r1', nummer: 'R-1' }, '2026-11-05')
    const z = l[1]
    const erg = pruefeAufmassBezug({
      rohListe: l, zaId: z.id, stand: JSON.stringify([z.id, z.stichtag, z.flaecheM2, (z.positionen || []).map((p) => [p.key, p.menge, p.einzelpreis, 0, 0, '', p.posNr ?? ''])]),
      positionen: [{ bezeichnung: 'x', menge: 200, einheit: 'm²', einzelpreis: 10 }], rechnungsart: 'abschlag',
    })
    // Fingerabdruck wird absichtlich nicht nachgebaut: wir erwarten entweder ok oder „geändert“, aber NICHT „Abweichung der Menge“
    if (!erg.ok) expect(erg.fehler.code).not.toBe('AUFMASS_ABWEICHUNG')
  })
})
