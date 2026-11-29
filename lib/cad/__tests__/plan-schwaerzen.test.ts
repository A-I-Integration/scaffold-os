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
})
