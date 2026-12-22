import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { mietAbAusPositionen } from '@/lib/miet-ab'
import { generateAbPdf } from '@/lib/ab-pdf'
import { LEERE_VORLAGE } from '@/lib/belegvorlage-maker'
import { setzeAktivesLayout } from '@/lib/dokument-layout-pdf'
import { STANDARD_LAYOUT } from '@/lib/dokument-layout'
import type { VermietungPosition } from '@/lib/materialvermietung'

const pos = (p: Partial<VermietungPosition>): VermietungPosition => ({ kategorie: 'fremd', inventory_id: '', sku: '', bezeichnung: 'Fahrgerüst', einheit: 'Stk.', menge: 2, preismodell: 'woche', einzelpreis: 50, ...p })

describe('AB zur Materialvermietung', () => {
  it('Wochenmiete: Gesamtpreis für die vorgesehene Mietzeit, Satz und Dauer im Text', () => {
    // 2026-01-05 bis 2026-01-18 = 14 Tage = 2 Wochen; 2 Stück × 50 € × 2 Wochen = 200 €
    const m = mietAbAusPositionen([pos({})], '2026-01-05', '2026-01-18', 19)
    expect(m.positionen[0].gesamtpreisEur).toBe(200)
    expect(m.positionen[0].beschreibung).toContain('Miete je Woche, 2 Wochen')
    expect(m.nettoEur).toBe(200); expect(m.ustEur).toBe(38); expect(m.bruttoEur).toBe(238); expect(m.offen).toBe(0)
  })
  it('Ohne Mietende: Position bleibt offen (Eventual), zählt nicht in die Summe', () => {
    const m = mietAbAusPositionen([pos({}), pos({ bezeichnung: 'Pauschale', preismodell: 'pauschale', einzelpreis: 100, menge: 1 })], '2026-01-05', null, 19)
    expect(m.positionen[0].eventual).toBe(true)
    expect(m.nettoEur).toBe(100); expect(m.offen).toBe(1)
  })
  it('Listenanteil: Satz je Woche aus Listenpreis und Prozent', () => {
    const m = mietAbAusPositionen([pos({ preismodell: 'listenanteil', einzelpreis: 100, satz: 0.625, menge: 10 })], '2026-01-05', '2026-01-11', 19)
    expect(m.positionen[0].einzelpreisEur).toBe(0.625); expect(m.positionen[0].gesamtpreisEur).toBe(6.25)
  })
  it('Die AB-PDF bekommt mit mietbedingungen eine Seite mehr', () => {
    setzeAktivesLayout({ layout: { ...STANDARD_LAYOUT, mietbedingungen: { text: '1. Mietdauer\nText.' } }, logo: null, agbPdf: null } as never)
    const m = mietAbAusPositionen([pos({})], '2026-01-05', '2026-01-18', 19)
    const bau = (mb: boolean) => generateAbPdf({ abNummer: 'AB-1', bestellnummer: null, kundenNr: null, objekt: null, datum: '2026-12-22', kundenname: 'Test', ansprechpartner: null, kundenadresse: ['Weg 1'], positionen: m.positionen, nettoEur: m.nettoEur, ustSatz: 19, ustEur: m.ustEur, bruttoEur: m.bruttoEur, zahlungsziel: null, rechnungen: [], firma: {}, vorlage: LEERE_VORLAGE, mietbedingungen: mb })
    expect(bau(true).getNumberOfPages()).toBe(bau(false).getNumberOfPages() + 1)
    setzeAktivesLayout(null as never)
  })
  it('Oberfläche und Route: Knopf, Vorschau mit Versand, Nummer einmalig aus dem Nummernkreis', () => {
    const t = readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')
    expect(t).toContain('data-testid="vermietung-ab-pdf"'); expect(t).toContain('mietbedingungen: true'); expect(t).toContain("aktion: 'ab_nummer'")
    const r = readFileSync('app/api/materialvermietung/route.ts', 'utf8')
    expect(r).toContain("aktion === 'ab_nummer'"); expect(r).toContain("naechsteNummerServer('order_confirm')"); expect(r).toContain('if (v.ab_nummer)')
  })
})
