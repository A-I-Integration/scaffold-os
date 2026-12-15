import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: '11111111-1111-4111-8111-111111111111' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const ICH = '11111111-1111-4111-8111-111111111111'
const FRIST = 'f1f1f1f1-f1f1-41f1-81f1-f1f1f1f1f1f1'
const FZ = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1'
const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const A2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const MA = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1'
const FAHRER_USER = '99999999-9999-4999-8999-999999999999'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    profiles: [{ id: ICH, role: 'admin', full_name: 'Jeanette', email: 'j@example.test' }],
    fahrzeuge: [{ id: FZ, kennzeichen: 'BOR-AB 123', kategorie: 'fahrzeug' }],
    fahrzeug_fristen: [{ id: FRIST, fahrzeug_id: FZ, art: 'sp', faellig_am: '2027-01-10', termin_datum: null, termin_uhrzeit: null, termin_ort: null, termin_fahrer_id: null }],
    vehicles: [{ id: 'v1', license_plate: 'BOR AB 123' }],
    dispo_sperren: [],
    employees: [{ id: MA, user_id: FAHRER_USER }],
    aufgaben: [
      { id: A1, titel: 'Termin vereinbaren: Sicherheitsprüfung (SP) BOR-AB 123 (fällig 10.01.2027)', zugewiesen_an: ICH, bezug_art: 'allgemein', bezug_id: FRIST, erledigt: false, created_at: '2026-12-01T10:00:00Z' },
      { id: A2, titel: 'Genehmigung anfragen', zugewiesen_an: ICH, bezug_art: 'allgemein', bezug_id: null, erledigt: false, created_at: '2026-12-02T10:00:00Z' },
    ],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/aufgaben/route')
const patch = async (b: unknown) => (await route()).PATCH(new Request('http://x/api/aufgaben', { method: 'PATCH', body: JSON.stringify(b) }) as never)
const zeile = (t: Tabellen[string], id: string) => t.find((a) => a.id === id) as Record<string, unknown>
const morgen = () => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toLocaleDateString('sv-SE') }

describe('Aufgabe „Termin vereinbaren“ erledigen: Termin landet am Fahrzeug', () => {
  it('speichert Datum, Uhrzeit, Ort und Fahrer an der Prüfung, sperrt das Fahrzeug und legt die Fahrer-Aufgabe an', async () => {
    const r = await patch({ id: A1, aktion: 'erledigt', notiz: 'telefonisch gebucht', termin: { termin_datum: morgen(), termin_uhrzeit: '09:30', termin_ort: 'TÜV Prüfstelle Borken', termin_fahrer_id: MA } })
    expect(r.status).toBe(200)
    expect(zeile(db.fahrzeug_fristen, FRIST)).toMatchObject({ termin_datum: morgen(), termin_uhrzeit: '09:30', termin_ort: 'TÜV Prüfstelle Borken', termin_fahrer_id: MA })
    expect(db.dispo_sperren).toHaveLength(1)
    expect(db.aufgaben.some((a) => String(a.titel).startsWith('Fahrzeug BOR-AB 123 bringen') && a.zugewiesen_an === FAHRER_USER)).toBe(true)
    expect(zeile(db.aufgaben, A1)).toMatchObject({ erledigt: true, erledigt_von: ICH, erledigt_notiz: 'telefonisch gebucht' })
  })
  it('ungültiger oder fehlender Termin: Aufgabe bleibt offen, nichts wird gespeichert', async () => {
    const r1 = await patch({ id: A1, aktion: 'erledigt', termin: { termin_datum: morgen(), termin_ort: '' } })
    expect(r1.status).toBe(400)
    const r2 = await patch({ id: A1, aktion: 'erledigt', termin: { termin_datum: '2020-01-01', termin_ort: 'TÜV' } })
    expect(r2.status).toBe(400)
    expect(zeile(db.aufgaben, A1).erledigt).toBe(false)
    expect(zeile(db.fahrzeug_fristen, FRIST).termin_datum).toBeNull()
    expect(db.dispo_sperren).toHaveLength(0)
  })
  it('ohne Termin erledigt wie bisher; andere Aufgaben ignorieren einen mitgeschickten Termin', async () => {
    expect((await patch({ id: A1, aktion: 'erledigt' })).status).toBe(200)
    expect(zeile(db.fahrzeug_fristen, FRIST).termin_datum).toBeNull()
    expect((await patch({ id: A2, aktion: 'erledigt', termin: { termin_datum: morgen(), termin_ort: 'egal' } })).status).toBe(200)
    expect(db.dispo_sperren).toHaveLength(0)
  })
  it('nur CEO und Disposition tragen den Termin ein', async () => {
    rolle = 'bauleiter'
    const r = await patch({ id: A1, aktion: 'erledigt', termin: { termin_datum: morgen(), termin_ort: 'TÜV' } })
    expect(r.status).toBe(403)
    expect(zeile(db.aufgaben, A1).erledigt).toBe(false)
  })
})
