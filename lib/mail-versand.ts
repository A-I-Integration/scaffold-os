// ============================================================
// SCAFFOLD OS – Gemeinsamer Mail-Versand für Kunden-Mails
//
// Gleiche Form wie der Resend-Client (`client.emails.send({...})` →
// { data, error }), damit die bestehenden Versand-Stellen nur den Client
// tauschen müssen:
//   • Ist ein Microsoft-Firmenpostfach verbunden → Versand von dort
//     (echte Absenderadresse, Ordner „Gesendet").
//   • Sonst → Resend wie bisher (MAIL_FROM).
// ============================================================

import { firmenKontoLesen, sendeUeberMicrosoft, type MailNachricht, type MsKonto } from './microsoft-mail'
import { leseZuordnung, waehleKonto, type AbsenderKonto, type Zweck } from './mail-absender'
import { entschluesseln } from './email-crypto'

type SendeErgebnis = { data: any; error: { message: string } | null }

const sbUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const sbHeaders = () => { const k = process.env.SUPABASE_SERVICE_ROLE_KEY!; return { 'Content-Type': 'application/json', apikey: k, Authorization: `Bearer ${k}` } }
type Konto = AbsenderKonto & { smtp_port?: number | null; smtp_secure?: boolean | null }

/** Das Postfach, das für diesen Zweck zugeordnet ist (E-Mail → Versand); null = Automatisch oder Zuordnung nicht lesbar. */
export async function zugeordnetesKonto(zweck: Zweck | undefined): Promise<Konto | null> {
  if (!zweck) return null
  try {
    const cs = await fetch(`${sbUrl()}/rest/v1/company_settings?select=mail_absender&limit=1`, { headers: sbHeaders() })
    if (!cs.ok) return null // Spalte fehlt (SQL phase-156 noch nicht eingespielt) → wie „Automatisch“
    const zuordnung = leseZuordnung(((await cs.json()) as { mail_absender?: unknown }[])[0]?.mail_absender)
    if (!zuordnung[zweck]) return null
    const res = await fetch(`${sbUrl()}/rest/v1/email_accounts?id=eq.${zuordnung[zweck]}&employee_id=is.null&select=*`, { headers: sbHeaders() })
    if (!res.ok) return null
    return waehleKonto(zuordnung, zweck, (await res.json()) as Konto[])
  } catch { return null }
}

/** Versand über den SMTP-Server eines verbundenen Postfachs. Rückgabe im Resend-Format { data, error }. */
export async function sendeUeberSmtp(konto: Konto, n: MailNachricht): Promise<SendeErgebnis> {
  try {
    const nodemailer = (await import('nodemailer')).default
    const transport = nodemailer.createTransport({ host: konto.smtp_host!, port: Number(konto.smtp_port) || 587, secure: konto.smtp_secure === true, auth: { user: konto.email_address, pass: entschluesseln(konto.encrypted_password!) } })
    const info = await transport.sendMail({
      from: konto.email_address, to: n.to, subject: n.subject, html: n.html,
      ...(n.bcc?.length ? { bcc: n.bcc } : {}), ...(n.replyTo ? { replyTo: n.replyTo } : {}),
      attachments: (n.attachments || []).map((a) => (Buffer.isBuffer(a.content) ? { filename: a.filename, content: a.content } : { filename: a.filename, content: String(a.content), encoding: 'base64' })),
    })
    return { data: { id: String(info?.messageId || '') }, error: null }
  } catch (e) {
    return { data: null, error: { message: `Der Versand über ${konto.email_address} ist fehlgeschlagen (${e instanceof Error ? e.message : 'unbekannter Fehler'}). Bitte das Postfach unter „E-Mail“ prüfen oder neu verbinden.` } }
  }
}
/** true, wenn irgendein Versandweg (Microsoft-Postfach oder Resend-Schlüssel) vorhanden ist. */
export async function mailVersandMoeglich(): Promise<boolean> {
  if (process.env.RESEND_API_KEY) return true
  if (await firmenKontoLesen()) return true
  // nur zugeordnete IMAP/SMTP-Postfächer verbunden: auch das ist ein Versandweg
  return !!((await zugeordnetesKonto('rechnung')) || (await zugeordnetesKonto('angebot')) || (await zugeordnetesKonto('sonstiges')))
}

/**
 * Drop-in für `new Resend(apiKey)`. Mit `zweck` sendet das dafür zugeordnete Postfach (E-Mail → Versand);
 * ohne Zuordnung gilt wie bisher: das zuerst verbundene Microsoft-Postfach, sonst Resend.
 * Schlägt der Versand über das zugeordnete Postfach fehl, wird NICHT heimlich über einen anderen Absender gesendet.
 */
export async function mailClient(apiKey?: string, zweck?: Zweck): Promise<{ emails: { send: (n: any) => Promise<SendeErgebnis> } }> {
  const gewaehlt = await zugeordnetesKonto(zweck)
  const konto = gewaehlt ? null : await firmenKontoLesen()
  return {
    emails: {
      async send(n: any): Promise<SendeErgebnis> {
        if (gewaehlt) return (gewaehlt.provider || 'imap') === 'microsoft' ? sendeUeberMicrosoft(gewaehlt as MsKonto, n as MailNachricht) : sendeUeberSmtp(gewaehlt, n as MailNachricht)
        if (konto) return sendeUeberMicrosoft(konto, n as MailNachricht)
        if (!apiKey) return { data: null, error: { message: 'Kein E-Mail-Versand eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).' } }
        const { Resend } = await import('resend')
        return (await new Resend(apiKey).emails.send(n)) as SendeErgebnis
      },
    },
  }
}
