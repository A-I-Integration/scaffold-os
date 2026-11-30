import { describe, it, expect } from 'vitest'
import { kotenJeAnsicht, koteWert, pultNiedrigeRichtung, gefaelleAchse, gelaendeTiefeJeAnsicht } from '../koten-je-ansicht'

const t = (s: string, x: number, y: number) => ({ s, x, y })

describe('koteWert', () => {
  it('liest Vorzeichen und Komma', () => {
    expect(koteWert('+5,92')).toBe(5.92)
    expect(koteWert('-2,55')).toBe(-2.55)
    expect(koteWert('±0,00')).toBe(0)
    expect(koteWert('5920')).toBeNull()
  })
})

describe('kotenJeAnsicht', () => {
  const texte = [
    t('NORDANSICHT', 200, 400), t('OSTANSICHT', 1200, 400), t('SCHNITT A-A', 200, 770),
    t('+6,81', 870, 430), t('+1,55', 440, 580), t('-2,55', 890, 700),
    t('+5,92', 1320, 458), t('+6,94', 1670, 430), t('+6,94', 620, 845), t('+5,92', 290, 874),
    t('Traufe', 290, 865), t('Abbruch First', 428, 793), t('+8,44', 437, 803),
  ]
  const r = kotenJeAnsicht(texte)
  const von = (art: string) => r.find((a) => a.art === art)!
  it('ordnet Koten der Ansicht links oberhalb zu', () => {
    expect(von('nord').koten.map((k) => k.hoeheM)).toEqual([1.55, 6.81, -2.55])
    expect(von('ost').koten.map((k) => k.hoeheM)).toEqual([5.92, 6.94])
    expect(von('schnitt').koten.map((k) => k.hoeheM)).toEqual([5.92, 6.94])
  })
  it('schließt Abbruch-Koten aus', () => {
    expect(r.flatMap((a) => a.koten).some((k) => k.hoeheM === 8.44)).toBe(false)
  })
  it('erkennt die Bezeichnung Traufe', () => {
    expect(von('schnitt').koten.find((k) => k.hoeheM === 5.92)?.bezeichnung).toBe('Traufe')
  })
  it('ohne Titel nichts', () => { expect(kotenJeAnsicht([t('+1,00', 1, 1)])).toEqual([]) })
})

describe('pultNiedrigeRichtung', () => {
  // Werte wie im Einreichplan: Südansicht +6,94 links, +5,92 rechts; Nordansicht +6,81 (Solar) rechts, +5,15 weiter links
  const su = { titel: 'SÜDANSICHT', art: 'sued' as const, x: 1784, y: 401, koten: [{ hoeheM: 6.94, x: 2075, y: 429 }, { hoeheM: 5.92, x: 2228, y: 458 }] }
  it('Südansicht: Traufe rechts = Osten', () => { expect(pultNiedrigeRichtung([su], 5.92, 6.94)).toBe('ost') })
  it('Nordansicht: Traufe links = Osten (Blick nach Süden)', () => {
    const no = { titel: 'NORDANSICHT', art: 'nord' as const, x: 198, y: 401, koten: [{ hoeheM: 5.92, x: 300, y: 458 }, { hoeheM: 6.94, x: 700, y: 430 }] }
    expect(pultNiedrigeRichtung([no], 5.92, 6.94)).toBe('ost')
    expect(pultNiedrigeRichtung([su, no], 5.92, 6.94)).toBe('ost')
  })
  it('widersprüchliche oder fehlende Angaben: null', () => {
    const no = { titel: 'NORDANSICHT', art: 'nord' as const, x: 198, y: 401, koten: [{ hoeheM: 5.92, x: 700, y: 458 }, { hoeheM: 6.94, x: 300, y: 430 }] }
    expect(pultNiedrigeRichtung([su, no], 5.92, 6.94)).toBeNull()
    expect(pultNiedrigeRichtung([], 5.92, 6.94)).toBeNull()
  })
})

describe('Pultdach fällt quer (Einreichplan EFH): Profil in Ost-/Westansicht', () => {
  // Westansicht (Blick nach Osten, rechts = Süden): +6,94 links, +5,92 rechts. Ostansicht (rechts = Norden): +5,92 links, +6,94 rechts.
  const we = { titel: 'WESTANSICHT', art: 'west' as const, x: 1578, y: 233, koten: [{ hoeheM: 6.94, x: 1645, y: 250 }, { hoeheM: 5.92, x: 1920, y: 300 }] }
  const os = { titel: 'OSTANSICHT', art: 'ost' as const, x: 725, y: 233, koten: [{ hoeheM: 5.92, x: 820, y: 300 }, { hoeheM: 6.94, x: 1000, y: 250 }] }
  const su = { titel: 'SÜDANSICHT', art: 'sued' as const, x: 1060, y: 233, koten: [{ hoeheM: 6.94, x: 1160, y: 250 }, { hoeheM: 5.92, x: 1360, y: 300 }] }
  it('Westansicht: Traufe rechts = Süden', () => { expect(pultNiedrigeRichtung([we], 5.92, 6.94, 'ns')).toBe('sued') })
  it('Ostansicht: Traufe links = Süden', () => { expect(pultNiedrigeRichtung([os], 5.92, 6.94, 'ns')).toBe('sued') })
  it('mit Achse nord–süd zählt die Südansicht nicht (dort ist die Kante waagerecht)', () => {
    expect(pultNiedrigeRichtung([su, we, os], 5.92, 6.94, 'ns')).toBe('sued')
    expect(pultNiedrigeRichtung([su], 5.92, 6.94, 'ns')).toBeNull()
  })
  it('Achse aus Dachtiefe: 8,85 m quer zur 13,8 m langen x-Achse = Nord–Süd', () => {
    expect(gefaelleAchse(8.85, 13.8, 8.85, 'x')).toBe('ns')
    expect(gefaelleAchse(13.8, 13.8, 8.85, 'x')).toBe('ow')
    expect(gefaelleAchse(8.85, 13.8, 8.85, 'y')).toBe('ow')
  })
})

describe('gelaendeTiefeJeAnsicht', () => {
  const an = (art: any, koten: number[]) => ({ titel: art, art, x: 0, y: 0, koten: koten.map((h) => ({ hoeheM: h, x: 0, y: 0 })) })
  it('findet die Talseite (tiefste Kote) und sortiert sie nach unten', () => {
    const r = gelaendeTiefeJeAnsicht([an('nord', [1.55, -2.55]), an('sued', [0.9, -0.1]), an('west', [6.94, -2.95, -0.29])])
    expect(r.map((x) => x.art)).toEqual(['west', 'nord'])
    expect(r[0].tiefsteM).toBe(-2.95)
  })
  it('Seiten ohne freiliegendes Untergeschoss (alles über −0,5 m) fallen weg', () => {
    expect(gelaendeTiefeJeAnsicht([an('sued', [0.9, -0.1, 2.95])])).toEqual([])
  })
  it('Schnitte zählen nicht (zeigen Innenraum, nicht die Fassade)', () => {
    expect(gelaendeTiefeJeAnsicht([an('schnitt', [-3.36, -2.9])])).toEqual([])
  })
})

import { eckenAusTalseite } from '../koten-je-ansicht'
describe('eckenAusTalseite', () => {
  it('Westhang: beide Westecken tief, Ostecken 0', () => {
    expect(eckenAusTalseite('west', -2.95)).toEqual({ tl: -2.95, bl: -2.95, tr: 0, br: 0 })
  })
  it('kein Hang bei kleinem Gefälle', () => {
    expect(eckenAusTalseite('nord', -0.1)).toBeNull()
  })
})

describe('Titel „Ansicht Ost/West/Nord/Süd“', () => {
  it('erkennt die Schreibweise mit Ansicht davor und ordnet Koten zu', () => {
    const r = kotenJeAnsicht([t('Ansicht Ost', 100, 100), t('+30,60', 150, 160), t('ANSICHT SÜD', 400, 100), t('+12,00', 450, 160), t('Ansichtsfenster', 10, 10)])
    expect(r.map((a) => a.art)).toEqual(['ost', 'sued'])
    expect(r[0].koten.map((k) => k.hoeheM)).toEqual([30.6])
    expect(r[1].koten.map((k) => k.hoeheM)).toEqual([12])
  })
})
