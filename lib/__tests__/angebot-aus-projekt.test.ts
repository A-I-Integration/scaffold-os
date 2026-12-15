import { describe, it, expect } from 'vitest'
import { angebotStandAusProjekt, angebotDateiname, angebotVorschau } from '@/lib/angebot-aus-projekt'
import { berechneAngebot, eingabeAusProjektData } from '@/lib/schlussrechnung'

// Der Angebotsstand im Projekt-Cockpit rechnet mit derselben Rechnung wie Schritt 6, Rechnung und Auftragsstand.
const ki = { totalAreaM2: 120, suggestedPrice: 18076, materialList: [] }
const daten = { step1: { name: 'Merola', adresse: 'Bänkstegge 14', ansprechpartnerEmail: ' info@beispiel.de ', dauer: '2' }, step4: { kranErforderlich: true }, kiResult: ki, preisModus: 'ki', angebotAnpassungen: { miete: { aktiv: true, wochen: '2', preisProWoche: '100' } }, angebotsStatus: 'versendet' }

describe('Angebot aus dem gespeicherten Projekt', () => {
  it('Wert, Status, Preisbasis, Fläche, Miete und Kunden-Mail aus den Projektdaten', () => {
    const s = angebotStandAusProjekt(daten, 850)
    expect(s.berechnet).toBe(true)
    expect(s.status).toBe('versendet')
    expect(s.preisModus).toBe('ki')
    expect(s.flaecheM2).toBe(120)
    expect(s.mitMiete).toBe(true)
    expect(s.kundenEmail).toBe('info@beispiel.de')
    // 18.076 + Miete 200 + Kran 2 × 850
    expect(s.netto).toBe(18076 + 200 + 1700)
    expect(s.netto).toBe(Math.round(berechneAngebot(eingabeAusProjektData(daten, 850)).endpreis * 100) / 100)
    expect(s.pdf.ang.kranTage).toBe(2)
    expect(s.pdf.s1.name).toBe('Merola')
  })
  it('ohne gespeicherte Anpassungen bekommt das PDF alle Teile mit Vorgaben (sonst „reading aktiv“)', () => {
    const a = angebotStandAusProjekt({ kiResult: ki }).pdf.anpassungen as Record<string, { aktiv?: boolean }>
    for (const k of ['miete', 'nachtrag', 'statik', 'rabatt', 'fahrt']) expect(a[k].aktiv).toBe(false)
    expect(a.zulagen).toEqual([]); expect(a.zusatz).toEqual([]); expect(a.skonto).toBe(false)
    // gespeicherte Werte bleiben erhalten
    const b = angebotStandAusProjekt({ kiResult: ki, angebotAnpassungen: { skonto: true, miete: { aktiv: true, wochen: '3' } } }).pdf.anpassungen as Record<string, unknown>
    expect(b.skonto).toBe(true); expect(b.miete).toMatchObject({ aktiv: true, wochen: '3', preisProWoche: '' })
  })
  it('ohne Berechnung: nicht berechnet, Wert 0, Status erstellt', () => {
    const s = angebotStandAusProjekt({ step1: { name: 'X' } })
    expect(s).toMatchObject({ berechnet: false, netto: 0, status: 'erstellt', mitMiete: false, kundenEmail: '' })
  })
  it('Festpreis je m² und Pauschale wie in Schritt 6', () => {
    expect(angebotStandAusProjekt({ kiResult: ki, preisModus: 'festpreis', festpreisProM2: '8,50' }).netto).toBe(1020)
    expect(angebotStandAusProjekt({ kiResult: ki, preisModus: 'pauschale', pauschale: '2.500,00' }).netto).toBe(2500)
  })
  it('unbekannter Status und beschädigte Daten führen nie zu einem Fehler', () => {
    expect(angebotStandAusProjekt({ kiResult: ki, angebotsStatus: 'irgendwas' }).status).toBe('erstellt')
    expect(angebotStandAusProjekt('kaputt').berechnet).toBe(false)
    expect(angebotStandAusProjekt(null).netto).toBe(0)
  })
  it('Mietregel wird wie in Schritt 6 angewendet: Wochen und Preis je Woche aus Satz, enthaltener und geplanter Standzeit', () => {
    const s = angebotStandAusProjekt({ kiResult: ki, angebotAnpassungen: { miete: { aktiv: true, inklWochen: '4', satz: '0,5', basis: 'm2woche', standzeit: '10' } } })
    const m = s.pdf.anpassungen.miete as Record<string, unknown>
    expect(m.wochen).toBe('6')
    expect(m.preisProWoche).toBe('60') // 0,5 € × 120 m²
    expect(s.netto).toBe(18076 + 6 * 60)
    expect(s.mitMiete).toBe(true)
  })
  it('Vorschau rechnet mit geänderter Preisbasis und Mietregel, ohne die Daten zu ändern', () => {
    const daten = { kiResult: ki, preisModus: 'ki' }
    const v = angebotVorschau(daten, { preisModus: 'festpreis', festpreisProM2: '10', miete: { aktiv: true, inklWochen: '2', satz: '100', basis: 'woche', standzeit: '5' } })
    expect(v).toEqual({ netto: 1200 + 300, mieteBetrag: 300, mieteWochen: 3, mietePreisProWoche: '100' })
    expect(daten).toEqual({ kiResult: ki, preisModus: 'ki' })
    expect(angebotVorschau(daten, { preisModus: 'pauschale', pauschale: '999' }).netto).toBe(999)
  })
  it('Dateiname wie in Schritt 6', () => {
    expect(angebotDateiname('Müller Bau GmbH', new Date('2026-12-14T12:00:00Z'))).toBe('Angebot_Müller_Bau_GmbH_2026-12-14.pdf')
    expect(angebotDateiname('', new Date('2026-12-14T12:00:00Z'))).toBe('Angebot_Projekt_2026-12-14.pdf')
  })
})
