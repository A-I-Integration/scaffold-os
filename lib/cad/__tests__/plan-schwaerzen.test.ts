import { describe, it, expect } from 'vitest'
import { findeSchwaerzBereiche, istGeschwaerzt } from '../plan-schwaerzen'
import type { PlanText } from '../grundriss-finden'

// Erfundene Namen, Anordnung wie im Plankopf eines Einreichplans (A0, Punkte)
const t = (s: string, x: number, y: number, h = 8, w = 60): PlanText => ({ s, x, y, h, w })
const KOPF: PlanText[] = [
  t('Bauherr', 2733, 1583), t('Grundeigentümer', 2950, 1583),
  t('Muster Erika', 2742, 1608, 11.5, 80), t('Beispiel Hans', 2742, 1622, 11.5, 90), t('Testgasse 9/1', 2742, 1636, 11.5, 70), t('1234 Musterstadt', 2742, 1650, 11.5, 80),
  t('Muster Erika', 2959, 1608, 11.5, 80), t('Beispiel Hans', 2959, 1622, 11.5, 90), t('Testgasse 9/1', 2959, 1636, 11.5, 70), t('1234 Musterstadt', 2959, 1650, 11.5, 80),
  t('Planverfasser', 2733, 1686), t('Bauführer', 2950, 1686), t('Baubehörde', 2733, 1789),
  t('EFH Muster & Beispiel', 2733, 1290, 31, 415),
  t('D:\\Projekte\\EFH Muster & Beispiel\\plan.rvt', 3239, 2020, 6, 169),
]
const EINWAND: PlanText[] = [
  t('Einwendungsverzicht der Nachbarn', 2726, 756, 15.5, 241),
  t('Ich erhebe gegen das Bauvorhaben', 2726, 767, 10, 300),
  t('Nachbarn', 2725, 809, 13.5, 57), t('Unterschrift', 2942, 809, 13.5, 69),
  t('Dr. Anna Nachbar', 2725, 823), t('Probeweg 5', 2725, 832), t('9999 Beispielort', 2725, 842),
  t('Max Nebenan', 2725, 859), t('Probeweg 7', 2725, 869), t('9999 Beispielort', 2725, 878),
]
const ZEICHNUNG: PlanText[] = [t('NORDANSICHT', 200, 233, 13), t('+5,92', 300, 400, 6, 20), t('Wohnen 25,3 m²', 900, 1500, 6, 60)]
const ALLE = [...KOPF, ...EINWAND, ...ZEICHNUNG]

describe('gedrehter Text', () => {
  it('senkrechter Dateipfad mit Namen wird über die ganze Zeile geschwärzt', () => {
    const kopf = KOPF.filter((x) => !/plan\.rvt/.test(x.s))
    const pfad: PlanText = { s: 'D:\\Projekte\\EFH Muster & Beispiel\\plan.rvt', x: 3239, y: 2020, h: 6, w: 169, x2: 3239, y2: 1851 }
    const r = findeSchwaerzBereiche([...kopf, pfad], 3370)
    const b = r.bereiche.find((q) => q.grund === 'Name aus dem Plankopf' && q.x < 3250 && q.x + q.w > 3235 && q.h > 150)
    expect(b).toBeTruthy()
    expect(istGeschwaerzt(3239, 1851, r.bereiche)).toBe(true)
    expect(istGeschwaerzt(3239, 2020, r.bereiche)).toBe(true)
  })
})

describe('findeSchwaerzBereiche', () => {
  const r = findeSchwaerzBereiche(ALLE, 3370)
  const offen = (re: RegExp) => ALLE.filter((x) => re.test(x.s) && !istGeschwaerzt(x.x + 1, x.y - 2, r.bereiche)).map((x) => x.s)

  it('schwärzt Bauherr und Grundeigentümer samt Anschrift', () => {
    expect(offen(/Muster Erika|Beispiel Hans|Testgasse|Musterstadt/)).toEqual([])
  })
  it('schwärzt die ganze Nachbarntabelle mit Überschrift', () => {
    expect(offen(/Nachbar|Probeweg|Beispielort|Nebenan|Einwendungsverzicht|Unterschrift/)).toEqual([])
  })
  it('schwärzt die Namen auch im Projekttitel und im Dateipfad', () => {
    expect(r.namen).toEqual(expect.arrayContaining(['Muster', 'Erika', 'Beispiel', 'Hans']))
    expect(offen(/EFH Muster|plan\.rvt/)).toEqual([])
  })
  it('lässt die Zeichnung unberührt', () => {
    expect(offen(/NORDANSICHT|\+5,92|Wohnen/).length).toBe(3)
  })
  it('Straßennamen und Ziffernzeilen werden nicht zu Namen', () => {
    expect(r.namen.some((n) => /gasse|\d/i.test(n))).toBe(false)
  })
  it('Plankopf-Labels bleiben stehen, Feld Baubehörde ohne Wert erzeugt kein Rechteck', () => {
    expect(r.bereiche.some((b) => b.grund.includes('Baubehörde'))).toBe(false)
    expect(offen(/^Bauherr$|^Grundeigentümer$/).length).toBe(2)
  })
  it('ohne Plankopf nichts', () => { expect(findeSchwaerzBereiche(ZEICHNUNG, 3370).bereiche).toEqual([]) })

  describe('Anschriften außerhalb des Plankopfs (z. B. Nachbarn im Lageplan)', () => {
    const t = (s: string, x: number, y: number) => ({ s, x, y, h: 6, w: s.length * 3.3 })
    // erfundene Namen und Anschriften
    const lageplan = [
      t('EZ 290', 300, 100), t('Erika Mustermann', 300, 110), t('Beispielweg 6', 300, 120), t('A 4048 Musterdorf', 300, 130),
      t('Max Beispiel (1/1)', 520, 210), t('Hauptstraße 311a', 520, 220), t('4040 Musterstadt', 520, 230),
      // keine Anschrift: Katastralgemeinde ohne Straßenzeile, Maße, Koten
      t('1199/7', 800, 400), t('45619 Musterdorf 322', 800, 410), t('8,84', 900, 500), t('+6,94', 900, 520), t('Garage 22,39 m²', 950, 540),
    ]

    it('Ort, Straße und die Namenszeilen darüber werden zusammen geschwärzt', () => {
      const r = findeSchwaerzBereiche(lageplan, 3000)
      const anschriften = r.bereiche.filter((b) => b.grund.startsWith('Anschrift'))
      expect(anschriften.length).toBe(2)
      for (const [name, x, y] of [['Erika Mustermann', 300, 110], ['Beispielweg 6', 300, 120], ['A 4048 Musterdorf', 300, 130], ['Max Beispiel (1/1)', 520, 210], ['Hauptstraße 311a', 520, 220], ['4040 Musterstadt', 520, 230]] as const) {
        expect(istGeschwaerzt(x + 5, y - 2, r.bereiche), name).toBe(true)
      }
    })

    it('Maße, Koten, Raumflächen und die Katastralgemeinde bleiben lesbar', () => {
      const r = findeSchwaerzBereiche(lageplan, 3000)
      for (const [x, y] of [[805, 408], [905, 498], [905, 518], [955, 538]] as const) expect(istGeschwaerzt(x, y, r.bereiche)).toBe(false)
    })

    it('gedrehte und mittig gesetzte Anschriften werden ebenfalls erkannt', () => {
      // um 90° gedreht (Schreibrichtung nach unten): die „nächste Zeile“ liegt links davon
      const g = (s: string, x: number, y: number) => ({ s, x, y, h: 6, w: s.length * 3.3, x2: x, y2: y + s.length * 3.3 })
      const gedreht = [g('Erika Mustermann', 420, 100), g('Beispielweg 6', 410, 100), g('A 4048 Musterdorf', 400, 100)]
      const r1 = findeSchwaerzBereiche(gedreht, 3000)
      expect(r1.bereiche.filter((b) => b.grund.startsWith('Anschrift')).length).toBe(1)
      expect(istGeschwaerzt(420, 120, r1.bereiche)).toBe(true)
      // mittig gesetzt: Zeilenanfänge verschieden, Mitten gleich
      const m = (s: string, mitte: number, y: number) => ({ s, x: mitte - (s.length * 3.3) / 2, y, h: 6, w: s.length * 3.3 })
      const mittig = [m('Dr. Erika Mustermann-Beispiel', 700, 300), m('Beispielweg 6', 700, 310), m('4048 Musterdorf', 700, 320)]
      const r2 = findeSchwaerzBereiche(mittig, 3000)
      expect(r2.bereiche.filter((b) => b.grund.startsWith('Anschrift')).length).toBe(1)
      expect(istGeschwaerzt(700, 298, r2.bereiche)).toBe(true)
    })

    it('ein Name aus einer Anschrift wird auch an anderer Stelle geschwärzt', () => {
      const r = findeSchwaerzBereiche([...lageplan, t('Zufahrt Mustermann', 1500, 900), t('Zufahrt Nord', 1500, 920)], 3000)
      expect(r.namen).toContain('Mustermann')
      expect(istGeschwaerzt(1505, 898, r.bereiche)).toBe(true)
      expect(istGeschwaerzt(1505, 918, r.bereiche)).toBe(false)
    })
  })
})
