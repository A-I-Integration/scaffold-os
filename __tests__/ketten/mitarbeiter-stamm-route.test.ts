import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const E1 = '11111111-1111-4111-8111-111111111111'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { employees: [{ id: E1, first_name: 'Max', last_name: 'Muster', status: 'active' }], employee_personal: [] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/mitarbeiter-stamm/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)
const get = async (q = '') => (await route()).GET(new Request('http://x/api/mitarbeiter-stamm' + q) as never)

describe('Route Personalstamm', () => {
  it('legt einen neuen Mitarbeiter mit Stammdaten an', async () => {
    const r = await post({ first_name: 'Anna', last_name: 'Beispiel', steuerklasse: '1', sv_nummer: '12010190A123', fuehrerschein_klassen: ['B', 'BE'], license_expires: '2030-05-01', weekly_hours: '40' })
    expect(r.status).toBe(200)
    expect(db.employees).toHaveLength(2)
    expect(db.employees[1]).toMatchObject({ first_name: 'Anna', fuehrerschein_klassen: ['B', 'BE'], license_expires: '2030-05-01', weekly_hours: 40, status: 'active' })
    expect(db.employee_personal[0]).toMatchObject({ steuerklasse: 1, sv_nummer: '12010190A123' })
  })
  it('ändert einen bestehenden Mitarbeiter und ersetzt die Stammdaten statt zu verdoppeln', async () => {
    await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', steuerklasse: '1' })
    await post({ employee_id: E1, first_name: 'Max', last_name: 'Mustermann', steuerklasse: '3' })
    expect(db.employees).toHaveLength(1)
    expect((db.employees[0] as any).last_name).toBe('Mustermann')
    expect(db.employee_personal).toHaveLength(1)
    expect((db.employee_personal[0] as any).steuerklasse).toBe(3)
    const j = await (await get('?employee_id=' + E1)).json()
    expect(j.personal.steuerklasse).toBe(3)
  })
  it('lehnt ungültige Eingaben ab, ohne etwas zu speichern', async () => {
    expect((await post({ first_name: '', last_name: 'X' })).status).toBe(400)
    expect((await post({ first_name: 'A', last_name: 'B', steuer_id: '12' })).status).toBe(400)
    expect((await post({ first_name: 'A', last_name: 'B', fuehrerschein_klassen: ['Z'] })).status).toBe(400)
    expect((await post({ first_name: 'A', last_name: 'B', license_expires: '2026-13-01' })).status).toBe(400)
    expect((await post({ first_name: 'A', last_name: 'B', weekly_hours: '99' })).status).toBe(400)
    expect((await post({ employee_id: '22222222-2222-4222-8222-222222222222', first_name: 'A', last_name: 'B' })).status).toBe(404)
    expect(db.employees).toHaveLength(1); expect(db.employee_personal).toHaveLength(0)
  })
  it('nur der Chef: alle anderen Rollen bekommen 403', async () => {
    for (const r of ['disponent', 'bauleiter', 'mitarbeiter', 'lager']) {
      rolle = r
      expect((await get()).status).toBe(403)
      expect((await get('?employee_id=' + E1)).status).toBe(403)
      expect((await post({ first_name: 'A', last_name: 'B' })).status).toBe(403)
    }
    expect(db.employees).toHaveLength(1)
  })
  it('speichert Land, Ausweisart, Gültigkeiten, Rolle, Status und führt die Wohnadresse mit', async () => {
    const r = await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', land: 'Deutschland', strasse: 'Hauptstr. 1', plz: '48691', ort: 'Vreden', ausweisart: 'aufenthaltstitel', ausweis_gueltig_bis: '2027-05-01', reisepass_gueltig_bis: '2030-01-01', role: 'fahrer', status: 'on_leave' })
    expect(r.status).toBe(200)
    expect(db.employee_personal[0]).toMatchObject({ land: 'Deutschland', ausweisart: 'aufenthaltstitel', ausweis_gueltig_bis: '2027-05-01', reisepass_gueltig_bis: '2030-01-01' })
    expect(db.employees[0]).toMatchObject({ role: 'fahrer', status: 'on_leave', home_address: 'Hauptstr. 1, 48691 Vreden' })
  })
  it('lehnt Ausweis-Datum ohne Art, unbekannte Art, Rolle und Status ab', async () => {
    const b = { employee_id: E1, first_name: 'A', last_name: 'B' }
    expect((await post({ ...b, ausweis_gueltig_bis: '2027-05-01' })).status).toBe(400)
    expect((await post({ ...b, ausweisart: 'x' })).status).toBe(400)
    expect((await post({ ...b, role: 'chefkoch' })).status).toBe(400)
    expect((await post({ ...b, status: 'weg' })).status).toBe(400)
    expect(db.employee_personal).toHaveLength(0)
  })
  it('liefert die Fristen für „Bald fällig“ (nur aktive) und sperrt die Disposition', async () => {
    db.employees.push({ id: 'z', first_name: 'Ex', last_name: 'Mitarbeiter', status: 'inactive', license_expires: '2026-12-01' })
    db.employee_personal.push({ employee_id: E1, ausweisart: 'duldung', ausweis_gueltig_bis: '2026-12-15' })
    const j = await (await get('?faellig=1')).json()
    expect(j.fristen.map((f: any) => [f.mitarbeiter, f.was])).toEqual([['Max Muster', 'Duldung']])
    rolle = 'disponent'
    expect((await get('?faellig=1')).status).toBe(403)
  })
  it('speichert Ablaufdatum und Kartennummer der Fahrerkarte und prüft sie', async () => {
    const ok = await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', fahrerkarte_gueltig_bis: '2027-03-01', fahrerkarte_nummer: '  D 1234567890123456 ' })
    expect(ok.status).toBe(200)
    expect(db.employees[0]).toMatchObject({ fahrerkarte_gueltig_bis: '2027-03-01', fahrerkarte_nummer: 'D 1234567890123456' })
    expect((await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', fahrerkarte_gueltig_bis: '2027-13-01' })).status).toBe(400)
    expect((await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', fahrerkarte_nummer: 'x'.repeat(31) })).status).toBe(400)
  })
  it('speichert das Ablaufdatum der LKW-Module getrennt vom Führerschein und prüft es', async () => {
    const ok = await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', license_expires: '2038-02-06', fuehrerschein_module_gueltig_bis: '2028-03-08' })
    expect(ok.status).toBe(200)
    expect(db.employees[0]).toMatchObject({ license_expires: '2038-02-06', fuehrerschein_module_gueltig_bis: '2028-03-08' })
    expect((await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', fuehrerschein_module_gueltig_bis: '2028-02-31x' })).status).toBe(400)
    const leer = await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', fuehrerschein_module_gueltig_bis: '' })
    expect(leer.status).toBe(200)
    expect(db.employees[0].fuehrerschein_module_gueltig_bis).toBeNull()
  })
  it('speichert die Kostenstelle Büro oder Lager und lehnt andere Werte ab', async () => {
    const ok = await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', kostenstelle: 'lager' })
    expect(ok.status).toBe(200)
    expect(db.employee_personal[0]).toMatchObject({ kostenstelle: 'lager' })
    expect((await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', kostenstelle: 'kueche' })).status).toBe(400)
    await post({ employee_id: E1, first_name: 'Max', last_name: 'Muster', kostenstelle: '' })
    expect((db.employee_personal[0] as any).kostenstelle).toBeNull()
  })
})
