import { describe, it, expect } from 'vitest'
import { grundvorhaltungAusText, positionenAusLv } from '../aufmass-lv'
import { angebot, normalisiereStand } from '../aufmass-kern'
import type { Leistungsverzeichnis, LvPosition } from '../leistungsverzeichnis'

const pos = (nr: string, titel: string, einheit: string, menge: number, ep: number, extra: Partial<LvPosition> = {}): LvPosition => ({ nr, titel, text: [], menge, einheit, ep, gp: Math.round(menge * ep * 100) / 100, ...extra })
const LV = {
  mengeStellen: 2, eingaben: {}, kopf: [], summeNetto: 0, mwst: 0, summeBrutto: 0, annahmen: [], fehlendeAngaben: [],
  titel: [
    { nr: 1, nrText: '01', titel: 'Gerüstarbeiten', summe: 0, positionen: [
      pos('1.1', 'Fassadengerüst', 'm2', 2500, 6.5, { text: ['Arbeits- und Schutzgerüst aufbauen und abbauen.', 'Grundvorhaltezeit 8 Wochen'] }),
      pos('1.2', 'Fassadengerüst vorhalten', 'm²Wo', 100000, 0.12, { text: ['über die Grundvorhaltezeit hinaus ab der 9. Woche vorhalten'] }),
      pos('1.3', 'Treppenturm', 'St', 2, 1800),
      pos('1.4', 'Gebrauchsüberlassung (Miete) Treppenturm, je angefangene Woche', 'StWo', 80, 45),
      pos('1.5', 'Konsolen', 'm', 800, 4, { faktorProzent: 80 }),
      pos('1.6', 'Gestrichen', 'St', 1, 10, { entfaellt: true }),
    ] },
    { nr: 2, nrText: '02', titel: 'Stundenlohn', summe: 0, positionen: [pos('2.1', 'Monteurstunde', 'Std', 0, 48), pos('', 'ohne Nummer', 'St', 1, 1)] },
  ],
} as unknown as Leistungsverzeichnis
let n = 0
const id = () => `id${++n}`

describe('Grundvorhaltezeit aus dem Positionstext', () => {
  it('erkennt Wochenangaben in den üblichen Schreibweisen', () => {
    expect(grundvorhaltungAusText('Grundvorhaltezeit 8 Wochen')).toBe(8)
    expect(grundvorhaltungAusText('Grundvorhaltezeit: 4 Wochen')).toBe(4)
    expect(grundvorhaltungAusText('(Grundstandzeit: 8 Wochen)')).toBe(8)
    expect(grundvorhaltungAusText('über die Grundvorhaltezeit von 8 Wochen hinaus ab der 9 Woche vorhalten')).toBe(8)
    expect(grundvorhaltungAusText('vorhalten ab der 9. Woche')).toBe(8)
    expect(grundvorhaltungAusText('für 1 Woche vorhalten, je angefangene Woche')).toBeNull()
    expect(grundvorhaltungAusText('')).toBeNull()
  })
})

describe('LV in das Aufmaß übernehmen', () => {
  const r = positionenAusLv(LV, [], id)
  const p = (oz: string) => r.positionen.find((x) => x.oz === oz)!
  it('Titel, Leistungen und Vorhaltepositionen mit Kurztext, Langtext, Einheit, LV-Menge und Preis', () => {
    expect(r.positionen.map((x) => `${x.oz}:${x.art}`)).toEqual(['1:titel', '1.1:leistung', '1.2:miete', '1.3:leistung', '1.4:miete', '1.5:leistung', '2:titel', '2.1:leistung'])
    expect(p('1.1')).toMatchObject({ kurztext: 'Fassadengerüst', einheit: 'm²', lvMenge: 2500, einheitspreis: 6.5, grundvorhaltungWochen: 8 })
    expect(p('1.1').langtext).toBe('Arbeits- und Schutzgerüst aufbauen und abbauen.\nGrundvorhaltezeit 8 Wochen')
    expect(p('1.2')).toMatchObject({ art: 'miete', lvMenge: 100000, einheitspreis: 0.12 })
    expect(p('1.2').einheit).toBeUndefined() // Einheit der Vorhaltung ergibt sich aus der Leistung
  })
  it('Vorhalteposition wird der Leistung direkt davor zugeordnet', () => {
    expect(p('1.1').mietPositionId).toBe(p('1.2').id)
    expect(p('1.3').mietPositionId).toBe(p('1.4').id)
    expect(p('1.3').grundvorhaltungWochen).toBe(0) // „je angefangene Woche“: Miete ab Aufbau
    expect(p('1.5').mietPositionId).toBeUndefined()
    expect(r.zugeordnet).toBe(2)
  })
  it('Faktor steckt im Einheitspreis; Menge 0 bleibt ohne LV-Menge (Einheitspreis-Position)', () => {
    expect(p('1.5').einheitspreis).toBe(3.2)
    expect(p('2.1')).toMatchObject({ einheitspreis: 48 })
    expect(p('2.1').lvMenge).toBeUndefined()
  })
  it('Gestrichenes, Positionen ohne Nummer und schon vorhandene Ordnungszahlen werden genannt statt übernommen', () => {
    expect(r.uebersprungen).toEqual(['1.6 Gestrichen: gestrichen', 'ohne Nummer: keine Ordnungszahl'])
    const zweite = positionenAusLv(LV, ['1', '1.1', '1.2'], id)
    expect(zweite.positionen.map((x) => x.oz)).toEqual(['1.3', '1.4', '1.5', '2', '2.1'])
    expect(zweite.uebersprungen).toContain('1.1 Fassadengerüst: Ordnungszahl schon im Aufmaß')
    expect(positionenAusLv(LV, r.positionen.map((x) => x.oz), id).positionen).toEqual([])
  })
  it('das Übernommene übersteht das Speichern und ergibt das Angebot des LV', () => {
    const stand = normalisiereStand({ aufmass: { bereiche: [], ereignisse: [], positionen: r.positionen, zeilen: [] } })
    expect(stand.aufmass.positionen.length).toBe(r.positionen.length)
    expect(stand.aufmass.positionen.find((x) => x.oz === '1.1')?.mietPositionId).toBe(p('1.2').id)
    const an = angebot(stand.aufmass)
    expect(an.netto).toBe(2500 * 6.5 + 100000 * 0.12 + 2 * 1800 + 80 * 45 + 800 * 3.2)
    expect(an.nurEinheitspreis).toEqual(['2.1'])
    expect(an.zeilen.find((x) => x.oz === '1.4')?.einheit).toBe('StWo')
  })
  it('leeres oder beschädigtes LV führt nie zu einem Fehler', () => {
    expect(positionenAusLv({ titel: [] } as unknown as Leistungsverzeichnis, [], id)).toEqual({ positionen: [], uebersprungen: [], zugeordnet: 0 })
    expect(positionenAusLv({} as unknown as Leistungsverzeichnis, [], id).positionen).toEqual([])
  })
})
