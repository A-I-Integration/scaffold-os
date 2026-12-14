import { describe, it, expect } from 'vitest'
import { baueKopieData } from '@/lib/angebot-kopie'

const quelle = {
  step1: { name: 'Firma A', adresse: 'Hauptstr. 5', customerId: 'k1', gewerke: ['fassade'], lastklasse: 3, ansprechpartnerName: 'Herr A', projektbeginn: '2026-01-05' },
  step2: { hoehe: 12 }, step6: { preis: 100 },
  kiResult: { totalAreaM2: 250 }, angebotAnpassungen: { zulagen: [{ einzelpreis: 2 }] }, preisModus: 'm2',
  angebotsStatus: 'angenommen', angebotNr: 'A-1', zwischenaufmasse: [{ x: 1 }], nachtraege: [1], vorhaltung: { v: 1 }, entwurf: false,
}
const ziel = { step1: { name: 'Firma B', adresse: 'Hauptstraße 5', customerId: 'k2', ansprechpartnerName: '' }, entwurf: true }

describe('Angebot kopieren', () => {
  it('übernimmt Aufmaß, KI-Ergebnis, Anpassungen und Preise', () => {
    const { data } = baueKopieData(quelle, ziel)
    expect(data.step2).toEqual({ hoehe: 12 }); expect(data.step6).toEqual({ preis: 100 })
    expect(data.kiResult).toEqual({ totalAreaM2: 250 }); expect(data.preisModus).toBe('m2')
    expect(data.angebotAnpassungen).toEqual({ zulagen: [{ einzelpreis: 2 }] })
  })
  it('Kunde, Adresse und Ansprechpartner bleiben die des neuen Projekts, Inhalt von step1 kommt von der Quelle', () => {
    const s1 = baueKopieData(quelle, ziel).data.step1 as Record<string, unknown>
    expect(s1.name).toBe('Firma B'); expect(s1.customerId).toBe('k2'); expect(s1.adresse).toBe('Hauptstraße 5')
    expect(s1.ansprechpartnerName).toBe(''); expect(s1.projektbeginn).toBeUndefined()
    expect(s1.gewerke).toEqual(['fassade']); expect(s1.lastklasse).toBe(3)
  })
  it('Status, Nummern, Nachträge, Zwischenaufmaße und Vorhaltung werden nicht kopiert, Entwurfsmarke bleibt', () => {
    const { data } = baueKopieData(quelle, ziel)
    for (const k of ['angebotsStatus', 'angebotNr', 'zwischenaufmasse', 'nachtraege', 'vorhaltung']) expect(data[k]).toBeUndefined()
    expect(data.entwurf).toBe(true)
  })
  it('Zeitstempel und Erinnerungen des Verlaufs werden nicht kopiert', () => {
    const { data } = baueKopieData({ ...quelle, angebotAngenommenAm: '2026-01-01', mietErinnerungen: [1], rechnungen: [2], pauschale: 5 }, ziel)
    expect(data.angebotAngenommenAm).toBeUndefined(); expect(data.mietErinnerungen).toBeUndefined(); expect(data.rechnungen).toBeUndefined()
    expect(data.pauschale).toBe(5)
  })
  it('Kopie ist unabhängig vom Original', () => {
    const { data } = baueKopieData(quelle, ziel)
    ;(data.kiResult as { totalAreaM2: number }).totalAreaM2 = 1
    expect(quelle.kiResult.totalAreaM2).toBe(250)
  })
})
