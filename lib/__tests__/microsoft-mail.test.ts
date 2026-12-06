import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { stateErzeugen, stateLesen, hostErlaubt, graphBody, anhangGroesse, msRedirectUri, authUrl, MS_SCOPES, MAX_ANHANG_BYTES } from '../microsoft-mail'
import { verschluesseln, entschluesseln } from '../email-crypto'

const alt = { ...process.env }
beforeEach(() => {
  process.env.MS_CLIENT_ID = 'cid'; process.env.MS_CLIENT_SECRET = 'geheim'
  process.env.EMAIL_ENCRYPTION_KEY = 'a'.repeat(64)
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc'
  delete process.env.RESEND_API_KEY; delete process.env.PROVISION_BASE_DOMAIN; delete process.env.MS_REDIRECT_BASE
})
afterEach(() => { process.env = { ...alt }; vi.unstubAllGlobals() })

const S = { h: 'spanier-bichler.scaffoldos.de', n: 'abc', u: 'u1', g: true, t: Date.now() }

describe('Microsoft: state und Adressen', () => {
  it('state: Roundtrip, Manipulation und Alter', () => {
    const st = stateErzeugen(S, 'geheim')
    expect(stateLesen(st, 'geheim')).toEqual(S)
    expect(stateLesen(st, 'anderes')).toBeNull()
    const [d, sig] = st.split('.')
    const gefaelscht = Buffer.from(JSON.stringify({ ...S, h: 'boese.example.com' })).toString('base64').replace(/=+$/, '')
    expect(stateLesen(`${gefaelscht}.${sig}`, 'geheim')).toBeNull()
    expect(stateLesen(d, 'geheim')).toBeNull()
    expect(stateLesen(st, 'geheim', S.t + 16 * 60 * 1000)).toBeNull()
    expect(stateLesen('müll', 'geheim')).toBeNull()
  })
  it('Rückleitung nur an die eigene Domain', () => {
    expect(hostErlaubt('spanier-bichler.scaffoldos.de')).toBe(true)
    expect(hostErlaubt('scaffoldos.de')).toBe(true)
    expect(hostErlaubt('scaffoldos.de.boese.com')).toBe(false)
    expect(hostErlaubt('boese.com')).toBe(false)
    expect(hostErlaubt('x.scaffoldos.de/evil')).toBe(false)
    expect(hostErlaubt('evilscaffoldos.de')).toBe(false)
  })
  it('zentrale Rückkehr-Adresse und Anmelde-Link', () => {
    expect(msRedirectUri()).toBe('https://scaffoldos.de/api/microsoft/callback')
    const u = new URL(authUrl('st'))
    expect(u.origin + u.pathname).toBe('https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
    expect(u.searchParams.get('scope')).toBe(MS_SCOPES)
    expect(MS_SCOPES).not.toMatch(/Mail\.Read/)
    expect(u.searchParams.get('redirect_uri')).toBe('https://scaffoldos.de/api/microsoft/callback')
    expect(u.searchParams.get('state')).toBe('st')
  })
})

describe('Microsoft: Mail-Body', () => {
  it('Empfänger, HTML, Anhang (Buffer und Base64), Kopie in „Gesendet"', () => {
    const b: any = graphBody({ to: ['a@x.de'], subject: 'Rechnung', html: '<p>Hi</p>', bcc: ['k@y.de'], replyTo: 'r@z.de',
      attachments: [{ filename: 'R-1.pdf', content: Buffer.from('PDF') }, { filename: 'b.bin', content: 'QUJD' }] })
    expect(b.saveToSentItems).toBe(true)
    expect(b.message.subject).toBe('Rechnung')
    expect(b.message.body).toEqual({ contentType: 'HTML', content: '<p>Hi</p>' })
    expect(b.message.toRecipients).toEqual([{ emailAddress: { address: 'a@x.de' } }])
    expect(b.message.bccRecipients[0].emailAddress.address).toBe('k@y.de')
    expect(b.message.replyTo[0].emailAddress.address).toBe('r@z.de')
    expect(b.message.attachments[0]).toMatchObject({ '@odata.type': '#microsoft.graph.fileAttachment', name: 'R-1.pdf', contentType: 'application/pdf', contentBytes: Buffer.from('PDF').toString('base64') })
    expect(b.message.attachments[1].contentBytes).toBe('QUJD')
    expect(anhangGroesse({ to: [], subject: '', html: '', attachments: [{ filename: 'a', content: Buffer.alloc(1000) }] })).toBe(1000)
  })
})

describe('Mail-Client: Microsoft vorrangig, sonst Resend', () => {
  const konto = () => ({ id: 'k1', email_address: 'info@firma.de', ms_refresh_token: verschluesseln('REFRESH-ALT') })

  it('ohne Verbindung und ohne Schlüssel: klare Fehlermeldung', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([]), { status: 200 })))
    const { mailClient } = await import('../mail-versand')
    const r = await (await mailClient(undefined)).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.error?.message).toMatch(/Kein E-Mail-Versand/)
  })

  it('mit Verbindung: Token erneuern, über Graph senden, neuen Refresh-Token speichern', async () => {
    const aufrufe: { url: string; init: any }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
      aufrufe.push({ url: String(url), init })
      if (String(url).includes('/rest/v1/email_accounts') && (!init || init.method !== 'PATCH')) return new Response(JSON.stringify([konto()]), { status: 200 })
      if (String(url).includes('/token')) return new Response(JSON.stringify({ access_token: 'AT', refresh_token: 'REFRESH-NEU' }), { status: 200 })
      if (String(url).includes('/me/sendMail')) return new Response(null, { status: 202 })
      return new Response('{}', { status: 200 }) // PATCH
    }))
    const { mailClient } = await import('../mail-versand')
    const r = await (await mailClient('re_key')).emails.send({ from: 'ignoriert@x.de', to: ['kunde@x.de'], subject: 'Rechnung', html: '<p>x</p>', attachments: [{ filename: 'R.pdf', content: 'QUJD' }] })
    expect(r.error).toBeNull()
    const token = aufrufe.find((a) => a.url.includes('/token'))!
    expect(String(token.init.body)).toContain('grant_type=refresh_token')
    expect(String(token.init.body)).toContain('refresh_token=REFRESH-ALT')
    const senden = aufrufe.find((a) => a.url.includes('/me/sendMail'))!
    expect(senden.init.headers.Authorization).toBe('Bearer AT')
    expect(JSON.parse(senden.init.body).message.toRecipients[0].emailAddress.address).toBe('kunde@x.de')
    expect(aufrufe.some((a) => a.url.includes('api.resend.com'))).toBe(false)
    await new Promise((res) => setTimeout(res, 0))
    const patch = aufrufe.find((a) => a.init?.method === 'PATCH')!
    expect(entschluesseln(JSON.parse(patch.init.body).ms_refresh_token)).toBe('REFRESH-NEU')
  })

  it('abgelaufene Verbindung: verständliche Meldung, kein heimlicher Absenderwechsel', async () => {
    const aufrufe: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      aufrufe.push(String(url))
      if (String(url).includes('/rest/v1/email_accounts')) return new Response(JSON.stringify([konto()]), { status: 200 })
      if (String(url).includes('/token')) return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'AADSTS70008: abgelaufen\r\nTrace' }), { status: 400 })
      return new Response('{}', { status: 200 })
    }))
    const { mailClient } = await import('../mail-versand')
    const r = await (await mailClient('re_key')).emails.send({ to: ['a@x.de'], subject: 's', html: 'h' })
    expect(r.error?.message).toMatch(/neu verbinden/)
    expect(aufrufe.some((u) => u.includes('/me/sendMail'))).toBe(false)
  })

  it('zu großer Anhang: Fehler statt abgeschnittener Mail', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/rest/v1/') ? new Response(JSON.stringify([konto()]), { status: 200 }) : new Response('{}', { status: 200 })))
    const { mailClient } = await import('../mail-versand')
    const r = await (await mailClient('k')).emails.send({ to: ['a@x.de'], subject: 's', html: 'h', attachments: [{ filename: 'g.pdf', content: Buffer.alloc(MAX_ANHANG_BYTES + 10) }] })
    expect(r.error?.message).toMatch(/zu groß/)
  })

  it('Verbindung ohne SQL-Erweiterung (Spalte fehlt) wird wie „nicht verbunden" behandelt', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"column email_accounts.provider does not exist"}', { status: 400 })))
    const { mailVersandMoeglich } = await import('../mail-versand')
    expect(await mailVersandMoeglich()).toBe(false)
  })
})
