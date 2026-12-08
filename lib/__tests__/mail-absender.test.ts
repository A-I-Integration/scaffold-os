import { describe, it, expect } from 'vitest'
import { leseZuordnung, pruefeZuordnung, waehleKonto, sendefaehig, kontoName } from '@/lib/mail-absender'

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333'
const info = { id: A, email_address: 'info@muster-geruest.de', provider: 'microsoft', ms_refresh_token: 'x' }
const rechnung = { id: B, email_address: 'rechnung@muster-geruest.de', bezeichnung: 'Rechnungen', provider: 'imap', smtp_host: 'smtp.muster.de', encrypted_password: 'x' }
const eigenes = { id: C, email_address: 'erika@muster-geruest.de', provider: 'imap', smtp_host: 'smtp.muster.de', encrypted_password: 'x', employee_id: 'u1' }

describe('Versand-Zuordnung', () => {
  it('liest nur bekannte Zwecke mit gültiger ID', () => {
    expect(leseZuordnung({ rechnung: B, angebot: 'kaputt', fremd: A, sonstiges: 5 })).toEqual({ rechnung: B })
    expect([null, undefined, [], 'x'].map(leseZuordnung)).toEqual([{}, {}, {}, {}])
  })
  it('sendefähig: Microsoft mit Anmeldung, IMAP/SMTP mit Server und Passwort, nie ein persönliches Postfach', () => {
    expect([info, rechnung].map(sendefaehig)).toEqual([true, true])
    expect(sendefaehig({ ...info, ms_refresh_token: null })).toBe(false)
    expect(sendefaehig({ ...rechnung, smtp_host: null })).toBe(false)
    expect(sendefaehig(eigenes)).toBe(false)
  })
  it('prüft die Eingabe: leer = Automatisch, unbekanntes oder nicht sendefähiges Postfach wird abgelehnt', () => {
    expect(pruefeZuordnung({ rechnung: B, angebot: A, sonstiges: '' }, [info, rechnung])).toEqual({ ok: true, zuordnung: { rechnung: B, angebot: A } })
    expect(pruefeZuordnung({}, [info])).toEqual({ ok: true, zuordnung: {} })
    expect(pruefeZuordnung({ rechnung: C }, [info, rechnung])).toEqual({ ok: false, fehler: 'Das gewählte Postfach für „Rechnungen und Mahnungen“ gibt es nicht mehr.' })
    expect(pruefeZuordnung({ angebot: A }, [{ ...info, ms_refresh_token: null }]).ok).toBe(false)
    expect(pruefeZuordnung({ angebot: C }, [eigenes]).ok).toBe(false)
  })
  it('wählt das zugeordnete Postfach; ohne Zuordnung, ohne Zweck oder nach dem Trennen gilt Automatisch', () => {
    const z = { rechnung: B, angebot: A }
    expect(waehleKonto(z, 'rechnung', [info, rechnung])).toBe(rechnung)
    expect(waehleKonto(z, 'angebot', [info, rechnung])).toBe(info)
    expect(waehleKonto(z, 'sonstiges', [info, rechnung])).toBeNull()
    expect(waehleKonto(z, undefined, [info, rechnung])).toBeNull()
    expect(waehleKonto(z, 'rechnung', [info])).toBeNull()
  })
  it('Anzeigename', () => {
    expect(kontoName(rechnung)).toBe('Rechnungen (rechnung@muster-geruest.de)')
    expect(kontoName(info)).toBe('info@muster-geruest.de')
  })
})

// ---------- Versand über das zugeordnete Postfach ----------
import { vi, beforeEach, afterEach } from 'vitest'
import { verschluesseln } from '@/lib/email-crypto'

const gesendet: Record<string, unknown>[] = []
let smtpFehler = ''
vi.mock('nodemailer', () => ({ default: { createTransport: (opt: Record<string, unknown>) => ({ sendMail: async (m: Record<string, unknown>) => { if (smtpFehler) throw new Error(smtpFehler); gesendet.push({ opt, m }); return { messageId: '<id-1>' } } }) } }))

describe('Mail-Client mit Zuordnung', () => {
  const env = { ...process.env }
  beforeEach(() => {
    gesendet.length = 0; smtpFehler = ''
    process.env.MS_CLIENT_ID = 'cid'; process.env.MS_CLIENT_SECRET = 'geheim'; process.env.EMAIL_ENCRYPTION_KEY = 'a'.repeat(64)
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc'
  })
  afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals() })
  const smtpKonto = () => ({ id: B, email_address: 'rechnung@muster-geruest.de', provider: 'imap', employee_id: null, smtp_host: 'smtp.muster.de', smtp_port: 465, smtp_secure: true, encrypted_password: verschluesseln('geheimes-passwort') })
  const netz = (zuordnung: unknown, aufrufe: string[]) => vi.fn(async (url: string) => {
    aufrufe.push(String(url))
    if (String(url).includes('/rest/v1/company_settings')) return new Response(JSON.stringify([{ mail_absender: zuordnung }]), { status: 200 })
    if (String(url).includes(`id=eq.${B}`)) return new Response(JSON.stringify([smtpKonto()]), { status: 200 })
    if (String(url).includes('/rest/v1/email_accounts')) return new Response(JSON.stringify([]), { status: 200 })
    return new Response('{}', { status: 200 })
  })

  it('Rechnung geht über das zugeordnete SMTP-Postfach, mit dessen Adresse als Absender', async () => {
    const aufrufe: string[] = []
    vi.stubGlobal('fetch', netz({ rechnung: B }, aufrufe))
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient('re_key', 'rechnung')).emails.send({ from: 'ignoriert@x.de', to: ['kunde@x.de'], subject: 'Rechnung', html: '<p>x</p>', attachments: [{ filename: 'R.pdf', content: 'QUJD' }] })
    expect(r).toEqual({ data: { id: '<id-1>' }, error: null })
    expect(gesendet).toHaveLength(1)
    expect(gesendet[0].opt).toMatchObject({ host: 'smtp.muster.de', port: 465, secure: true, auth: { user: 'rechnung@muster-geruest.de', pass: 'geheimes-passwort' } })
    expect(gesendet[0].m).toMatchObject({ from: 'rechnung@muster-geruest.de', to: ['kunde@x.de'], subject: 'Rechnung', attachments: [{ filename: 'R.pdf', content: 'QUJD', encoding: 'base64' }] })
    expect(aufrufe.some((u) => u.includes('resend.com') || u.includes('/me/sendMail'))).toBe(false)
  })
  it('ein anderer Zweck ohne Zuordnung nutzt das Postfach nicht (Automatisch)', async () => {
    vi.stubGlobal('fetch', netz({ rechnung: B }, []))
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient(undefined, 'angebot')).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.error?.message).toMatch(/Kein E-Mail-Versand/)
    expect(gesendet).toHaveLength(0)
  })
  it('schlägt der Versand über das zugeordnete Postfach fehl, gibt es eine Meldung und keinen anderen Absender', async () => {
    const aufrufe: string[] = []
    vi.stubGlobal('fetch', netz({ rechnung: B }, aufrufe))
    smtpFehler = 'Invalid login'
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient('re_key', 'rechnung')).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.data).toBeNull()
    expect(r.error?.message).toMatch(/rechnung@muster-geruest\.de ist fehlgeschlagen \(Invalid login\)/)
    expect(aufrufe.some((u) => u.includes('resend.com'))).toBe(false)
  })
  it('fehlt die Spalte (SQL noch nicht ausgeführt), gilt Automatisch', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('company_settings') ? new Response('{"message":"column mail_absender does not exist"}', { status: 400 }) : new Response(JSON.stringify([]), { status: 200 })))
    const { zugeordnetesKonto } = await import('@/lib/mail-versand')
    expect(await zugeordnetesKonto('rechnung')).toBeNull()
  })
})

// ---------- Auswahl beim einzelnen Versand ----------
import { leseWunsch, vorauswahl, AUTOMATISCH } from '@/lib/mail-absender'
import { setzeAbsender, absenderFuer, absenderFeld, abonniereAbsender } from '@/lib/mail-absender-wahl'

describe('Auswahl „Senden von“ beim einzelnen Versand', () => {
  it('liest den Wunsch: nichts = Zuordnung, auto = Automatisch, sonst eine Konto-ID', () => {
    expect([undefined, null, ''].map(leseWunsch)).toEqual([{ art: 'zuordnung' }, { art: 'zuordnung' }, { art: 'zuordnung' }])
    expect(leseWunsch(AUTOMATISCH)).toEqual({ art: 'automatisch' })
    expect(leseWunsch(B)).toEqual({ art: 'konto', id: B })
    expect([5, 'irgendwas', {}].map((v) => leseWunsch(v).art)).toEqual(['ungueltig', 'ungueltig', 'ungueltig'])
  })
  it('Vorauswahl ist das zugeordnete Postfach, sonst Automatisch', () => {
    expect(vorauswahl({ rechnung: B }, 'rechnung', [A, B])).toBe(B)
    expect(vorauswahl({ rechnung: B }, 'angebot', [A, B])).toBe(AUTOMATISCH)
    expect(vorauswahl({ rechnung: B }, 'rechnung', [A])).toBe(AUTOMATISCH) // Postfach inzwischen getrennt
  })
  it('die Auswahl der Seite wird je Zweck gemerkt und an die Anfrage gehängt', () => {
    let rufe = 0
    const ab = abonniereAbsender(() => { rufe++ })
    expect(absenderFeld('angebot')).toEqual({})
    setzeAbsender('angebot', A)
    expect(absenderFuer('angebot')).toBe(A)
    expect(absenderFeld('angebot')).toEqual({ absender_id: A })
    expect(absenderFeld('rechnung')).toEqual({})
    setzeAbsender('angebot', null)
    expect(absenderFeld('angebot')).toEqual({})
    expect(rufe).toBe(2)
    ab(); setzeAbsender('angebot', A); expect(rufe).toBe(2); setzeAbsender('angebot', null)
  })
})

describe('Mail-Client mit Auswahl im Senden-Dialog', () => {
  const env = { ...process.env }
  beforeEach(() => {
    gesendet.length = 0; smtpFehler = ''
    process.env.MS_CLIENT_ID = 'cid'; process.env.MS_CLIENT_SECRET = 'geheim'; process.env.EMAIL_ENCRYPTION_KEY = 'a'.repeat(64)
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc'
  })
  afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals() })
  const konto = () => ({ id: B, email_address: 'rechnung@muster-geruest.de', provider: 'imap', employee_id: null, smtp_host: 'smtp.muster.de', smtp_port: 587, smtp_secure: false, encrypted_password: verschluesseln('pw') })
  const netz = (aufrufe: string[]) => vi.fn(async (url: string) => {
    aufrufe.push(String(url))
    if (String(url).includes('/rest/v1/company_settings')) return new Response(JSON.stringify([{ mail_absender: { angebot: B } }]), { status: 200 })
    if (String(url).includes(`id=eq.${B}`)) return new Response(JSON.stringify([konto()]), { status: 200 })
    return new Response(JSON.stringify([]), { status: 200 })
  })

  it('ein im Dialog gewähltes Postfach sendet, auch wenn für den Zweck nichts zugeordnet ist', async () => {
    vi.stubGlobal('fetch', netz([]))
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient('re_key', 'sonstiges', B)).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.error).toBeNull()
    expect(gesendet[0].m).toMatchObject({ from: 'rechnung@muster-geruest.de' })
  })
  it('„Automatisch“ im Dialog übergeht die Zuordnung', async () => {
    const aufrufe: string[] = []
    vi.stubGlobal('fetch', netz(aufrufe))
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient(undefined, 'angebot', AUTOMATISCH)).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(gesendet).toHaveLength(0)
    expect(r.error?.message).toMatch(/Kein E-Mail-Versand/)
    expect(aufrufe.some((u) => u.includes('company_settings'))).toBe(false)
  })
  it('gibt es das gewählte Postfach nicht mehr, kommt eine Meldung – kein anderer Absender', async () => {
    const aufrufe: string[] = []
    vi.stubGlobal('fetch', netz(aufrufe))
    const { mailClient } = await import('@/lib/mail-versand')
    const r = await (await mailClient('re_key', 'angebot', A)).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.error?.message).toMatch(/nicht mehr verbunden/)
    expect(gesendet).toHaveLength(0)
    expect(aufrufe.some((u) => u.includes('resend.com'))).toBe(false)
    const u = await (await mailClient('re_key', 'angebot', 'kaputt')).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(u.error?.message).toMatch(/nicht mehr verbunden/)
  })
})
