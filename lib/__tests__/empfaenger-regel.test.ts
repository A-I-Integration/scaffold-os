import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { empfaengerFuer } from '@/lib/kunden-zustaendigkeit'

const kunde = { email: 'info@kunde.de', rechnungs_email: 'buchhaltung@kunde.de' }
const bauleiter = { id: '1', name: 'Bauleiter', email: 'bau@kunde.de', is_primary: false, zustaendig_fuer: ['baustelle'] }
const buchhaltung = { id: '2', name: 'Buchhaltung', email: 'buch@kunde.de', is_primary: false, zustaendig_fuer: ['rechnung', 'mahnung'] }
const chef = { id: '3', name: 'Chef', email: 'chef@kunde.de', is_primary: true, zustaendig_fuer: [] }

describe('Empfänger-Regel', () => {
  it('Zuständiger für die Vorgangsart gewinnt', () => {
    expect(empfaengerFuer('rechnung', [bauleiter, buchhaltung, chef], kunde)).toEqual({ email: 'buch@kunde.de', grund: 'zustaendig' })
    expect(empfaengerFuer('mahnung', [buchhaltung], kunde)?.email).toBe('buch@kunde.de')
  })
  it('ohne Zuständigen: Rechnung und Mahnung nehmen die Rechnungs-E-Mail', () => {
    expect(empfaengerFuer('rechnung', [bauleiter, chef], kunde)).toEqual({ email: 'buchhaltung@kunde.de', grund: 'rechnungsmail' })
    expect(empfaengerFuer('mahnung', [], kunde)?.grund).toBe('rechnungsmail')
  })
  it('Auftrag nimmt keine Rechnungs-E-Mail, sondern die allgemeine', () => {
    expect(empfaengerFuer('auftrag', [chef], kunde)).toEqual({ email: 'info@kunde.de', grund: 'kunde' })
  })
  it('ohne Rechnungs-E-Mail gilt die allgemeine E-Mail', () => {
    expect(empfaengerFuer('rechnung', [], { email: 'info@kunde.de' })?.email).toBe('info@kunde.de')
  })
  it('hat der Kunde keine E-Mail, hilft der Hauptansprechpartner', () => {
    expect(empfaengerFuer('rechnung', [chef], {})).toEqual({ email: 'chef@kunde.de', grund: 'haupt' })
  })
  it('Zuständiger ohne E-Mail wird übersprungen; nichts vorhanden → null', () => {
    expect(empfaengerFuer('rechnung', [{ ...buchhaltung, email: '' }], kunde)?.grund).toBe('rechnungsmail')
    expect(empfaengerFuer('rechnung', [], null)).toBeNull()
    expect(empfaengerFuer('rechnung', [], { email: 'kaputt' })).toBeNull()
  })
})

describe('Empfänger-Regel: alle Versandstellen benutzen sie', () => {
  const lies = (p: string) => readFileSync(p, 'utf8')
  it('Rechnungsübersicht, Rechnungsseite und Vermietung laden den Vorschlag zentral', () => {
    for (const p of ['components/rechnungen/RechnungenInhalt.tsx', 'app/rechnungen/[id]/page.tsx', 'components/kunden/MaterialvermietungTab.tsx']) expect(lies(p)).toContain("ladeEmpfaengerVorschlag(")
  })
  it('Rechnungsübersicht: Baustellen-Ansprechpartner bleibt vorn', () => {
    const s = lies('components/rechnungen/RechnungenInhalt.tsx')
    expect(s.indexOf('step1Email')).toBeLessThan(s.indexOf("ladeEmpfaengerVorschlag(inv.customer_id"))
  })
  it('Auftragsbestätigung und Mahnung benutzen die Regel', () => {
    expect(lies('components/aufmaß/AngebotBlock.tsx')).toContain("empfaengerFuer('auftrag'")
    expect(lies('lib/mahnung-versand.ts')).toContain("empfaengerFuer('mahnung'")
  })
})
