import { describe, it, expect } from 'vitest'
import { BUNDESLAENDER, bundeslandCode, bundeslandName, feiertageFuer, feiertagsName, istFeiertag, ostersonntag, bussUndBettag } from '@/lib/feiertage'
import { feiertageNrw } from '@/lib/urlaubskonto'
import { fehlendeWerktage } from '@/lib/bautagebuch'

const codes = BUNDESLAENDER.map((b) => b.code)
const anzahl = (j: number, l: (typeof codes)[number] | null) => feiertageFuer(j, l).size

describe('Feiertage: Ostern und Buß- und Bettag', () => {
  it('Ostersonntag stimmt für bekannte Jahre', () => {
    expect(ostersonntag(2024)).toBe('2024-03-31')
    expect(ostersonntag(2025)).toBe('2025-04-20')
    expect(ostersonntag(2026)).toBe('2026-04-05')
    expect(ostersonntag(2027)).toBe('2027-03-28')
    expect(ostersonntag(2038)).toBe('2038-04-25')
  })
  it('Buß- und Bettag ist der Mittwoch vor dem 23.11.', () => {
    expect(bussUndBettag(2025)).toBe('2025-11-19')
    expect(bussUndBettag(2026)).toBe('2026-11-18')
    expect(bussUndBettag(2027)).toBe('2027-11-17')
  })
})

describe('Feiertage: Bundesländer', () => {
  it('es gibt 16 Bundesländer mit eindeutigem Kürzel', () => {
    expect(BUNDESLAENDER).toHaveLength(16)
    expect(new Set(codes).size).toBe(16)
  })
  it('bundesweit gelten neun Feiertage; ohne Bundesland nur diese', () => {
    expect(anzahl(2027, null)).toBe(9)
    for (const c of codes) expect(anzahl(2027, c)).toBeGreaterThanOrEqual(9)
  })
  it('NRW stimmt mit dem bisherigen Urlaubskonto überein (2020 bis 2040)', () => {
    for (let j = 2020; j <= 2040; j++) expect([...feiertageFuer(j, 'NW').keys()].sort()).toEqual([...feiertageNrw(j)].sort())
  })
  it('Zuordnung 2027 nach den Feiertagsgesetzen', () => {
    const h = (tag: string, wo: string[]) => { for (const c of codes) expect([tag, c, istFeiertag(tag, c)]).toEqual([tag, c, wo.includes(c)]) }
    h('2027-01-06', ['BW', 'BY', 'ST'])                                   // Heilige Drei Könige
    h('2027-03-08', ['BE', 'MV'])                                         // Frauentag
    h('2027-03-28', ['BB'])                                               // Ostersonntag
    h('2027-05-16', ['BB'])                                               // Pfingstsonntag
    h('2027-05-27', ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'])                 // Fronleichnam (Ostern + 60)
    h('2027-08-15', ['SL'])                                               // Mariä Himmelfahrt
    h('2027-09-20', ['TH'])                                               // Weltkindertag
    h('2027-10-31', ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH']) // Reformationstag
    h('2027-11-01', ['BW', 'BY', 'NW', 'RP', 'SL'])                       // Allerheiligen
    h('2027-11-17', ['SN'])                                               // Buß- und Bettag
  })
  it('bundesweite Tage gelten überall', () => {
    for (const t of ['2027-01-01', '2027-03-26', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-10-03', '2027-12-25', '2027-12-26']) for (const c of [...codes, null]) expect(istFeiertag(t, c)).toBe(true)
  })
  it('gewöhnliche Tage und ungültige Angaben sind keine Feiertage', () => {
    expect(istFeiertag('2027-01-04', 'NW')).toBe(false)
    expect(feiertagsName('kaputt', 'NW')).toBeNull()
    expect(feiertagsName('2027-12-25', null)).toBe('1. Weihnachtstag')
  })
})

describe('Feiertage: Bundesland erkennen', () => {
  it('Name, Kürzel und Schreibweisen', () => {
    expect(bundeslandCode('Nordrhein-Westfalen')).toBe('NW')
    expect(bundeslandCode(' nrw ')).toBe('NW')
    expect(bundeslandCode('NW')).toBe('NW')
    expect(bundeslandCode('Thueringen')).toBe('TH')
    expect(bundeslandCode('Baden-Württemberg')).toBe('BW')
    expect(bundeslandCode('Freistaat Bayern')).toBe('BY')
    expect(bundeslandCode('Freie Hansestadt Bremen')).toBe('HB')
    expect(bundeslandCode('Sachsen-Anhalt')).toBe('ST')
    expect(bundeslandCode('Sachsen')).toBe('SN')
  })
  it('jeder Name und jedes Kürzel aus der Liste wird erkannt', () => {
    for (const b of BUNDESLAENDER) { expect(bundeslandCode(b.name)).toBe(b.code); expect(bundeslandCode(b.code)).toBe(b.code); expect(bundeslandName(b.code)).toBe(b.name) }
  })
  it('Unbekanntes und Leeres → null', () => {
    for (const x of ['', '  ', 'Luxemburg', 'Vreden', null, undefined, 5]) expect(bundeslandCode(x)).toBeNull()
  })
})

describe('Bautagebuch: fehlende Werktage ohne Feiertage', () => {
  it('Neujahr fehlt nicht mehr', () => {
    const frei = (d: string) => istFeiertag(d, 'NW')
    expect(fehlendeWerktage(['2026-12-29', '2027-01-02'], undefined, frei)).toEqual(['2026-12-30', '2026-12-31'])
    expect(fehlendeWerktage(['2026-12-29', '2027-01-02'])).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
  })
  it('regionale Feiertage zählen nur im jeweiligen Land', () => {
    // Do 06.01.2028 (Heilige Drei Könige): in Bayern frei, in NRW ein Werktag
    expect(fehlendeWerktage(['2028-01-05', '2028-01-07'], undefined, (d) => istFeiertag(d, 'BY'))).toEqual([])
    expect(fehlendeWerktage(['2028-01-05', '2028-01-07'], undefined, (d) => istFeiertag(d, 'NW'))).toEqual(['2028-01-06'])
  })
})
