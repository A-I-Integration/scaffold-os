import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { baueEintrag, sichtbareFelder, eintragText } from '../aenderungsprotokoll'
import { istProtokollZugriff, nutzerIdAusCookies, mitNutzerKopf, KOPF_NUTZER } from '../aenderung-wer'

const SUB = '33333333-3333-4333-8333-333333333333'
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (p: Record<string, unknown>) => `${b64({ alg: 'HS256' })}.${b64(p)}.sig`
const JETZT = 1_800_000_000

describe('Änderungsprotokoll: Anzeige', () => {
  it('blendet technische Felder aus und übersetzt die Namen', () => {
    expect(sichtbareFelder(['zuletzt_bearbeitet_von', 'updated_at', 'email', 'street', 'email'])).toEqual(['E-Mail', 'Straße'])
    expect(sichtbareFelder(null)).toEqual([])
  })
  it('verwirft reine Technik-Änderungen und fremde Tabellen, behält Angelegt/Gelöscht', () => {
    const z = { id: 1, zeit: '2026-12-21T10:00:00Z', user_id: null, tabelle: 'customers', aktion: 'geaendert', datensatz_id: 'x', felder: ['updated_at'] }
    expect(baueEintrag(z, '', '')).toBeNull()
    expect(baueEintrag({ ...z, tabelle: 'geheim' }, '', '')).toBeNull()
    expect(baueEintrag({ ...z, aktion: 'angelegt', felder: null }, 'Anna', 'Muster')?.art).toBe('Kunde')
    expect(baueEintrag({ ...z, aktion: 'geloescht', felder: null }, '', '')?.wer).toContain('Unbekannt')
  })
  it('Text: geändert mit Feldern', () => {
    const e = baueEintrag({ id: 2, zeit: '2026-12-21T10:00:00Z', user_id: 'u', tabelle: 'invoices', aktion: 'geaendert', datensatz_id: 'x', felder: ['status', 'due_date'] }, 'Anna', 'RE-1')!
    expect(eintragText(e)).toBe('geändert: Status, Fälligkeit')
  })
})

describe('Änderungsprotokoll: Person aus der Sitzung', () => {
  it('liest die Nutzer-ID aus dem Cookie (einteilig, base64- und Teilstücke)', () => {
    const sitzung = { access_token: jwt({ sub: SUB, exp: JETZT + 600 }) }
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token', value: JSON.stringify(sitzung) }], JETZT)).toBe(SUB)
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token', value: `base64-${b64(sitzung)}` }], JETZT)).toBe(SUB)
    const roh = `base64-${b64(sitzung)}`
    const m = Math.floor(roh.length / 2)
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token.1', value: roh.slice(m) }, { name: 'sb-abc-auth-token.0', value: roh.slice(0, m) }], JETZT)).toBe(SUB)
  })
  it('ignoriert abgelaufene, kaputte und fehlende Sitzungen, wirft nie', () => {
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token', value: JSON.stringify({ access_token: jwt({ sub: SUB, exp: JETZT - 1 }) }) }], JETZT)).toBeNull()
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token', value: JSON.stringify({ access_token: jwt({ sub: 'kein-uuid', exp: JETZT + 5 }) }) }], JETZT)).toBeNull()
    expect(nutzerIdAusCookies([{ name: 'sb-abc-auth-token', value: '{kaputt' }], JETZT)).toBeNull()
    expect(nutzerIdAusCookies([{ name: 'andere', value: 'x' }], JETZT)).toBeNull()
    expect(nutzerIdAusCookies([], JETZT)).toBeNull()
  })
  it('Hook greift nur bei schreibenden Zugriffen auf die Tabellen-Schnittstelle der eigenen Datenbank', () => {
    const basis = 'https://abc.supabase.co'
    expect(istProtokollZugriff(`${basis}/rest/v1/customers?id=eq.1`, 'PATCH', basis)).toBe(true)
    expect(istProtokollZugriff(`${basis}/rest/v1/customers`, 'GET', basis)).toBe(false)
    expect(istProtokollZugriff(`${basis}/auth/v1/user`, 'POST', basis)).toBe(false)
    expect(istProtokollZugriff('https://anders.example/rest/v1/x', 'POST', basis)).toBe(false)
    expect(istProtokollZugriff(`${basis}/rest/v1/x`, 'POST', '')).toBe(false)
  })
  it('setzt den Kopf, ohne vorhandene zu verlieren', () => {
    const h = mitNutzerKopf({ apikey: 'k', 'Content-Type': 'application/json' }, SUB)
    expect(h.get(KOPF_NUTZER)).toBe(SUB)
    expect(h.get('apikey')).toBe('k')
    expect(mitNutzerKopf([['a', 'b']], SUB).get('a')).toBe('b')
  })
})

describe('Änderungsprotokoll: Einbindung', () => {
  const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
  it('Schnittstelle: Einzelverlauf für Admin und Disposition, Gesamtliste nur Admin', () => {
    const api = lies('app/api/aenderungsprotokoll/route.ts')
    expect(api).toContain("einzeln ? ROLLEN.ADMIN_DISPO : ['admin']")
  })
  it('Hook ist in instrumentation.ts eingehängt und kann den Start nicht verhindern', () => {
    const i = lies('instrumentation.ts')
    expect(i).toContain('installiereNutzerKopfHook()')
    expect(i).toMatch(/try \{[^}]*installiereNutzerKopfHook[^}]*\} catch/)
  })
  it('Verlauf an Kunde und Anfrage, Gesamtliste in den Einstellungen', () => {
    expect(lies('app/kunden/[id]/page.tsx')).toContain('<Aenderungsverlauf tabelle="customers"')
    expect(lies('app/anfragen-angebote/[projektId]/page.tsx')).toContain('<Aenderungsverlauf tabelle="projects"')
    expect(lies('app/einstellungen/page.tsx')).toContain('/einstellungen/aenderungsprotokoll')
  })
  it('SQL: Person aus Kopf, Angebote protokolliert', () => {
    const s = lies('supabase/phase-229-aenderungsprotokoll-wer.sql')
    expect(s).toContain("'x-app-user'")
    expect(s).toContain("'freie_angebote', 'fremd_angebote'")
  })
})
