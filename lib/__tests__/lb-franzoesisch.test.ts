import { describe, it, expect } from 'vitest'
import { erkenneSprache, positionenAusFranzoesisch, einheitDeutsch } from '../lb-franzoesisch'
import { pruefeUebersetzung } from '../lb-uebersetzen'

const FR = `
    4 OUVRAGES - PCH 4.1 OUVRAGE D'ART OA 0386
   Section 018 OUVRAGES PROVISOIRES
    018.70.00.00 Remarque Ouvrages Provisoires (pos.spéc.)
                    Formule de révision: 0 Aucune                                    xxx
    018.70.01.00 Etudes pour les ouvrages provisoires (OP) (pos.spéc.)
                    Formule de révision: 1 Terrassement
       Le prix rémunère forfaitairement pour l'ensemble des travaux du marché.
             p.f.e.t.l..: ________________________________________________________      fft         1,00
    018.70.75.11 Fonctionnement des équipements ambiance contrôlée
                 (pos.spéc.)
                    Formule de révision: 1 Terrassement
            p.u.e.t.l..: ________________________________________________________       j        6,00
`
const BLOCK = (t: string) => [{ text: t, fundstelle: 'X.pdf, Seite 1' }]

describe('französisches Bordereau', () => {
  it('liest Positionen mit Menge und Einheit, ignoriert Positionen ohne Menge', () => {
    const p = positionenAusFranzoesisch(BLOCK(FR))
    expect(p.map((x) => [x.nr, x.menge, x.einheit])).toEqual([['018.70.01.00', 1, 'psch.'], ['018.70.75.11', 6, 'Tag']])
    expect(p[1].text).toBe('Fonctionnement des équipements ambiance contrôlée (pos.spéc.)')
    expect(p[0].abschnitt).toBe("4.1 OUVRAGE D'ART OA 0386")
  })
  it('behandelt wiederholten Kopf auf der Folgeseite als Fortsetzung', () => {
    const t = FR.replace('p.f.e.t.l', 'X').replace(/X\.\.:.*\n/, '') // Menge fehlt auf Seite 1
    const zwei = [{ text: t.split('018.70.75.11')[0], fundstelle: 'S1' }, { text: "4 OUVRAGES - PCH 4.1 OUVRAGE D'ART OA 0386\n 018.70.01.00 Etudes pour les ouvrages provisoires (suite)\n p.f.e.t.l..: ____________ fft 1,00\n", fundstelle: 'S2' }]
    const p = positionenAusFranzoesisch(zwei)
    expect(p).toHaveLength(1)
    expect(p[0].nr).toBe('018.70.01.00')
  })
  it('liest auch, wenn Einheit und Menge in einer eigenen Zeile unter der Marke stehen (anderer PDF-Leser)', () => {
    const t = "018.70.01.00 Etudes pour les OP\nFormule de révision: 1 Terrassement\ntext\np.f.e.t.l..: ________________\n________________\nfft 1,00\n018.70.75.11 Fonctionnement\nFormule de révision: 1\np.u.e.t.l..: ________\nj 6,00\n"
    const p = positionenAusFranzoesisch(BLOCK(t))
    expect(p.map((x) => [x.nr, x.menge, x.einheit])).toEqual([['018.70.01.00', 1, 'psch.'], ['018.70.75.11', 6, 'Tag']])
  })
  it('erkennt Sprache', () => {
    expect(erkenneSprache(FR.repeat(10))).toBe('fr')
    expect(erkenneSprache('Gerüst und die Fassade mit dem Gerüst für die Arbeiten, nicht zu vergessen. '.repeat(8))).toBe('de')
    expect(erkenneSprache('abc 123')).toBe('unbekannt')
  })
  it('wandelt Einheiten', () => {
    expect(einheitDeutsch('fft')).toBe('psch.')
    expect(einheitDeutsch('m2')).toBe('m²')
    expect(einheitDeutsch('ml')).toBe('m')
    expect(einheitDeutsch('xyz')).toBe('xyz')
  })
})

describe('Übersetzungsprüfung', () => {
  const pos = [{ nr: '1', text: 'Etudes des OP 10 jours' }, { nr: '2', text: 'Exécution' }, { nr: '3', text: 'Fonctionnement' }]
  it('übernimmt Übersetzung, wenn Zahlen erhalten sind; sonst Original mit Prüfmarke', () => {
    const r = pruefeUebersetzung(pos, { uebersetzung: [{ i: 0, text: 'Planung der Hilfsbauwerke 10 Tage' }, { i: 1, text: 'Ausführung' }] })
    expect(r[0]).toEqual({ text: 'Planung der Hilfsbauwerke 10 Tage', uebersetzt: true })
    expect(r[1].uebersetzt).toBe(true)
    expect(r[2]).toEqual({ text: 'Fonctionnement', uebersetzt: false, pruefen: true })
  })
  it('verwirft Übersetzung mit verändertem Zahlenwert', () => {
    const r = pruefeUebersetzung(pos, { uebersetzung: [{ i: 0, text: 'Planung 12 Tage' }] })
    expect(r[0].uebersetzt).toBe(false)
    expect(r[0].pruefen).toBe(true)
  })
  it('kommt mit kaputter Antwort zurecht', () => {
    expect(pruefeUebersetzung(pos, null).every((x) => !x.uebersetzt)).toBe(true)
  })
})
