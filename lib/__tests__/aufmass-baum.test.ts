import { describe, it, expect } from 'vitest'
import { baueAufmassBaum, baumSummen } from '../aufmass-baum'

const re = (o: Record<string, unknown>) => ({ id: 'r' + Math.random(), invoice_number: 'RE-1', status: 'offen', invoice_date: '2026-05-05', net_amount: 0, gross_amount: 0, ...o }) as never

describe('Aufmaß-Baum der Kundenakte', () => {
  const projekte = [
    { id: 'a', name: 'Ahaus Bau', adresse: 'Markt 5', data: { step1: { name: 'Ahaus Bau', adresse: 'Markt 5', baustelle: 'Nordseite', gewerke: ['Maler'] }, preisModus: 'pauschale', pauschale: 10000 } },
    { id: 'b', name: 'Ahaus Bau', adresse: 'Markt 6', status: 'entwurf', data: { entwurf: true } },
  ]
  const rechnungen = [
    re({ id: 'r2', invoice_number: 'RE-2', project_id: 'a', invoice_type: 'abschlag', invoice_date: '2026-06-01', net_amount: 3000, gross_amount: 3570 }),
    re({ id: 'r1', invoice_number: 'RE-1', project_id: 'a', invoice_type: 'abschlag', invoice_date: '2026-05-05', net_amount: 2000, gross_amount: 2380, status: 'bezahlt', paid_amount: 2380 }),
    re({ id: 'r3', invoice_number: 'RE-3', project_id: 'a', invoice_date: '2026-06-02', net_amount: 999, gross_amount: 1188.81, status: 'storniert' }),
    re({ id: 'rx', invoice_number: 'RE-9', project_id: 'anderes', net_amount: 500, gross_amount: 595 }),
  ]
  const baum = baueAufmassBaum(projekte, rechnungen, 850, '2026-06-10')

  it('eine Zeile je Baustelle, Titel mit Bezeichnung der Baustelle', () => {
    expect(baum.map((k) => k.projektId)).toEqual(['a', 'b'])
    expect(baum[0].titel).toBe('Ahaus Bau – Nordseite')
    expect(baum[1].entwurf).toBe(true)
  })
  it('Abrechnungsstand aus der vorhandenen Auftragsstand-Logik; storniert zählt nicht', () => {
    const a = baum[0]
    expect(a.hatAngebot).toBe(true)
    expect(a.auftragswert).toBe(10000)
    expect(a.abgerechnet).toBe(5000)
    expect(a.restZuAbrechnen).toBe(5000)
    expect(a.prozentAbgerechnet).toBe(50)
    expect(a.offenBrutto).toBe(3570)
  })
  it('Rechnungen der Baustelle nach Datum, fremde Rechnungen bleiben draußen', () => {
    expect(baum[0].rechnungen.map((r) => r.nummer)).toEqual(['RE-1', 'RE-2', 'RE-3'])
    expect(baum[0].rechnungen[2].storniert).toBe(true)
    expect(baum[0].rechnungen[0].art).toBe('Teilrechnung (Abschlag)')
    expect(baum[1].rechnungen).toEqual([])
  })
  it('Baustelle ohne Angebot: kein Auftragswert, nichts erfunden', () => {
    expect(baum[1].hatAngebot).toBe(false)
    expect(baum[1].auftragswert).toBe(0)
  })
  it('Summen über alle Baustellen', () => {
    expect(baumSummen(baum)).toEqual({ auftragswert: 10000, abgerechnet: 5000, restZuAbrechnen: 5000, offenBrutto: 3570 })
  })
})
