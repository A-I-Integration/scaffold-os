import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { loginKennung, bereinigeBenutzername, istBenutzernameKennung, anzeigeKennung, LOGIN_DOMAIN } from '../benutzername'

describe('Anmeldung mit Benutzername', () => {
  it('eine E-Mail bleibt unverändert', () => {
    expect(loginKennung('  Max@Firma.de ')).toBe('Max@Firma.de')
  })
  it('ein Benutzername wird zur internen Kennung', () => {
    expect(loginKennung('max.mustermann')).toBe(`max.mustermann@${LOGIN_DOMAIN}`)
    expect(loginKennung('Jürgen Groß')).toBe(`juergen.gross@${LOGIN_DOMAIN}`)
    expect(loginKennung('  Anna  Müller ')).toBe(`anna.mueller@${LOGIN_DOMAIN}`)
  })
  it('Sonderzeichen fallen weg, Leeres bleibt leer', () => {
    expect(bereinigeBenutzername('a b/c;d')).toBe('a.bcd')
    expect(bereinigeBenutzername('..x..y..')).toBe('x.y')
    expect(loginKennung('')).toBe('')
    expect(loginKennung('///')).toBe('')
  })
  it('erkennt Kennungen und zeigt nur den Benutzernamen an', () => {
    const k = loginKennung('max.mustermann')
    expect(istBenutzernameKennung(k)).toBe(true)
    expect(istBenutzernameKennung('max@firma.de')).toBe(false)
    expect(anzeigeKennung(k)).toBe('max.mustermann')
    expect(anzeigeKennung('max@firma.de')).toBe('max@firma.de')
    expect(anzeigeKennung(null)).toBe('')
  })
  it('Anmeldung, Zugang anlegen und Login-Maske nutzen die Kennung', () => {
    const lese = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
    expect(lese('app/api/auth/anmelden/route.ts')).toContain("loginKennung(body.email || '')")
    const u = lese('app/api/admin/users/route.ts')
    expect(u).toContain("loginKennung(String(body.email ?? ''))")
    expect(u).toContain('email: mitBenutzername ? null : email')
    expect(lese('app/login/page.tsx')).toContain('E-Mail oder Benutzername')
    expect(lese('components/MitarbeiterZugaenge.tsx')).toContain('E-Mail oder Benutzername (Login)')
  })
})

import { darfPasswortSetzen } from '../passwort'
describe('Passwort neu setzen: wer darf bei wem', () => {
  it('Admin bei allen, Disposition nur bei Mitarbeiter, Lager und Bauleitung', () => {
    for (const z of ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager', 'statiker', 'tagesplan']) expect(darfPasswortSetzen('admin', z)).toBe(true)
    for (const z of ['mitarbeiter', 'lager', 'bauleiter']) expect(darfPasswortSetzen('disponent', z)).toBe(true)
    for (const z of ['admin', 'disponent', 'statiker', 'tagesplan', '', null, undefined]) expect(darfPasswortSetzen('disponent', z as string)).toBe(false)
  })
  it('alle anderen Rollen dürfen nie', () => {
    for (const a of ['bauleiter', 'mitarbeiter', 'lager', 'statiker', '']) expect(darfPasswortSetzen(a, 'mitarbeiter')).toBe(false)
  })
  it('die Schnittstelle erlaubt Admin und Disposition und prüft die Zielrolle serverseitig', () => {
    const api = readFileSync(join(process.cwd(), 'app/api/admin/users/passwort/route.ts'), 'utf8')
    expect(api.match(/pruefeRolle\(\['admin', 'disponent'\]\)/g)?.length).toBe(2)
    expect(api).toContain('if (!darfPasswortSetzen(r.role, profil.role))')
    expect(api).toContain('select=id,email,role')
  })
})
