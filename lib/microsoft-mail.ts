// ============================================================
// SCAFFOLD OS – E-Mail-Versand über das Microsoft-Postfach der Firma
//
// Ziel: Mails aus der Software kommen von der echten Firmenadresse
// (z. B. info@firma.de), erscheinen im Ordner „Gesendet" und Antworten
// landen im Postfach – ohne DNS-Umstellung beim Kunden.
//
// Ablauf (OAuth 2.0 Authorization Code, delegierte Rechte):
//   1. Instanz: /api/microsoft/start  → Weiterleitung zu Microsoft.
//   2. Microsoft schickt den Browser an EINE zentrale Adresse
//      (MS_REDIRECT_BASE, Standard https://scaffoldos.de/api/microsoft/callback),
//      weil Microsoft nur wenige, feste Rückkehr-Adressen je App erlaubt.
//   3. Diese zentrale Route leitet den Browser an die Instanz zurück
//      (Adresse steckt im signierten "state").
//   4. Instanz: /api/microsoft/abschluss tauscht den Code gegen Tokens,
//      speichert den Refresh-Token verschlüsselt in email_accounts.
//
// Rechte standardmäßig: User.Read, Mail.Send, offline_access (kein Lesezugriff auf Mails).
// Nur mit ausdrücklicher Freigabe des Büros zusätzlich Mail.ReadWrite (Outlook-Mails am Auftrag vorschlagen/ablegen).
// ============================================================

import crypto from 'crypto'
import { entschluesseln, verschluesseln } from './email-crypto'

export const MS_SCOPES = 'offline_access User.Read Mail.Send'
/** Erweiterte Freigabe: zusätzlich Mails lesen und kennzeichnen (Mail.ReadWrite). Nur, wenn das Büro es ausdrücklich erlaubt. */
export const MS_SCOPES_LESEN = 'offline_access User.Read Mail.Send Mail.ReadWrite'
const MS_AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const GRAPH = 'https://graph.microsoft.com/v1.0'
/** Grenze für Anhänge im sendMail-Aufruf (Base64 bläht um ~1/3 auf, Graph-Anfragen sind begrenzt) */
export const MAX_ANHANG_BYTES = 2_800_000

export function msClientId(): string | undefined { return process.env.MS_CLIENT_ID || undefined }
export function msClientSecret(): string | undefined { return process.env.MS_CLIENT_SECRET || undefined }
export function msKonfiguriert(): boolean { return !!(msClientId() && msClientSecret()) }

/** Zentrale Rückkehr-Adresse (muss in der Microsoft-App eingetragen sein). */
export function msRedirectUri(): string {
  const basis = (process.env.MS_REDIRECT_BASE || 'https://scaffoldos.de').replace(/\/+$/, '')
  return `${basis}/api/microsoft/callback`
}

/** Erlaubte Instanz-Domain für die Rückleitung (verhindert offene Weiterleitungen). */
export function msErlaubteDomain(): string {
  return (process.env.PROVISION_BASE_DOMAIN || 'scaffoldos.de').toLowerCase()
}

export function hostErlaubt(host: string): boolean {
  const h = host.toLowerCase()
  const d = msErlaubteDomain()
  if (!/^[a-z0-9.-]+$/.test(h)) return false
  return h === d || h.endsWith(`.${d}`)
}

// ─── signierter state ───────────────────────────────────────
export interface MsState { h: string; n: string; u: string; g: boolean; t: number; /** Lesezugriff (Mail.ReadWrite) angefragt */ l?: boolean }

function b64u(s: string | Buffer): string {
  return Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function unb64u(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}
function signatur(daten: string, secret: string): string {
  return b64u(crypto.createHmac('sha256', secret).update(daten).digest())
}

export function stateErzeugen(s: MsState, secret: string): string {
  const daten = b64u(JSON.stringify(s))
  return `${daten}.${signatur(daten, secret)}`
}

/** Prüft Signatur und Alter (max. 15 Minuten). Gibt null bei jedem Fehler. */
export function stateLesen(state: string, secret: string, jetzt = Date.now()): MsState | null {
  try {
    const [daten, sig] = String(state).split('.')
    if (!daten || !sig) return null
    const erwartet = signatur(daten, secret)
    const a = Buffer.from(sig), b = Buffer.from(erwartet)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    const s = JSON.parse(unb64u(daten).toString('utf8')) as MsState
    if (typeof s?.h !== 'string' || typeof s?.n !== 'string' || typeof s?.u !== 'string' || typeof s?.t !== 'number') return null
    if (jetzt - s.t > 15 * 60 * 1000 || s.t - jetzt > 60 * 1000) return null
    return s
  } catch { return null }
}

export function authUrl(state: string, loginHint?: string, lesen = false): string {
  const p = new URLSearchParams({
    client_id: msClientId()!,
    response_type: 'code',
    redirect_uri: msRedirectUri(),
    response_mode: 'query',
    scope: lesen ? MS_SCOPES_LESEN : MS_SCOPES,
    state,
    prompt: 'select_account',
  })
  if (loginHint) p.set('login_hint', loginHint)
  return `${MS_AUTH}/authorize?${p.toString()}`
}

// ─── Token ──────────────────────────────────────────────────
interface TokenAntwort { access_token: string; refresh_token?: string; expires_in?: number }

async function tokenAnfrage(form: Record<string, string>, scope: string = MS_SCOPES): Promise<TokenAntwort> {
  const res = await fetch(`${MS_AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: msClientId()!, client_secret: msClientSecret()!, scope, ...form }).toString(),
  })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok || !j.access_token) {
    throw new Error(j.error_description ? String(j.error_description).split('\r\n')[0] : `Microsoft-Anmeldung fehlgeschlagen (${res.status})`)
  }
  return j as TokenAntwort
}

export function codeTauschen(code: string): Promise<TokenAntwort> {
  return tokenAnfrage({ grant_type: 'authorization_code', code, redirect_uri: msRedirectUri() })
}

export function tokenErneuern(refreshToken: string, scope: string = MS_SCOPES): Promise<TokenAntwort> {
  return tokenAnfrage({ grant_type: 'refresh_token', refresh_token: refreshToken }, scope)
}

export async function profilLesen(accessToken: string): Promise<{ adresse: string; name: string }> {
  const res = await fetch(`${GRAPH}/me?$select=mail,userPrincipalName,displayName`, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!res.ok) throw new Error(`Microsoft-Profil nicht lesbar (${res.status})`)
  const j: any = await res.json()
  const adresse = String(j.mail || j.userPrincipalName || '').trim()
  if (!adresse) throw new Error('Microsoft hat keine E-Mail-Adresse geliefert.')
  return { adresse, name: String(j.displayName || '') }
}

// ─── Versand ────────────────────────────────────────────────
export interface MailAnhang { filename: string; content: Buffer | string }
export interface MailNachricht {
  to: string[]; subject: string; html: string
  attachments?: MailAnhang[]
  bcc?: string[]
  replyTo?: string
  from?: string // wird bei Microsoft ignoriert: Absender ist immer das verbundene Postfach
}

function base64Von(inhalt: Buffer | string): string {
  return Buffer.isBuffer(inhalt) ? inhalt.toString('base64') : String(inhalt)
}

/** Baut den Body für POST /me/sendMail. */
export function graphBody(n: MailNachricht): Record<string, unknown> {
  const adressen = (liste: string[]) => liste.map((a) => ({ emailAddress: { address: a } }))
  const anhaenge = (n.attachments || []).map((a) => ({
    '@odata.type': '#microsoft.graph.fileAttachment',
    name: a.filename,
    contentType: /\.pdf$/i.test(a.filename) ? 'application/pdf' : 'application/octet-stream',
    contentBytes: base64Von(a.content),
  }))
  return {
    message: {
      subject: n.subject,
      body: { contentType: 'HTML', content: n.html },
      toRecipients: adressen(n.to),
      ...(n.bcc?.length ? { bccRecipients: adressen(n.bcc) } : {}),
      ...(n.replyTo ? { replyTo: adressen([n.replyTo]) } : {}),
      ...(anhaenge.length ? { attachments: anhaenge } : {}),
    },
    saveToSentItems: true,
  }
}

export function anhangGroesse(n: MailNachricht): number {
  return (n.attachments || []).reduce((s, a) => s + (Buffer.isBuffer(a.content) ? a.content.length : Math.floor(String(a.content).length * 0.75)), 0)
}

export interface MsKonto { id: string; email_address: string; ms_refresh_token: string | null }

const sbUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const sbHeaders = () => {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY!
  return { 'Content-Type': 'application/json', apikey: k, Authorization: `Bearer ${k}` }
}

/** Das gemeinsame Firmen-Postfach (info@ …) mit Microsoft-Verbindung, falls vorhanden. */
export async function firmenKontoLesen(): Promise<MsKonto | null> {
  try {
    if (!msKonfiguriert()) return null
    const res = await fetch(`${sbUrl()}/rest/v1/email_accounts?provider=eq.microsoft&employee_id=is.null&select=id,email_address,ms_refresh_token&order=created_at.asc&limit=1`, { headers: sbHeaders() })
    if (!res.ok) return null // Spalte provider fehlt (SQL noch nicht eingespielt) → wie "nicht verbunden"
    const rows = await res.json()
    return rows?.[0]?.ms_refresh_token ? rows[0] : null
  } catch { return null }
}

/** Sendet über das verbundene Konto. Rückgabe im Resend-Format { data, error }. */
export async function sendeUeberMicrosoft(konto: MsKonto, n: MailNachricht): Promise<{ data: { id: string } | null; error: { message: string } | null }> {
  try {
    if (anhangGroesse(n) > MAX_ANHANG_BYTES) {
      return { data: null, error: { message: 'Der Anhang ist für den Versand über Microsoft zu groß (über ca. 2,8 MB). Bitte kleineren Anhang wählen.' } }
    }
    const alt = entschluesseln(konto.ms_refresh_token!)
    let token: TokenAntwort
    try { token = await tokenErneuern(alt) }
    catch (e: any) {
      return { data: null, error: { message: `Die Microsoft-Verbindung ist abgelaufen oder wurde widerrufen (${e.message}). Bitte unter „E-Mail" neu verbinden.` } }
    }
    if (token.refresh_token && token.refresh_token !== alt) {
      // Microsoft rotiert den Refresh-Token: neuen Wert sofort ablegen (Fehler hier dürfen den Versand nicht verhindern)
      fetch(`${sbUrl()}/rest/v1/email_accounts?id=eq.${konto.id}`, {
        method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ ms_refresh_token: verschluesseln(token.refresh_token) }),
      }).catch(() => {})
    }
    const res = await fetch(`${GRAPH}/me/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(graphBody(n)),
    })
    if (!res.ok) {
      const j: any = await res.json().catch(() => ({}))
      return { data: null, error: { message: `Microsoft-Versand fehlgeschlagen (${res.status}): ${String(j?.error?.message || '').slice(0, 200)}` } }
    }
    return { data: { id: 'microsoft' }, error: null }
  } catch (e: any) {
    return { data: null, error: { message: e?.message || 'Microsoft-Versand fehlgeschlagen' } }
  }
}


/**
 * Zugriffstoken zum LESEN des Postfachs (Mail.ReadWrite). Wirft einen deutschen Fehlertext, wenn die Verbindung
 * nur zum Senden freigegeben wurde oder abgelaufen ist. Der rotierte Refresh-Token wird sofort abgelegt.
 */
export async function lesetokenHolen(konto: MsKonto): Promise<string> {
  const alt = entschluesseln(konto.ms_refresh_token!)
  let token: TokenAntwort
  try { token = await tokenErneuern(alt, MS_SCOPES_LESEN) }
  catch { throw new Error('LESEN_NICHT_FREIGEGEBEN') }
  if (token.refresh_token && token.refresh_token !== alt) {
    await fetch(`${sbUrl()}/rest/v1/email_accounts?id=eq.${konto.id}`, {
      method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ ms_refresh_token: verschluesseln(token.refresh_token) }),
    }).catch(() => {})
  }
  return token.access_token
}
