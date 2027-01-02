import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { bewertePdfVersand, pdfErlaubt, erechnungSpalteFehlt, zustimmungSpalteFehlt, zustimmungDatumPruefen, grenzeAusWert, heuteBerlin } from '../e-rechnung-pflicht'
import { bewertePdfVersandFuerRechnung, ladeZahlungshinweise } from '../e-rechnung-pflicht-server'

const basis = { kundentyp: 'gewerblich', land: 'Deutschland', stichtag: '2027-03-10', heute: '2027-03-12' }

describe('E-Rechnung: darf „Nur PDF“ raus? (reine Regel)', () => {
  it('Privatkunden: immer frei', () => {
    expect(bewertePdfVersand({ ...basis, kundentyp: 'privat', ueberGrenze: true, heute: '2028-05-01' }).fall).toBe('frei')
  })
  it('Kunde im Ausland: frei', () => {
    expect(bewertePdfVersand({ ...basis, land: 'Luxemburg', ueberGrenze: true }).fall).toBe('frei')
  })
  it('leeres Land gilt als Inland', () => {
    expect(bewertePdfVersand({ ...basis, land: '', ueberGrenze: true }).fall).toBe('verboten')
    expect(bewertePdfVersand({ ...basis, land: null, ueberGrenze: true }).fall).toBe('verboten')
  })
  it('2027, über 800.000 €: gesperrt', () => {
    expect(bewertePdfVersand({ ...basis, ueberGrenze: true }).fall).toBe('verboten')
  })
  it('2027, bis 800.000 €: nur mit Zustimmung des Kunden', () => {
    const e = bewertePdfVersand({ ...basis, ueberGrenze: false })
    expect(e.fall).toBe('zustimmung')
    expect(e.text).toMatch(/31\.12\.2027/)
  })
  it('2027, nicht festgelegt: gesperrt (unbekannt), Text nennt die Einstellung', () => {
    for (const v of [null, undefined]) {
      const e = bewertePdfVersand({ ...basis, ueberGrenze: v })
      expect(e.fall).toBe('unbekannt')
      expect(e.text).toMatch(/Einstellungen/)
    }
  })
  it('ab 1.1.2028: für alle gesperrt, egal welche Angabe', () => {
    for (const v of [true, false, null]) expect(bewertePdfVersand({ ...basis, heute: '2028-01-01', stichtag: '2028-01-01', ueberGrenze: v }).fall).toBe('verboten')
  })
  it('2026: nur mit Zustimmung (Übergang), unabhängig vom Umsatz', () => {
    for (const v of [true, false, null]) expect(bewertePdfVersand({ ...basis, heute: '2026-12-31', stichtag: '2026-12-01', ueberGrenze: v }).fall).toBe('zustimmung')
  })
  it('Leistung 2026, Versand 2027: gesperrt (Übergang 2025/2026 ist abgelaufen)', () => {
    expect(bewertePdfVersand({ ...basis, stichtag: '2026-12-15', heute: '2027-01-05', ueberGrenze: false }).fall).toBe('verboten')
  })
  it('ohne Stichtag gilt der Versandtag; ungültiges Datum wird ignoriert', () => {
    expect(bewertePdfVersand({ ...basis, stichtag: null, ueberGrenze: false }).fall).toBe('zustimmung')
    expect(bewertePdfVersand({ ...basis, stichtag: 'kaputt', ueberGrenze: false }).fall).toBe('zustimmung')
  })
  it('Uhrzeit im Datum stört nicht', () => {
    expect(bewertePdfVersand({ ...basis, stichtag: '2027-03-10T00:00:00+00:00', ueberGrenze: false }).fall).toBe('zustimmung')
  })
  it('pdfErlaubt: Zustimmung zählt nur beim Fall „zustimmung“', () => {
    expect(pdfErlaubt({ fall: 'frei', text: '' }, false)).toBe(true)
    expect(pdfErlaubt({ fall: 'zustimmung', text: '' }, false)).toBe(false)
    expect(pdfErlaubt({ fall: 'zustimmung', text: '' }, true)).toBe(true)
    expect(pdfErlaubt({ fall: 'verboten', text: '' }, true)).toBe(false)
    expect(pdfErlaubt({ fall: 'unbekannt', text: '' }, true)).toBe(false)
  })
  it('Hilfsfunktionen', () => {
    expect(grenzeAusWert(true)).toBe(true)
    expect(grenzeAusWert(false)).toBe(false)
    expect(grenzeAusWert(null)).toBeNull()
    expect(grenzeAusWert('ja')).toBeNull()
    expect(erechnungSpalteFehlt('column company_settings.erechnung_ueber_grenze does not exist')).toBe(true)
    expect(erechnungSpalteFehlt('irgendein anderer Fehler')).toBe(false)
    expect(heuteBerlin(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
  })
})

describe('E-Rechnung: Bewertung für eine Rechnung (Server)', () => {
  const alt = { ...process.env }
  let antworten: Record<string, { ok: boolean; body: unknown }> = {}
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
    antworten = {}
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      const treffer = Object.keys(antworten).find((k) => String(u).includes(k))
      if (!treffer) return new Response('nicht vorgesehen', { status: 500 })
      const a = antworten[treffer]
      return new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body), { status: a.ok ? 200 : 400 })
    }))
  })
  afterEach(() => { vi.unstubAllGlobals(); process.env = { ...alt } })
  const jetzt = new Date('2027-03-12T10:00:00Z')
  const kundeId = '00000000-0000-4000-8000-000000000002'

  it('Betrieb über der Grenze, Geschäftskunde: gesperrt', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: true }] },
      'invoices': { ok: true, body: [{ customer_id: kundeId, leistungsdatum: '2027-03-01', invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'gewerblich', land: 'Deutschland' }] },
    }
    expect((await bewertePdfVersandFuerRechnung('R-1', jetzt)).fall).toBe('verboten')
  })
  it('Privatkunde: frei', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: true }] },
      'invoices': { ok: true, body: [{ customer_id: kundeId, leistungsdatum: null, invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'privat', land: null }] },
    }
    expect((await bewertePdfVersandFuerRechnung('R-2', jetzt)).fall).toBe('frei')
  })
  it('bis 800.000 €: Zustimmung nötig', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: false }] },
      'invoices': { ok: true, body: [{ customer_id: kundeId, leistungsdatum: '2027-02-01', invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'gewerblich', land: null }] },
    }
    expect((await bewertePdfVersandFuerRechnung('R-3', jetzt)).fall).toBe('zustimmung')
  })
  it('Spalte fehlt (phase-245 noch nicht eingespielt): unbekannt, also gesperrt', async () => {
    antworten = {
      'company_settings': { ok: false, body: 'column company_settings.erechnung_ueber_grenze does not exist' },
      'invoices': { ok: true, body: [{ customer_id: null, leistungsdatum: '2027-03-01', invoice_date: '2027-03-10' }] },
    }
    expect((await bewertePdfVersandFuerRechnung('R-4', jetzt)).fall).toBe('unbekannt')
  })
  it('Lesefehler irgendwo: unbekannt (gesperrt), kein Absturz', async () => {
    antworten = { 'company_settings': { ok: false, body: 'Datenbank kaputt' } }
    expect((await bewertePdfVersandFuerRechnung('R-5', jetzt)).fall).toBe('unbekannt')
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: false }] },
      'invoices': { ok: false, body: 'kaputt' },
    }
    expect((await bewertePdfVersandFuerRechnung('R-6', jetzt)).fall).toBe('unbekannt')
  })
  it('ohne Datenbankzugang: unbekannt', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    expect((await bewertePdfVersandFuerRechnung('R-7', jetzt)).fall).toBe('unbekannt')
  })
  it('ohne Rechnungsnummer: Geschäftskunde, Inland, Leistung heute', async () => {
    antworten = { 'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: true }] } }
    expect((await bewertePdfVersandFuerRechnung(null, jetzt)).fall).toBe('verboten')
  })
  it('IBAN: ohne Hinweis, wenn eine hinterlegt ist', async () => {
    antworten = { 'company_settings': { ok: true, body: [{ iban: 'DE00 0000', bank2_iban: null }] } }
    expect(await ladeZahlungshinweise()).toEqual([])
  })
  it('IBAN: Hinweis, wenn keine hinterlegt ist (auch nur Leerzeichen)', async () => {
    antworten = { 'company_settings': { ok: true, body: [{ iban: '  ', bank2_iban: null }] } }
    expect((await ladeZahlungshinweise())).toHaveLength(1)
  })
  it('IBAN: zweite Bankverbindung genügt', async () => {
    antworten = { 'company_settings': { ok: true, body: [{ iban: null, bank2_iban: 'DE11 1111' }] } }
    expect(await ladeZahlungshinweise()).toEqual([])
  })
  it('IBAN: bei Lesefehler kein Hinweis (ein Hinweis sperrt nie)', async () => {
    antworten = { 'company_settings': { ok: false, body: 'kaputt' } }
    expect(await ladeZahlungshinweise()).toEqual([])
  })
  it('Zustimmung in der Kundenakte wird mitgeliefert (nur im Fall „Zustimmung“)', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: false }] },
      'invoices': { ok: true, body: [{ customer_id: '11111111-1111-1111-1111-111111111111', leistungsdatum: '2027-03-10', invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'gewerblich', land: 'Deutschland', pdf_zustimmung_am: '2027-01-15' }] },
    }
    const erg = await bewertePdfVersandFuerRechnung('R-8', jetzt)
    expect(erg.fall).toBe('zustimmung')
    expect(erg.zustimmungAm).toBe('2027-01-15')
    expect(pdfErlaubt(erg, !!erg.zustimmungAm)).toBe(true)
  })
  it('ohne vermerkte Zustimmung: zustimmungAm leer, Versand weiter nur mit Haken', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: false }] },
      'invoices': { ok: true, body: [{ customer_id: '11111111-1111-1111-1111-111111111111', leistungsdatum: '2027-03-10', invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'gewerblich', land: null, pdf_zustimmung_am: null }] },
    }
    const erg = await bewertePdfVersandFuerRechnung('R-9', jetzt)
    expect(erg.zustimmungAm).toBeNull()
    expect(pdfErlaubt(erg, !!erg.zustimmungAm)).toBe(false)
  })
  it('gespeicherte Zustimmung hebt eine Sperre nicht auf (Betrieb über der Grenze)', async () => {
    antworten = {
      'company_settings': { ok: true, body: [{ erechnung_ueber_grenze: true }] },
      'invoices': { ok: true, body: [{ customer_id: '11111111-1111-1111-1111-111111111111', leistungsdatum: '2027-03-10', invoice_date: '2027-03-10' }] },
      'customers': { ok: true, body: [{ kundentyp: 'gewerblich', land: null, pdf_zustimmung_am: '2027-01-15' }] },
    }
    const erg = await bewertePdfVersandFuerRechnung('R-10', jetzt)
    expect(erg.fall).toBe('verboten')
    expect(pdfErlaubt(erg, !!erg.zustimmungAm)).toBe(false)
  })
  it('Spalte phase-246 fehlt: ohne Zustimmung weiterlesen statt zu sperren', async () => {
    const f = vi.fn(async (u: string) => {
      const s = String(u)
      if (s.includes('company_settings')) return new Response(JSON.stringify([{ erechnung_ueber_grenze: false }]), { status: 200 })
      if (s.includes('invoices')) return new Response(JSON.stringify([{ customer_id: '11111111-1111-1111-1111-111111111111', leistungsdatum: '2027-03-10', invoice_date: '2027-03-10' }]), { status: 200 })
      if (s.includes('pdf_zustimmung_am')) return new Response('column customers.pdf_zustimmung_am does not exist', { status: 400 })
      return new Response(JSON.stringify([{ kundentyp: 'gewerblich', land: null }]), { status: 200 })
    })
    vi.stubGlobal('fetch', f)
    const erg = await bewertePdfVersandFuerRechnung('R-11', jetzt)
    expect(erg.fall).toBe('zustimmung')
    expect(erg.zustimmungAm).toBeNull()
  })
})

describe('E-Rechnung: Zustimmungsdatum', () => {
  it('erkennt fehlende Spalte phase-246', () => {
    expect(zustimmungSpalteFehlt('column customers.pdf_zustimmung_am does not exist')).toBe(true)
    expect(zustimmungSpalteFehlt('irgendein anderer Fehler')).toBe(false)
  })
  it('prüft das Datum', () => {
    expect(zustimmungDatumPruefen('2027-01-15', '2027-01-20')).toBeNull()
    expect(zustimmungDatumPruefen('2027-01-20', '2027-01-20')).toBeNull()
    expect(zustimmungDatumPruefen('2027-01-21', '2027-01-20')).toContain('Zukunft')
    expect(zustimmungDatumPruefen('2027-02-30', '2027-03-20')).toContain('ungültig')
    expect(zustimmungDatumPruefen('15.01.2027', '2027-03-20')).toContain('ungültig')
    expect(zustimmungDatumPruefen('1999-12-31', '2027-03-20')).toContain('zurück')
  })
})
