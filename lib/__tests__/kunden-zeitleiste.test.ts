import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { baueZeitleiste, filtereZeitleiste } from '../kunden-zeitleiste'

const projekte = [
  { id: 'p1', name: 'Haus A', adresse: 'Weg 1', created_at: '2026-01-10T08:00:00Z', data: { angebotAbgelaufenAm: '2026-03-01' } },
  { id: 'p2', name: 'Haus B', adresse: null, created_at: '2026-02-01T08:00:00Z', data: { nichtBeauftragt: { grund: 'sonstiges', grundText: 'Zu teuer', notiz: '', am: '2026-02-20' } } },
]
const rechnungen = [
  { id: 'r1', invoice_number: 'R-1', project_id: 'p1', status: 'bezahlt', invoice_date: '2026-04-01', gross_amount: 1190, invoice_type: 'standard' },
  { id: 'r2', invoice_number: 'G-1', project_id: 'p1', status: 'offen', invoice_date: '2026-04-10', gross_amount: -100, invoice_type: 'gutschrift' },
]
const mails = [
  { id: 'm1', project_id: 'p1', type: 'angebot', subject: 'Ihr Angebot', invoice_number: null, sent_at: '2026-01-20T10:00:00Z' },
  { id: 'm2', project_id: null, type: 'mahnung', subject: 'Mahnung R-1', invoice_number: 'R-1', sent_at: '2026-04-20T10:00:00Z' },
]
const zahlungen = [{ id: 'z1', invoice_id: 'r1', amount: 1190, payment_date: '2026-05-02', note: 'Überweisung' }]

describe('baueZeitleiste', () => {
  const z = baueZeitleiste(projekte, rechnungen, mails, zahlungen)
  it('sortiert neueste zuerst', () => {
    const zeiten = z.map((e) => e.zeit)
    expect(zeiten).toEqual([...zeiten].sort().reverse())
    expect(z[0].art).toBe('zahlung')
  })
  it('enthält alle Vorgangsarten', () => {
    const titel = z.map((e) => e.titel).join('|')
    expect(titel).toContain('Anfrage / Baustelle angelegt')
    expect(titel).toContain('Angebot versendet')
    expect(titel).toContain('Angebot als abgelaufen gekennzeichnet')
    expect(titel).toContain('Nicht beauftragt')
    expect(titel).toContain('Rechnung R-1')
    expect(titel).toContain('Gutschrift G-1')
    expect(titel).toContain('Mahnung versendet')
    expect(titel).toMatch(/Zahlung 1\.190,00 € zu R-1/)
  })
  it('ordnet Mahnung über die Rechnungsnummer der Baustelle zu', () => {
    expect(z.find((e) => e.titel === 'Mahnung versendet')?.baustelle).toBe('Haus A · Weg 1')
  })
  it('Grund „Sonstiges“ erscheint mit eigenem Text', () => {
    expect(z.find((e) => e.titel === 'Nicht beauftragt')?.detail).toBe('Zu teuer')
  })
  it('filtert nach Art und Baustelle', () => {
    expect(filtereZeitleiste(z, 'zahlung', '').length).toBe(1)
    expect(filtereZeitleiste(z, 'alle', 'Haus B').every((e) => e.baustelle === 'Haus B')).toBe(true)
  })
  it('ignoriert Einträge ohne gültiges Datum und läuft ohne Daten', () => {
    expect(baueZeitleiste([], [], [], [])).toEqual([])
    expect(baueZeitleiste([], [{ ...rechnungen[0], invoice_date: '' }], [], [])).toEqual([])
  })
})

describe('Einbindung in die Kundenakte', () => {
  const seite = readFileSync('app/kunden/[id]/page.tsx', 'utf8')
  it('Reiter „Zeitleiste“ vorhanden, bestehende Reiter bleiben', () => {
    expect(seite).toContain("zeitleiste: 'Zeitleiste'")
    expect(seite).toContain('<KundenZeitleiste')
    expect(seite).toContain("'mvermietung', 'emails', 'zeitleiste']")
    expect(seite).toContain("emails: 'E-Mails'")
  })
})
