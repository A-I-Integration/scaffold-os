import { describe, it, expect } from 'vitest'
import { baueMakerKalkulation, baueMakerProjektDaten } from '../maker-angebot'
import type { BuildingParams } from '@/lib/calculations/cad-engine'
import type { MaterialItem } from '@/types/scaffold'

const m = (nr: string, q: number, p: number, kg: number): MaterialItem => ({ articleNumber: nr, name: nr, category: 'x', quantity: q, unit: 'Stk', unitPrice: p, totalPrice: q * p, weightKg: kg, riskLevel: 'low', aiRecommendation: '' } as MaterialItem)
const b = (h: number) => ({ lengthM: 10, widthM: 8, heightM: h, eavesHeightM: h } as BuildingParams)
const basis = { materials: [m('A', 10, 20, 10), m('B', 5, 40, 20)], flaecheM2: 100, aufbauStunden: 10, building: b(6), systemId: 's', systemName: 'System' }

describe('Gerüst-Maker: Kalkulation', () => {
  it('Standardwerte: Material 400, Lohn 650, Transport 250 (Mindestpauschale), Genehmigung 250 → Selbstkosten 1550, Preis = aufgerundet 1550/0,75', () => {
    const { ergebnis, sonstiges } = baueMakerKalkulation(basis)
    expect(ergebnis.totalMaterialCost).toBe(400)
    expect(ergebnis.laborCost).toBe(650)
    expect(ergebnis.transportCost).toBe(250)
    expect(sonstiges).toBe(250)
    expect(ergebnis.totalCost).toBe(1550)
    expect(ergebnis.suggestedPrice).toBe(Math.ceil(1550 / 0.75))
    expect(ergebnis.marginPercent).toBe(25)
  })
  it('über 12 m gilt die höhere Genehmigung; Einstellungen überschreiben die Standardwerte', () => {
    expect(baueMakerKalkulation({ ...basis, building: b(14) }).sonstiges).toBe(450)
    const k = baueMakerKalkulation({ ...basis, einstellungen: { calc_hourly_rate: 80, calc_permit_low: 100, calc_trip_flat: 30 } })
    expect(k.ergebnis.laborCost).toBe(800)
    expect(k.sonstiges).toBe(100)
    expect(k.ergebnis.tripCost).toBe(30)
  })
  it('ohne Materialpreise: Hinweis, Preis unvollständig', () => {
    const k = baueMakerKalkulation({ ...basis, materials: [m('A', 10, 0, 10)] })
    expect(k.ergebnis.warnings.some((w) => /Materialpreise/.test(w))).toBe(true)
  })
  it('Projektdaten: Kunde, Maße, Kalkulation; Pauschale nur wenn gesetzt', () => {
    const { ergebnis } = baueMakerKalkulation(basis)
    const d = baueMakerProjektDaten({ kundenName: 'Müller GmbH', adresse: 'Weg 1', land: '', building: b(6), systemId: 's', ergebnis, preisModus: 'ki', pauschale: '' }) as any
    expect(d.step1.name).toBe('Müller GmbH'); expect(d.step1.land).toBe('Deutschland'); expect(d.step2.hoehe).toBe('6'); expect(d.preisModus).toBeUndefined()
    const p = baueMakerProjektDaten({ kundenName: 'X', adresse: '', land: 'Deutschland', building: b(6), systemId: 's', ergebnis, preisModus: 'pauschale', pauschale: '2500' }) as any
    expect(p.preisModus).toBe('pauschale'); expect(p.pauschale).toBe('2500')
  })
})
