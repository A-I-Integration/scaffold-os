import { describe, expect, it } from 'vitest'
import { leseAbRuecklauf, setzeAbRuecklauf } from '../ab-ruecklauf'
import { projektAblauf } from '../projektablauf'

const T1 = '2026-12-12T10:00:00.000Z', T2 = '2026-12-15T09:00:00.000Z'
describe('Rücklauf der Auftragsbestätigung', () => {
  it('ohne erstellte AB gibt es keinen Stand und keinen Eintrag', () => {
    expect(leseAbRuecklauf({})).toBeNull()
    expect('fehler' in setzeAbRuecklauf({}, 'versendet', T1)).toBe(true)
  })
  it('erstellt → versendet → unterschrieben, Zeitpunkte bleiben erhalten', () => {
    let d: Record<string, unknown> = { abErstelltAm: T1 }
    expect(leseAbRuecklauf(d)?.stand).toBe('erstellt')
    const v = setzeAbRuecklauf(d, 'versendet', T1) as { abRuecklauf: Record<string, string> }
    d = { ...d, abRuecklauf: v.abRuecklauf }
    expect(leseAbRuecklauf(d)).toEqual({ stand: 'versendet', versendetAm: T1 })
    const u = setzeAbRuecklauf(d, 'unterschrieben', T2) as { abRuecklauf: Record<string, string> }
    d = { ...d, abRuecklauf: u.abRuecklauf }
    expect(leseAbRuecklauf(d)).toEqual({ stand: 'unterschrieben', versendetAm: T1, unterschriebenAm: T2 })
  })
  it('unterschrieben ohne vorheriges „versendet“ ist erlaubt; „erstellt“ nimmt den Rücklauf zurück', () => {
    const d = { abErstelltAm: T1 }
    const u = setzeAbRuecklauf(d, 'unterschrieben', T2) as { abRuecklauf: Record<string, string> }
    expect(leseAbRuecklauf({ ...d, abRuecklauf: u.abRuecklauf })?.stand).toBe('unterschrieben')
    expect(leseAbRuecklauf({ ...d, abRuecklauf: (setzeAbRuecklauf({ ...d, abRuecklauf: u.abRuecklauf }, 'erstellt', T2) as { abRuecklauf: Record<string, string> }).abRuecklauf })?.stand).toBe('erstellt')
    expect('fehler' in setzeAbRuecklauf(d, 'quatsch' as never, T1)).toBe(true)
  })
  it('ignoriert ungültige Zeitangaben', () => {
    expect(leseAbRuecklauf({ abErstelltAm: T1, abRuecklauf: { versendetAm: 'x', unterschriebenAm: 5 } })?.stand).toBe('erstellt')
  })
  it('Projektablauf: Aktionen und Stand im Schritt „Auftrag“ folgen dem Rücklauf', () => {
    const basis = { projektId: 'p1', name: 'X', adresse: 'Y', dispoPhase: 'beauftragt' as string | null }
    const a = (data: Record<string, unknown>) => projektAblauf({ ...basis, data: { angebotsStatus: 'angenommen', ...data } })
    const erstellt = a({ abErstelltAm: T1 })
    expect(erstellt.schritte[3].stand).toBe('Auftrag erteilt, AB erstellt')
    expect(erstellt.aktionen.filter((x) => x.art === 'abRuecklauf').map((x) => (x as { stand: string }).stand)).toEqual(['versendet', 'unterschrieben'])
    const versendet = a({ abErstelltAm: T1, abRuecklauf: { versendetAm: T1 } })
    expect(versendet.schritte[3].stand).toBe('Auftrag erteilt, AB beim Kunden')
    expect(versendet.aktionen.filter((x) => x.art === 'abRuecklauf').map((x) => (x as { stand: string }).stand)).toEqual(['unterschrieben'])
    const fertig = a({ abErstelltAm: T1, abRuecklauf: { versendetAm: T1, unterschriebenAm: T2 } })
    expect(fertig.schritte[3].stand).toBe('Auftrag erteilt, AB zurück 15.12.2026')
    expect(fertig.aktionen.some((x) => x.art === 'abRuecklauf')).toBe(false)
  })
})
