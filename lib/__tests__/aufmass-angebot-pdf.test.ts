import { describe, it, expect } from 'vitest'
import { writeFileSync } from 'fs'
import { AUFMASS } from './aufmass-beispiel'
import { angebot, normalisiereStand, positionsEinheit, type Aufmass } from '../aufmass-kern'
import { angebotPdfZeilen, erzeugeAufmassAngebotPdf } from '../aufmass-angebot-pdf'

// LV-Mengen und Preise frei gewählt; 12.2.x nur mit Einheitspreis (ohne LV-Menge), 2.1.1 mit beidem
const werte: Record<string, [number, number?]> = { p111: [6.5, 2500], p112: [0.12, 100000], p1519: [18, 250], p1520: [0.6, 8500], p12210: [4.2], p12211: [0.05], p211: [975, 3] }
const A: Aufmass = { ...AUFMASS, positionen: [...AUFMASS.positionen.map((x) => (werte[x.id] ? { ...x, einheitspreis: werte[x.id][0], lvMenge: werte[x.id][1] } : x)), { id: 't2', oz: '2', art: 'titel', kurztext: 'Tagessatz' }, { id: 't12', oz: '12', art: 'titel', kurztext: 'Zusätzliche Leistungen' }, { id: 'pX', oz: '12.3', art: 'leistung', kurztext: 'Ohne Preis', einheit: 'St' }] }
const KOPF = { firma: { company_name: 'Muster Gerüstbau GmbH', street: 'Musterstraße 1', zip: '12345', city: 'Musterstadt' }, empfaenger: ['Beispiel Bau GmbH', 'Beispielweg 10', '54321 Beispielort'], bauvorhaben: 'Sanierung und Erweiterung Schulgebäude', angebotNr: 'AN-2026-0042', datum: '2026-12-07' }

describe('Angebot aus dem Leistungsverzeichnis', () => {
  const an = angebot(A)
  const z = (oz: string) => an.zeilen.find((x) => x.oz === oz)!
  it('Gesamtpreis = LV-Menge × Einheitspreis; Summe nur aus Positionen mit Menge und Preis', () => {
    expect(z('1.1.1')).toMatchObject({ menge: 2500, einheit: 'm²', einheitspreis: 6.5, gesamt: 16250 })
    expect(z('1.1.2')).toMatchObject({ menge: 100000, einheit: 'm²Wo', gesamt: 12000 })
    expect(z('2.1.1')).toMatchObject({ einheit: 'Stk.', gesamt: 2925 })
    expect(an.netto).toBe(16250 + 12000 + 4500 + 5100 + 2925)
  })
  it('ohne LV-Menge: Einheitspreis-Position ohne Gesamtpreis; ohne Preis: genannt, nie 0 Euro', () => {
    expect(z('12.2.10')).toMatchObject({ menge: null, einheitspreis: 4.2, gesamt: null })
    expect(an.nurEinheitspreis).toEqual(['12.2.10', '12.2.11'])
    expect(z('12.3')).toMatchObject({ einheitspreis: null, gesamt: null })
    expect(an.ohnePreis).toEqual(['12.3'])
  })
  it('Einheit der Vorhaltung folgt der Leistung; die LV-Menge übersteht das Speichern', () => {
    expect(positionsEinheit(A, A.positionen.find((p) => p.id === 'p12211')!)).toBe('mWo')
    expect(positionsEinheit(A, A.positionen.find((p) => p.id === 't1')!)).toBe('')
    const n = normalisiereStand({ aufmass: A, angebotNr: ' AN-7 ' })
    expect(n.angebotNr).toBe('AN-7')
    expect(n.aufmass.positionen.find((p) => p.id === 'p111')).toMatchObject({ lvMenge: 2500, einheitspreis: 6.5 })
    expect(n.aufmass.positionen.find((p) => p.id === 'p12210')?.lvMenge).toBeUndefined()
    expect(angebot(n.aufmass).netto).toBe(an.netto)
  })
  it('das Angebot hängt nicht vom Aufmaß ab: ohne Maßzeilen dieselbe Summe', () => {
    expect(angebot({ ...A, zeilen: [], ereignisse: [], bereiche: [] }).netto).toBe(an.netto)
  })
})

describe('Angebot als PDF', () => {
  const zeilen = angebotPdfZeilen(angebot(A))
  it('Titel, Positionen mit Langtext und Zwischensumme je Titel der obersten Ebene', () => {
    expect(zeilen[0]).toEqual({ art: 'titel', oz: '1', text: 'Allgemeines' })
    expect(zeilen[1]).toEqual({ art: 'position', oz: '1.1.1', kurztext: 'Fassadengerüst', menge: '2.500,000', einheit: 'm²', ep: '6,50', gp: '16.250,00' })
    expect(zeilen[2]).toMatchObject({ art: 'langtext' })
    expect(zeilen.filter((x) => x.art === 'zwischensumme')).toEqual([
      { art: 'zwischensumme', text: 'Summe 1 Allgemeines', betrag: '37.850,00' },
      { art: 'zwischensumme', text: 'Summe 2 Tagessatz', betrag: '2.925,00' },
    ]) // Titel 12 hat nur Einheitspreis-Positionen: keine Zwischensumme 0,00
  })
  it('Einheitspreis-Position trägt den Vermerk „nur EP“, Position ohne Preis bleibt leer', () => {
    expect(zeilen.find((x) => x.art === 'position' && x.oz === '12.2.10')).toMatchObject({ menge: '', ep: '4,20', gp: 'nur EP' })
    expect(zeilen.find((x) => x.art === 'position' && x.oz === '12.3')).toMatchObject({ ep: '', gp: '' })
  })
  it('entsteht im Hochformat, auch ohne Briefpapier und mit leerem Leistungsverzeichnis', () => {
    const doc = erzeugeAufmassAngebotPdf(angebot(A), KOPF)
    expect(doc.internal.pageSize.getHeight()).toBeGreaterThan(doc.internal.pageSize.getWidth())
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(5000)
    if (process.env.MUSTER_PDF) writeFileSync(process.env.MUSTER_PDF, Buffer.from(doc.output('arraybuffer')))
    expect(erzeugeAufmassAngebotPdf(angebot({ bereiche: [], ereignisse: [], positionen: [], zeilen: [] }), { ...KOPF, firma: null, empfaenger: [] }).getNumberOfPages()).toBe(1)
  })
  it('viele Positionen brechen auf Folgeseiten um', () => {
    const viele: Aufmass = { ...A, positionen: [...A.positionen, ...Array.from({ length: 90 }, (_, i) => ({ id: `v${i}`, oz: `20.${i + 1}`, art: 'leistung' as const, kurztext: `Zusatzleistung ${i + 1}`, langtext: 'Beschreibung der Leistung über zwei Zeilen hinweg, damit der Umbruch geprüft wird.', einheit: 'St', einheitspreis: 10, lvMenge: 2 }))] }
    const an = angebot(viele)
    expect(an.netto).toBe(angebot(A).netto + 90 * 20)
    expect(erzeugeAufmassAngebotPdf(an, KOPF).getNumberOfPages()).toBeGreaterThan(2)
  })
})
