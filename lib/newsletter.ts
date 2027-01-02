// ============================================================
// SCAFFOLD OS – Newsletter: reine Logik (Prüfung, Empfänger, Mail-Text)
// Tabellen/Spalten: SQL phase-248. Versand nur mit vermerkter Einwilligung und ohne Abmeldung.
// ============================================================

export const MAX_BATCH = 20
export const MAX_EMPFAENGER = 2000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const istUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export const istMail = (v: unknown): v is string => typeof v === 'string' && v.length <= 200 && MAIL.test(v.trim())

export function pruefeKampagne(roh: unknown): { ok: true; betreff: string; text: string } | { ok: false; fehler: string } {
  const b = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const betreff = String(b.betreff ?? '').trim()
  const text = String(b.text ?? '').trim()
  if (betreff.length < 3) return { ok: false, fehler: 'Bitte einen Betreff mit mindestens 3 Zeichen eingeben.' }
  if (betreff.length > 150) return { ok: false, fehler: 'Der Betreff ist zu lang (höchstens 150 Zeichen).' }
  if (text.length < 10) return { ok: false, fehler: 'Bitte einen Text mit mindestens 10 Zeichen eingeben.' }
  if (text.length > 10000) return { ok: false, fehler: 'Der Text ist zu lang (höchstens 10.000 Zeichen).' }
  return { ok: true, betreff, text }
}

export type AusschlussGrund = 'keine_einwilligung' | 'abgemeldet' | 'keine_email' | 'inaktiv'
export const AUSSCHLUSS_TEXT: Record<AusschlussGrund, string> = {
  keine_einwilligung: 'keine Einwilligung vermerkt',
  abgemeldet: 'hat sich abgemeldet',
  keine_email: 'keine gültige E-Mail-Adresse',
  inaktiv: 'Kunde ist inaktiv',
}

export interface EmpfaengerKunde {
  email: string | null
  is_active: boolean | null
  newsletter_einwilligung_am: string | null
  newsletter_abgemeldet_am: string | null
}

/** null = darf den Newsletter bekommen; sonst der Grund. Reihenfolge: Abmeldung zuerst (wichtigster Grund). */
export function ausschlussGrund(k: EmpfaengerKunde): AusschlussGrund | null {
  if (k.newsletter_abgemeldet_am) return 'abgemeldet'
  if (!k.newsletter_einwilligung_am) return 'keine_einwilligung'
  if (k.is_active === false) return 'inaktiv'
  if (!istMail(k.email)) return 'keine_email'
  return null
}

export function zaehleAusschluesse(liste: EmpfaengerKunde[]): Record<AusschlussGrund, number> {
  const z: Record<AusschlussGrund, number> = { keine_einwilligung: 0, abgemeldet: 0, keine_email: 0, inaktiv: 0 }
  for (const k of liste) { const g = ausschlussGrund(k); if (g) z[g]++ }
  return z
}

export const abmeldeUrl = (basis: string, token: string) => `${basis.replace(/\/$/, '')}/abmelden?t=${encodeURIComponent(token)}`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Absätze (Leerzeile) und Zeilenumbrüche aus dem Textfeld; alles andere wird maskiert. */
export function textZuHtml(text: string): string {
  return text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((a) => `<p style="margin:0 0 14px">${esc(a.trim()).replace(/\n/g, '<br>')}</p>`).join('')
}

/** Anbieterangaben für die Fußzeile aus den Firmendaten; leere Angaben entfallen. */
export function anbieterZeilen(f: { company_name?: string | null; street?: string | null; zip?: string | null; city?: string | null; handelsregister?: string | null; geschaeftsfuehrer?: string | null; ust_id?: string | null }): string[] {
  const t = (v: string | null | undefined) => String(v ?? '').trim()
  const ort = [t(f.zip), t(f.city)].filter(Boolean).join(' ')
  return [
    t(f.company_name),
    [t(f.street), ort].filter(Boolean).join(', '),
    t(f.geschaeftsfuehrer) ? `Geschäftsführer: ${t(f.geschaeftsfuehrer)}` : '',
    t(f.handelsregister),
    t(f.ust_id) ? `USt-IdNr.: ${t(f.ust_id)}` : '',
  ].filter(Boolean)
}

export function newsletterHtml(opt: { text: string; anbieter: string[]; abmeldeUrl: string }): string {
  const firma = opt.anbieter[0] || ''
  return `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#1d1d1f; font-size:15px; line-height:1.55;">
${textZuHtml(opt.text)}
<hr style="border:none;border-top:1px solid #e5e5ea;margin:28px 0 12px">
<p style="color:#86868b;font-size:12px;margin:0 0 8px">
Sie erhalten diese E-Mail, weil Sie dem Erhalt von Informationen${firma ? ` von ${esc(firma)}` : ''} zugestimmt haben.
<a href="${esc(opt.abmeldeUrl)}" style="color:#86868b">Hier abmelden</a>
</p>
${opt.anbieter.length ? `<p style="color:#86868b;font-size:12px;margin:0">${opt.anbieter.map(esc).join('<br>')}</p>` : ''}
</div>`
}

/** Betreff mit Kundendaten ist nicht vorgesehen; Betreff zeilenumbruchfrei machen (Header-Injection vermeiden). */
export const betreffSauber = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()
