import { describe, it, expect } from 'vitest'
import { darfZahlenSehen, ohneZahlen } from '@/lib/dashboard-zahlen'

describe('Wer sieht die Geschäftszahlen auf der Übersicht?', () => {
  const chefin = 'u-chefin', mutter = 'u-mutter', dispo = 'u-dispo'
  it('noch niemand freigeschaltet: Admins wie bisher, Disposition nicht', () => {
    for (const frei of [new Set<string>(), null]) {
      expect(darfZahlenSehen('admin', chefin, frei)).toBe(true)
      expect(darfZahlenSehen('disponent', dispo, frei)).toBe(false)
    }
  })
  it('mit Freigaben sehen nur Freigeschaltete die Zahlen – auch ein Admin ohne Freigabe nicht', () => {
    const frei = new Set([chefin])
    expect(darfZahlenSehen('admin', chefin, frei)).toBe(true)
    expect(darfZahlenSehen('admin', mutter, frei)).toBe(false)
    expect(darfZahlenSehen('disponent', dispo, frei)).toBe(false)
    expect(darfZahlenSehen('disponent', dispo, new Set([chefin, dispo]))).toBe(true)
  })
  it('andere Rollen nie, auch nicht mit Freigabe', () => {
    expect(darfZahlenSehen('bauleiter', 'b', new Set(['b']))).toBe(false)
    expect(darfZahlenSehen('mitarbeiter', 'm', null)).toBe(false)
  })
})

describe('Übersicht ohne Geschäftszahlen', () => {
  const voll = {
    success: true,
    debug: { withValue: 3 },
    stats: { activeProjectsCount: 4, toursToday: 2, avgMargin: 22.5, totalRevenue: 180000, totalEstimatedCosts: 140000, totalEstimatedProfit: 40000, inventoryValue: 95000, withValueCount: 3, criticalStockCount: 1 },
    charts: { revenueByMonth: [{ month: '2026-11', revenue: 90000, count: 2 }], marginDistribution: { '<15%': 1 }, topProfitProjects: [{ id: 'p', name: 'A', revenue: 1, profit: 1, margin: 1 }] },
    projectsByMonth: { '2026-11': [{ id: 'p', name: 'A', customer: 'K', status: 'active', value: 90000, margin: 25, profit: 22500, created_at: 'x' }] },
    recentProjects: [{ id: 'p', name: 'A', customer: 'K', margin: 25, value: 90000, status: 'active', daysSinceUpdate: 1 }],
    alerts: [{ title: '1 Artikel kritisch' }, { title: 'Ø Marge nur 12.0%' }],
  }
  const o = ohneZahlen(voll)
  it('Beträge sind weg, Betriebliches bleibt', () => {
    expect(o.zahlenGesperrt).toBe(true)
    expect(o.stats).toEqual({ activeProjectsCount: 4, toursToday: 2, avgMargin: 0, totalRevenue: 0, totalEstimatedCosts: 0, totalEstimatedProfit: 0, inventoryValue: 0, withValueCount: 0, criticalStockCount: 1 })
    expect(o.charts).toEqual({ revenueByMonth: [], marginDistribution: {}, topProfitProjects: [] })
    expect(o.recentProjects).toEqual([{ id: 'p', name: 'A', customer: 'K', margin: 0, value: 0, status: 'active', daysSinceUpdate: 1 }])
    expect(o.projectsByMonth['2026-11'][0]).toMatchObject({ name: 'A', status: 'active', value: 0, margin: 0, profit: 0 })
    expect(o.alerts).toEqual([{ title: '1 Artikel kritisch' }])
  })
  it('in der ganzen Antwort steht kein Betrag mehr', () => {
    const text = JSON.stringify(o)
    for (const zahl of ['180000', '140000', '40000', '95000', '90000', '22500', '22.5', '12.0']) expect(text).not.toContain(zahl)
    expect('debug' in o).toBe(false)
  })
  it('das Original bleibt unverändert', () => { expect(voll.stats.totalRevenue).toBe(180000) })
})
