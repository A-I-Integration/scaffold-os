import { describe, it, expect } from 'vitest'
import { wertAbsagenAus, absageJahre, volumenKlasse, type AbsageZeile } from '@/lib/absage-auswertung'
import { verlaengertBis, pruefeVerlaengerung, nachfassAufgabe } from '@/lib/angebot-frist-aktion'

const nb = (text: string, am: string, p?: number) => ({ grund: 'sonstiges' as const, text, am, ...(p !== undefined ? { preisabstandProzent: p } : {}) })
const Z: AbsageZeile[] = [
  { kunde: 'A GmbH', angebotNetto: 5000, nichtBeauftragt: nb('Zu teuer', '2026-03-01', 8) },
  { kunde: 'A GmbH', angebotNetto: 60000, nichtBeauftragt: nb('Zu teuer', '2026-05-01', 4) },
  { kunde: 'B AG', angebotNetto: 0, nichtBeauftragt: nb('Kunde hat abgesagt', '2025-11-01') },
  { kunde: 'C KG', angebotNetto: 200000 },
  { kunde: '', angebotNetto: 12000, nichtBeauftragt: nb('Zu teuer', '2026-07-01') },
]

describe('Absagen auswerten', () => {
  it('zählt nur Anfragen mit Vermerk und gruppiert nach Grund, Kunde und Volumen', () => {
    const a = wertAbsagenAus(Z)
    expect(a.anzahl).toBe(4)
    expect(a.summeNetto).toBe(77000)
    expect(a.nachGrund[0]).toEqual({ schluessel: 'Zu teuer', anzahl: 3, summeNetto: 77000 })
    expect(a.nachKunde.find((g) => g.schluessel === 'A GmbH')?.anzahl).toBe(2)
    expect(a.nachKunde.some((g) => g.schluessel === 'ohne Kunde')).toBe(true)
    expect(a.nachVolumen.map((g) => g.schluessel)).toEqual(['ohne Angebotssumme', 'bis 10.000 €', '10.000 bis 50.000 €', '50.000 bis 100.000 €'])
  })
  it('wertet nach Ansprechpartner aus; ohne Eintrag „nicht angegeben“', () => {
    const z: AbsageZeile[] = [
      { kunde: 'A', ansprechpartner: 'Herr Bauer', angebotNetto: 1000, nichtBeauftragt: nb('Zu teuer', '2026-01-01') },
      { kunde: 'A', ansprechpartner: ' Herr Bauer ', angebotNetto: 2000, nichtBeauftragt: nb('Zu teuer', '2026-02-01') },
      { kunde: 'B', angebotNetto: 500, nichtBeauftragt: nb('Zu teuer', '2026-03-01') },
      { kunde: 'C', ansprechpartner: 'Frau Klein', angebotNetto: 9000 },
    ]
    const g = wertAbsagenAus(z).nachAnsprechpartner
    expect(g.find((x) => x.schluessel === 'Herr Bauer')).toMatchObject({ anzahl: 2, summeNetto: 3000 })
    expect(g.find((x) => x.schluessel === 'nicht angegeben')?.anzahl).toBe(1)
    expect(g.some((x) => x.schluessel === 'Frau Klein')).toBe(false)
  })
  it('filtert nach Jahr der Ablage und nennt die Jahre', () => {
    expect(absageJahre(Z)).toEqual(['2026', '2025'])
    expect(wertAbsagenAus(Z, '2025').anzahl).toBe(1)
    expect(wertAbsagenAus(Z, '2024').anzahl).toBe(0)
  })
  it('mittelt den Preisabstand nur über vorhandene Angaben', () => {
    const a = wertAbsagenAus(Z)
    expect(a.preisabstandMittel).toBe(6)
    expect(a.preisabstandAnzahl).toBe(2)
    expect(wertAbsagenAus(Z, '2025').preisabstandMittel).toBeNull()
  })
  it('ordnet Volumenklassen an den Grenzen richtig ein', () => {
    expect(volumenKlasse(10000)).toBe('bis 10.000 €')
    expect(volumenKlasse(10000.01)).toBe('10.000 bis 50.000 €')
    expect(volumenKlasse(100000.01)).toBe('über 100.000 €')
    expect(volumenKlasse(NaN)).toBe('ohne Angebotssumme')
  })
})

describe('Nach Fristablauf', () => {
  it('verlängert ab dem späteren von heute und altem Ende', () => {
    expect(verlaengertBis('2026-12-21', '2026-12-01', 14)).toBe('2027-01-04')
    expect(verlaengertBis('2026-12-21', '2026-12-30', 14)).toBe('2027-01-13')
    expect(verlaengertBis('2026-12-21', '', 30)).toBe('2027-01-20')
  })
  it('prüft die Verlängerung auf ganze Tage von 1 bis 365', () => {
    expect(pruefeVerlaengerung('14')).toEqual({ ok: true, tage: 14 })
    for (const v of ['0', '366', '1,5', '', 'x', undefined]) expect(pruefeVerlaengerung(v).ok).toBe(false)
  })
  it('legt die Nachfass-Aufgabe für heute an', () => {
    const a = nachfassAufgabe('Neubau Müller', '2026-12-10', '2026-12-21')
    expect(a.faellig).toBe('2026-12-21')
    expect(a.titel).toBe('Angebot nachfassen: Neubau Müller')
    expect(a.beschreibung).toContain('10.12.2026')
  })
})
