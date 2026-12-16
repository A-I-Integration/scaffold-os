import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const src = readFileSync(join(__dirname, '..', 'BuildingForm.tsx'), 'utf8')

describe('BuildingForm: Abwicklung und technisch längste Abwicklung für Flächenmodelle', () => {
  it('GLB (alle drei Wege) und OBJ/STL stoßen die Abwicklung aus den Dreiecken an', () => {
    expect(src.split("rechneAbwicklungAusDreiecken(r.dreiecke, 'y', 'm')").length - 1).toBe(3)
    expect(src).toContain('rechneAbwicklungAusDreiecken(dreiecke, obenAbw')
    expect(src).toContain('punkteAusDreiecken(dreiecke, oben)')
  })
  it('Kennzahlen-Block zeigt Breite, Höhe, Gesamtabwicklung und größte zusammenhängende Gerüstfläche', () => {
    expect(src).toContain("data-testid='abwicklung-kennzahlen'")
    expect(src).toContain('Technisch längste Abwicklung')
    for (const t of ['In der Breite:', 'In der Höhe:', 'Gesamte Abwicklung aller gewählten Wände', 'Größte zusammenhängende Gerüstfläche']) expect(src).toContain(t)
    expect(src).toContain('geruestLaengeM(kz.laengsterZug, abst)')
    expect(src).toContain('Abwicklung aus dem Modell')
    expect(src).not.toContain('Abwicklung aus dem Scan<')
  })
})
