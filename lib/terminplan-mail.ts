// ============================================================
// SCAFFOLD OS – E-Mail-Hinweise aus dem Terminplan
//  • Einladung: wer zu einem Termin eingeladen wird, bekommt eine Mail mit Datum, Zeit, Ort und Link zum Kalender.
//  • Rückmeldung: wer den Termin angelegt hat, erfährt per Mail, wer zugesagt, abgesagt oder eine andere Zeit vorgeschlagen hat.
// Versand über das Firmenpostfach (Microsoft), sonst Resend – wie die übrigen Mails der App. Fehler werden nie nach außen
// geworfen: eine Mail darf das Speichern nicht verhindern. Ohne eingerichteten Versand passiert still nichts.
// ============================================================
import { ANTWORT_TEXT, zeitText, type Antwort, type KalenderTermin } from '@/lib/terminplan'

export interface Empfaenger { id: string; name: string; email: string | null }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const de = (iso: string) => iso.split('-').reverse().join('.')
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')

export function terminZeile(t: Pick<KalenderTermin, 'von' | 'bis' | 'ganztaegig' | 'von_zeit' | 'bis_zeit' | 'ort'>): string {
  const tage = t.von === t.bis ? de(t.von) : `${de(t.von)} – ${de(t.bis)}`
  return `${tage}, ${zeitText(t)}${t.ort ? `, ${t.ort}` : ''}`
}

/** Mail-Text der Einladung (reine Funktion, für Tests). */
export function einladungMail(t: KalenderTermin, von: string): { betreff: string; html: string; text: string } {
  const link = appUrl() ? `${appUrl()}/terminplan` : ''
  const zeile = terminZeile(t)
  const text = `${von} hat dich zu einem Termin eingeladen:\n\n${t.titel}\n${zeile}${t.beschreibung ? `\n\n${t.beschreibung}` : ''}\n\nBitte im Terminplan zusagen, absagen oder eine andere Zeit vorschlagen${link ? `: ${link}` : '.'}`
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px"><p>${esc(von)} hat dich zu einem Termin eingeladen:</p><p><b>${esc(t.titel)}</b><br>${esc(zeile)}</p>${t.beschreibung ? `<p>${esc(t.beschreibung).replace(/\n/g, '<br>')}</p>` : ''}<p>Bitte im Terminplan zusagen, absagen oder eine andere Zeit vorschlagen${link ? `: <a href="${link}">${link}</a>` : '.'}</p></div>`
  return { betreff: `Einladung: ${t.titel} (${de(t.von)})`, html, text }
}

/** Mail-Text der Rückmeldung an die Person, die den Termin angelegt hat. */
export function antwortMail(t: KalenderTermin, wer: string, antwort: Antwort, bemerkung: string | null): { betreff: string; html: string; text: string } {
  const link = appUrl() ? `${appUrl()}/terminplan` : ''
  const was = ANTWORT_TEXT[antwort]
  const text = `${wer}: ${was}\n\n${t.titel}\n${terminZeile(t)}${bemerkung ? `\n\nBemerkung: ${bemerkung}` : ''}${link ? `\n\n${link}` : ''}`
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px"><p><b>${esc(wer)}: ${esc(was)}</b></p><p>${esc(t.titel)}<br>${esc(terminZeile(t))}</p>${bemerkung ? `<p>Bemerkung: ${esc(bemerkung).replace(/\n/g, '<br>')}</p>` : ''}${link ? `<p><a href="${link}">${link}</a></p>` : ''}</div>`
  return { betreff: `${was}: ${t.titel} (${de(t.von)})`, html, text }
}

async function sende(an: string[], m: { betreff: string; html: string; text: string }): Promise<void> {
  if (!an.length) return
  try {
    const { mailClient } = await import('@/lib/mail-versand')
    const client = await mailClient(process.env.RESEND_API_KEY)
    const { error } = await client.emails.send({ from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>', to: an, subject: m.betreff, html: m.html, text: m.text })
    if (error) console.error('Terminplan-Mail:', error.message)
  } catch (e) { console.error('Terminplan-Mail:', (e as Error)?.message) }
}

/** Einladungen an neu hinzugekommene Teilnehmer (nur an die mit E-Mail-Adresse). */
export async function sendeEinladungen(t: KalenderTermin, von: string, neue: Empfaenger[]): Promise<void> {
  const an = neue.map((p) => p.email).filter((e): e is string => !!e && e.includes('@'))
  await sende(an, einladungMail(t, von))
}

/** Rückmeldung an die Person, die den Termin angelegt hat (nicht an sich selbst). */
export async function sendeAntwort(t: KalenderTermin, ersteller: Empfaenger | null, wer: string, antwort: Antwort, bemerkung: string | null): Promise<void> {
  if (!ersteller?.email) return
  await sende([ersteller.email], antwortMail(t, wer, antwort, bemerkung))
}
