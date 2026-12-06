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

import { firmenKontoLesen, sendeUeberMicrosoft, type MailNachricht } from './microsoft-mail'

type SendeErgebnis = { data: any; error: { message: string } | null }

/** true, wenn irgendein Versandweg (Microsoft-Postfach oder Resend-Schlüssel) vorhanden ist. */
export async function mailVersandMoeglich(): Promise<boolean> {
  if (process.env.RESEND_API_KEY) return true
  return !!(await firmenKontoLesen())
}

/** Drop-in für `new Resend(apiKey)`. */
export async function mailClient(apiKey?: string): Promise<{ emails: { send: (n: any) => Promise<SendeErgebnis> } }> {
  const konto = await firmenKontoLesen()
  return {
    emails: {
      async send(n: any): Promise<SendeErgebnis> {
        if (konto) return sendeUeberMicrosoft(konto, n as MailNachricht)
        if (!apiKey) return { data: null, error: { message: 'Kein E-Mail-Versand eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).' } }
        const { Resend } = await import('resend')
        return (await new Resend(apiKey).emails.send(n)) as SendeErgebnis
      },
    },
  }
}
