import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222', U3 = '33333333-3333-4333-8333-333333333333'
const P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', P2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
let rolle = 'admin', uid = U1
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: uid } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const gesendet: { to: string[]; subject: string; text?: string }[] = []
vi.mock('@/lib/mail-versand', () => ({ mailClient: async () => ({ emails: { send: async (n: { to: string[]; subject: string; text?: string }) => { gesendet.push(n); return { data: {}, error: null } } } }) }))

let db: Tabellen
beforeEach(() => {
  rolle = 'admin'; uid = U1; gesendet.length = 0; process.env.RESEND_API_KEY = 'x'
  db = {
    profiles: [{ id: U1, full_name: 'Jeanette', email: 'j@x.de', role: 'admin' }, { id: U2, full_name: 'Sebastian', email: 's@x.de', role: 'disponent' }, { id: U3, full_name: 'Max', email: 'm@x.de', role: 'mitarbeiter' }],
    projects: [{ id: P1, name: 'Brücke Nord', adresse: 'Weg 1', status: 'active', dispo_phase: 'standzeit' }, { id: P2, name: 'Angebot Süd', adresse: null, status: 'active', dispo_phase: 'angebot' }],
    dispo_einsaetze: [{ id: 'e1', project_id: P1, datum: '2099-03-05', art: 'aufbau', status: 'geplant', start_zeit: null, ende_zeit: null }],
    employees: [{ id: 'emp3', user_id: U3 }],
    aufgaben: [{ id: 'a1', titel: 'Gerüst prüfen', zugewiesen_an: U3, faellig: '2099-03-06', erledigt: false }, { id: 'a2', titel: 'Fremd', zugewiesen_an: U2, faellig: '2099-03-06', erledigt: false }, { id: 'a3', titel: 'Fertig', zugewiesen_an: U3, faellig: '2099-03-06', erledigt: true }],
    fahrzeug_fristen: [{ id: 'f1', fahrzeug_id: 'v1', art: 'tuev', bezeichnung: 'TÜV', termin_datum: '2099-03-07', termin_uhrzeit: '9.30 Uhr', termin_ort: 'Dekra', termin_fahrer_id: 'emp3' }, { id: 'f2', fahrzeug_id: 'v1', art: 'uvv', bezeichnung: 'UVV', termin_datum: '2099-03-08', termin_uhrzeit: null, termin_ort: null, termin_fahrer_id: null }],
    fahrzeuge: [{ id: 'v1', kennzeichen: 'BOR-AB 12', bezeichnung: 'Sprinter' }],
    kalender_termine: [], kalender_teilnehmer: [], rwe_termine: [{ id: 'r1', aufbau_start: '2099-03-02', aufbau_ende: '2099-03-04', kraftwerk: 'Neurath', massnahme: 'Kessel 4', bezeichnung: null }, { id: 'r2', aufbau_start: '2098-01-01', aufbau_ende: '2098-01-03', kraftwerk: 'Alt', massnahme: 'x', bezeichnung: null }],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const get = async () => (await import('@/app/api/terminplan/route')).GET(new NextRequest('http://x/api/terminplan?von=2099-02-23&bis=2099-04-05'))
const post = async (b: unknown) => (await import('@/app/api/terminplan/route')).POST(new NextRequest('http://x/api/terminplan', { method: 'POST', body: JSON.stringify(b) }))
const als = (r: string, u: string) => { rolle = r; uid = u }

describe('Terminplan-API', () => {
  it('Mitarbeiter legt eigenen Termin an; andere sehen ihn nicht, Büro schon', async () => {
    als('mitarbeiter', U3)
    const j = await (await post({ aktion: 'speichern', titel: 'Arzt', von: '2099-03-10' })).json()
    expect(j.success).toBe(true)
    expect((await (await get()).json()).termine).toHaveLength(1)
    als('bauleiter', U2)
    expect((await (await get()).json()).termine).toHaveLength(0)
    als('admin', U1)
    const g = await (await get()).json()
    expect(g.termine).toHaveLength(1)
    expect(g.automatisch.filter((a: { quelle: string }) => a.quelle === 'einsatz')).toHaveLength(1)
  })
  it('Mitarbeiter darf keinen betrieblichen Termin anlegen', async () => {
    als('mitarbeiter', U3)
    expect((await post({ aktion: 'speichern', titel: 'X', von: '2099-03-10', art: 'betrieblich' })).status).toBe(400)
  })
  it('Betrieblich mit Teilnehmer: Teilnehmer sieht ihn, Nicht-Teilnehmer nicht', async () => {
    const j = await (await post({ aktion: 'speichern', titel: 'Jour fixe', von: '2099-03-11', art: 'betrieblich', teilnehmer: [U3] })).json()
    expect(j.success).toBe(true)
    als('mitarbeiter', U3)
    const g = await (await get()).json()
    expect(g.termine.map((t: { titel: string }) => t.titel)).toEqual(['Jour fixe'])
    expect(g.baustellen).toEqual([])
    expect(g.personen.map((p: { name: string }) => p.name).sort()).toEqual(['Jeanette', 'Max', 'Sebastian'])
    als('lager', U2)
    expect((await (await get()).json()).termine).toHaveLength(0)
  })
  it('Baustellen: nur angenommene und laufende, mit nächstem Einsatz', async () => {
    als('bauleiter', U2)
    const g = await (await get()).json()
    expect(g.baustellen).toEqual([{ id: P1, name: 'Brücke Nord', adresse: 'Weg 1', phase: 'standzeit', naechster: '2099-03-05' }])
  })
  it('Ändern und Löschen: fremder Mitarbeiter wird abgewiesen, Ersteller und Büro dürfen', async () => {
    als('mitarbeiter', U3)
    const id = (await (await post({ aktion: 'speichern', titel: 'Privat', von: '2099-03-12' })).json()).id as string
    db.kalender_termine[0].id = P2; // fake-rest vergibt keine UUIDs
    als('lager', U2)
    expect((await post({ aktion: 'speichern', id: P2, titel: 'Fremd', von: '2099-03-12' })).status).toBe(403)
    expect((await post({ aktion: 'loeschen', id: P2 })).status).toBe(403)
    als('mitarbeiter', U3)
    expect((await post({ aktion: 'loeschen', id: P2 })).status).toBe(200)
    expect(id).toBeTruthy(); expect(db.kalender_termine).toHaveLength(0)
  })
  it('Automatische Einträge: Büro alles, Mitarbeiter nur Eigenes (Aufgaben, Fahrzeugtermine als Fahrer)', async () => {
    const a = (await (await get()).json()).automatisch as { quelle: string; titel: string; von_zeit: string | null }[]
    expect(a.filter((x) => x.quelle === 'aufgabe').map((x) => x.titel).sort()).toEqual(['Aufgabe: Fremd (Sebastian)', 'Aufgabe: Gerüst prüfen (Max)'])
    expect(a.filter((x) => x.quelle === 'fahrzeug')).toHaveLength(2)
    als('mitarbeiter', U3)
    const m = (await (await get()).json()).automatisch as { quelle: string; titel: string; von_zeit: string | null }[]
    expect(m.map((x) => x.titel)).toEqual(['Aufgabe: Gerüst prüfen', 'BOR-AB 12: TÜV'])
    expect(m.find((x) => x.quelle === 'fahrzeug')?.von_zeit).toBe('09:30')
  })
  it('Jeder darf zu eigenen Terminen Personen einladen', async () => {
    als('mitarbeiter', U3)
    expect((await (await post({ aktion: 'speichern', titel: 'Absprache', von: '2099-03-10', teilnehmer: [U2] })).json()).success).toBe(true)
    als('lager', U2)
    expect((await (await get()).json()).termine.map((t: { titel: string }) => t.titel)).toEqual(['Absprache'])
  })
  it('Zeitraum ungültig → 400', async () => {
    const r = await (await import('@/app/api/terminplan/route')).GET(new NextRequest('http://x/api/terminplan?von=2099-02-23&bis=kaputt'))
    expect(r.status).toBe(400)
  })
  it('Baustellen-Zeitraum und RWE-Termine: nur Büro/Bauleitung, RWE nur Büro', async () => {
    db.dispo_einsaetze.push({ id: 'e2', project_id: P1, datum: '2099-03-20', art: 'abbau', status: 'geplant', start_zeit: null, ende_zeit: null })
    const g = await (await get()).json()
    const bar = g.automatisch.find((a: { quelle: string }) => a.quelle === 'baustelle')
    expect([bar.titel, bar.von, bar.bis]).toEqual(['Baustelle Brücke Nord', '2099-03-05', '2099-03-20'])
    const rwe = g.automatisch.filter((a: { quelle: string }) => a.quelle === 'rwe')
    expect(rwe.map((a: { titel: string; von: string; bis: string }) => [a.titel, a.von, a.bis])).toEqual([['RWE: Neurath · Kessel 4', '2099-03-02', '2099-03-04']])
    als('bauleiter', U2)
    const b = await (await get()).json()
    expect(b.automatisch.some((a: { quelle: string }) => a.quelle === 'baustelle')).toBe(true)
    expect(b.automatisch.some((a: { quelle: string }) => a.quelle === 'rwe')).toBe(false)
    als('mitarbeiter', U3)
    const m = await (await get()).json()
    expect(m.automatisch.some((a: { quelle: string }) => a.quelle === 'baustelle' || a.quelle === 'rwe')).toBe(false)
  })
  it('Zusage/Absage: nur Eingeladene, Antwort bleibt beim erneuten Speichern erhalten', async () => {
    const j = await (await post({ aktion: 'speichern', titel: 'Besprechung', von: '2099-03-12', teilnehmer: [U2, U3] })).json()
    const echt = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'  // der Datenbank-Ersatz vergibt keine echten UUIDs
    db.kalender_termine.find((t) => t.id === j.id)!.id = echt
    db.kalender_teilnehmer.forEach((t) => { if (t.termin_id === j.id) t.termin_id = echt })
    j.id = echt
    als('mitarbeiter', U3)
    expect((await post({ aktion: 'antworten', id: j.id, antwort: 'zugesagt' })).status).toBe(200)
    expect((await post({ aktion: 'antworten', id: j.id, antwort: 'vielleicht' })).status).toBe(400)
    als('bauleiter', U2)
    expect((await post({ aktion: 'antworten', id: j.id, antwort: 'abgesagt' })).status).toBe(200)
    // Ersteller speichert neu und nimmt U2 heraus: U3 behält seine Zusage
    als('admin', U1)
    await post({ aktion: 'speichern', id: j.id, titel: 'Besprechung neu', von: '2099-03-12', teilnehmer: [U3] })
    const t = (await (await get()).json()).termine.find((x: { id: string }) => x.id === j.id)
    expect(t.teilnehmer).toEqual([U3])
    expect(t.antworten).toEqual({ [U3]: 'zugesagt' })
    // Nicht eingeladen → 403
    als('bauleiter', U2)
    expect((await post({ aktion: 'antworten', id: j.id, antwort: 'zugesagt' })).status).toBe(403)
  })
  it('Einladung und Rückmeldung gehen per Mail raus; andere Zeit braucht einen Text; Bemerkung steht bei den Rückmeldungen', async () => {
    const j = await (await post({ aktion: 'speichern', titel: 'Baustellenbesuch', von: '2099-03-14', teilnehmer: [U3], ort: 'Weg 1' })).json()
    expect(gesendet).toHaveLength(1)
    expect(gesendet[0].to).toEqual(['m@x.de'])
    expect(gesendet[0].subject).toBe('Einladung: Baustellenbesuch (14.03.2099)')
    expect(gesendet[0].text).toContain('Jeanette hat dich zu einem Termin eingeladen')
    const echt = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    db.kalender_termine.find((t) => t.id === j.id)!.id = echt
    db.kalender_teilnehmer.forEach((t) => { if (t.termin_id === j.id) t.termin_id = echt })
    als('mitarbeiter', U3)
    expect((await post({ aktion: 'antworten', id: echt, antwort: 'andere_zeit' })).status).toBe(400)
    expect((await post({ aktion: 'antworten', id: echt, antwort: 'andere_zeit', text: 'lieber 14 Uhr' })).status).toBe(200)
    expect(gesendet).toHaveLength(2)
    expect(gesendet[1].to).toEqual(['j@x.de'])
    expect(gesendet[1].subject).toBe('Andere Zeit vorgeschlagen: Baustellenbesuch (14.03.2099)')
    expect(gesendet[1].text).toContain('Max: Andere Zeit vorgeschlagen'); expect(gesendet[1].text).toContain('Bemerkung: lieber 14 Uhr')
    als('admin', U1)
    const t = (await (await get()).json()).termine.find((x: { id: string }) => x.id === echt)
    expect(t.antworten).toEqual({ [U3]: 'andere_zeit' })
    expect(t.antwortTexte).toEqual({ [U3]: 'lieber 14 Uhr' })
  })
  it('Privat: Unbeteiligte (auch Büro) sehen nur „Privat“ und die Zeit und dürfen nicht ändern; Eingeladene sehen alles', async () => {
    als('bauleiter', U2)
    const j = await (await post({ aktion: 'speichern', titel: 'Zahnarzt', beschreibung: 'Kontrolle', ort: 'Praxis', von: '2099-03-15', ganztaegig: false, von_zeit: '10:00', privat: true, teilnehmer: [U3] })).json()
    expect(j.success).toBe(true)
    const echt = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    db.kalender_termine.find((t) => t.id === j.id)!.id = echt
    db.kalender_teilnehmer.forEach((t) => { if (t.termin_id === j.id) t.termin_id = echt })
    als('admin', U1)
    const t = (await (await get()).json()).termine.find((x: { id: string }) => x.id === echt)
    expect([t.titel, t.beschreibung, t.ort, t.von_zeit, t.teilnehmer, t.privat]).toEqual(['Privat', null, null, '10:00', [], true])
    expect((await post({ aktion: 'speichern', id: echt, titel: 'X', von: '2099-03-15' })).status).toBe(403)
    expect((await post({ aktion: 'loeschen', id: echt })).status).toBe(403)
    als('mitarbeiter', U3)
    const m = (await (await get()).json()).termine.find((x: { id: string }) => x.id === echt)
    expect([m.titel, m.beschreibung, m.ort]).toEqual(['Zahnarzt', 'Kontrolle', 'Praxis'])
    als('bauleiter', U2)
    expect((await post({ aktion: 'speichern', id: echt, titel: 'Zahnarzt neu', von: '2099-03-15', privat: true })).status).toBe(200)
    expect((await post({ aktion: 'speichern', titel: 'X', von: '2099-03-15', art: 'betrieblich', privat: true })).status).toBe(400)
  })
  it('Menü-Hinweis: offene Einladungen (ohne Antwort, nicht vorbei)', async () => {
    await post({ aktion: 'speichern', titel: 'A', von: '2099-03-20', teilnehmer: [U3] })
    await post({ aktion: 'speichern', titel: 'B', von: '2099-03-21', teilnehmer: [U3] })
    await post({ aktion: 'speichern', titel: 'Alt', von: '2000-01-01', teilnehmer: [U3] })
    db.kalender_termine.forEach((t, i) => { t.id = `${String(i + 1).repeat(8)}-1111-4111-8111-111111111111`; })
    db.kalender_teilnehmer.forEach((t, i) => { t.termin_id = db.kalender_termine[i].id })
    db.kalender_teilnehmer[1].antwort = 'zugesagt'
    als('mitarbeiter', U3)
    const j = await (await (await import('@/app/api/terminplan/route')).GET(new NextRequest('http://x/api/terminplan?anzahl=1'))).json()
    expect(j).toEqual({ success: true, offen: 1 })
  })
})
