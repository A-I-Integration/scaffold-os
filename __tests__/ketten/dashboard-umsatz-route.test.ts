import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/auth', () => ({
  requireAuth: async () => ({ ok: true }), unauthorizedResponse: () => new Response('x', { status: 401 }),
  pruefeRolle: async () => ({ ok: true, role: 'admin', userId: 'u1' }),
}))
vi.mock('@/lib/cockpit-zugriff-server', () => ({ ladeCockpitFreigaben: async () => null }))

const heute = new Date().toISOString()
const projekt = (id: string, wert: number, phase: string | null) => ({ id, name: id, status: 'active', created_at: heute, updated_at: heute, total_value: wert, margin_percent: 20, data: {}, dispo_phase: phase })
const mitData = (id: string, wert: number, phase: string, data: object) => ({ ...projekt(id, wert, phase), data })
const zeilen = [mitData('angenommen', 2000, 'anfrage', { angebotsStatus: 'angenommen' }), projekt('mitRechnung', 300, 'angebot'), projekt('auftrag', 1000, 'beauftragt'), projekt('ohnePhase', 500, null), projekt('anfrage', 7000, 'anfrage'), projekt('angebot', 3000, 'angebot')]

const monat = (d: string) => `${new Date().getFullYear()}-${d}`
const bezahlt = [
  { id: 'r1', invoice_number: 'RE-1', customer_name: 'A', project_id: 'auftrag', invoice_date: monat('03-10'), net_amount: 1000, status: 'bezahlt', invoice_type: 'standard' },
  { id: 'r2', invoice_number: 'RE-2', customer_name: 'B', project_id: 'mitRechnung', invoice_date: monat('03-20'), net_amount: 250.5, status: 'bezahlt', invoice_type: 'schluss' },
  { id: 'r3', invoice_number: 'RE-3', customer_name: 'C', project_id: null, invoice_date: monat('05-02'), net_amount: 400, status: 'bezahlt', invoice_type: 'standard' },
]

beforeEach(() => {
  vi.stubGlobal('fetch', async (u: string) => ({ ok: true, json: async () => (String(u).includes('/projects?') ? zeilen : String(u).includes('status=eq.bezahlt') ? bezahlt : String(u).includes('/invoices?') ? [{ project_id: 'mitRechnung' }] : []) }))
})

describe('Dashboard: Umsatz nur aus Aufträgen', () => {
  it('Anfragen und Angebote zählen nicht; angenommene Angebote und Projekte mit Rechnung schon', async () => {
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    expect(j.stats.gewinnProjekte).toBe(4)
  })
  it('Umsatz pro Monat zählt nur bezahlte Rechnungen, nach Rechnungsmonat', async () => {
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    expect(j.charts.revenueByMonth).toEqual([{ month: monat('03'), revenue: 1251, count: 2 }, { month: monat('05'), revenue: 400, count: 1 }])
    expect(j.rechnungenByMonth[monat('03')].map((r: { nummer: string }) => r.nummer)).toEqual(['RE-1', 'RE-2'])
    expect(j.rechnungenByMonth[monat('03')][0].projekt).toBe('auftrag')
  })
  it('die Projektliste zeigt trotzdem alle Projekte und kennzeichnet Anfragen', async () => {
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    expect(j.recentProjects).toHaveLength(6)
    expect(j.recentProjects.filter((p: { art: string }) => p.art === 'Anfrage').map((p: { id: string }) => p.id).sort()).toEqual(['anfrage', 'angebot'])
    expect(j.recentProjects.find((p: { id: string }) => p.id === 'ohnePhase').art).toBe('Auftrag')
  })
  it('Gewinn und Kosten rechnen nur Aufträge mit bekannten Kosten; die anderen zählen nur im Umsatz', async () => {
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    // Aufträge mit Umsatz: auftrag 1000, ohnePhase 500, angenommen 2000, mitRechnung 300 – jeweils Marge 20 %
    expect(j.stats.gewinnProjekte).toBe(4)
    expect(j.stats.ohneKostenCount).toBe(0)
    expect(j.stats.totalEstimatedProfit).toBe(760)
  })
  it('Gesamtumsatz = Summe bezahlter Rechnungen, unabhängig von der Auftragsphase', async () => {
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    expect(j.stats.totalRevenue).toBe(1651)
    expect(j.stats.totalRevenue).toBe(j.charts.revenueByMonth.reduce((x: number, m: { revenue: number }) => x + m.revenue, 0))
  })
  it('Auftrag ohne Marge verfälscht den Gewinn nicht', async () => {
    zeilen.push({ ...projekt('ohneMarge', 65000, 'beauftragt'), margin_percent: 0 })
    const { GET } = await import('@/app/api/dashboard/stats/route')
    const j = await (await GET()).json()
    expect(j.stats.totalRevenue).toBe(1651)
    expect(j.stats.totalEstimatedProfit).toBe(760)
    expect(j.stats.ohneKostenCount).toBe(1)
    expect(j.charts.topProfitProjects.map((p: { id: string }) => p.id)).not.toContain('ohneMarge')
    zeilen.pop()
  })
})
