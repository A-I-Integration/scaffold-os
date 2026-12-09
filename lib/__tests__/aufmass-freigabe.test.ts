import { describe, it, expect } from 'vitest'
import { leseFreigabe, setzeFreigabe, freigabeInfo, vorschlagZuordnung } from '../aufmass-freigabe'

const u1 = '11111111-1111-4111-8111-111111111111'
const u2 = '22222222-2222-4222-8222-222222222222'
const s2 = { laenge: '10', hoehe: '6', freigabeHaupt: u1, abschnitte: [{ bezeichnung: 'Nordseite', laenge: '8', hoehe: '5', freigabeAbschnitt: u2 }, { bezeichnung: 'Hof', laenge: '7', hoehe: '5' }] }
const abschnitte: { id: string; bezeichnung: string; status: 'in_aufbau' | 'freigegeben' | 'gesperrt' | 'in_umbau' | 'im_abbau' | 'abgebaut' }[] = [
  { id: u1, bezeichnung: 'Hauptfassade', status: 'freigegeben' },
  { id: u2, bezeichnung: 'Nordseite', status: 'gesperrt' },
]

describe('Fassade mit Gerüstabschnitt verbinden', () => {
  it('liest je Fassade; ohne Zuordnung leer; unbekannte Kennung verworfen', () => {
    expect(leseFreigabe(s2, 0)).toBe(u1)
    expect(leseFreigabe(s2, 1)).toBe(u2)
    expect(leseFreigabe(s2, 2)).toBe('')
    expect(leseFreigabe({ freigabeHaupt: 'unsinn' }, 0)).toBe('')
  })
  it('speichert; andere Angaben und Maße bleiben', () => {
    const r = setzeFreigabe(s2, 0, u2)
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.step2.freigabeHaupt).toBe(u2)
    expect(r.step2.laenge).toBe('10')
    expect(r.step2.abschnitte).toBe(s2.abschnitte)
    const l = setzeFreigabe(s2, 1, '')
    if ('fehler' in l) throw new Error(l.fehler)
    expect(leseFreigabe(l.step2, 1)).toBe('')
    expect((l.step2.abschnitte as Record<string, unknown>[])[0]).toMatchObject({ bezeichnung: 'Nordseite', laenge: '8' })
  })
  it('lehnt ab: unbekannte Fassade oder ungültige Kennung', () => {
    expect('fehler' in setzeFreigabe(s2, 5, u1)).toBe(true)
    expect('fehler' in setzeFreigabe(s2, 0, 'kein-uuid')).toBe(true)
  })
  it('Info aus Abschnitten; nicht verknüpft oder Abschnitt fehlt → null', () => {
    expect(freigabeInfo(s2, 0, abschnitte)).toMatchObject({ bezeichnung: 'Hauptfassade', label: 'Freigegeben', ton: 'gruen' })
    expect(freigabeInfo(s2, 1, abschnitte)).toMatchObject({ bezeichnung: 'Nordseite', label: 'Gesperrt', ton: 'rot' })
    expect(freigabeInfo(s2, 2, abschnitte)).toBeNull()
    expect(freigabeInfo(s2, 0, [])).toBeNull()
  })
  it('Vorschlag: Abschnitt mit demselben Namen (groß/klein egal)', () => {
    expect(vorschlagZuordnung('nordseite', abschnitte)).toBe(u2)
    expect(vorschlagZuordnung('Giebel', abschnitte)).toBe('')
    expect(vorschlagZuordnung('', abschnitte)).toBe('')
  })
})
