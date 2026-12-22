// ============================================================
// SCAFFOLD OS – Signatur unter E-Mails an Kunden (Angebot, Rechnung, Auftragsbestätigung): Logo und Anschrift der Firma.
// Eingestellt im Dokumenten-Maker (Einstellungen → Dokumente, „E-Mail-Signatur“). Ist nichts eingestellt, ändert sich keine Mail.
// Das Logo kommt als Bild-Link aus dem öffentlichen Speicher; manche Mailprogramme zeigen es erst nach „Bilder laden“.
// ============================================================

import { normalisiereLayout, type DokumentLayout } from '@/lib/dokument-layout'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Zeilen der Signatur: der eigene Text, sonst Name, Anschrift, Telefon, E-Mail, Webseite aus den Firmendaten. */
export function signaturZeilen(layout: DokumentLayout, cs: Record<string, unknown>): string[] {
  const eigen = layout.mailsignatur.text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean)
  if (eigen.length) return eigen
  const s = (k: string) => (typeof cs[k] === 'string' ? (cs[k] as string).trim() : '')
  return [
    s('company_name'),
    [s('street'), [s('zip'), s('city')].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    [s('phone') ? 'Tel. ' + s('phone') : '', s('email')].filter(Boolean).join(' • '),
    s('website'),
  ].filter(Boolean)
}

/** HTML-Block der Signatur; leer, wenn sie nicht eingeschaltet ist oder nichts zu zeigen hat. */
export function signaturHtml(layout: DokumentLayout | null, cs: Record<string, unknown>, supabaseUrl: string): string {
  if (!layout || !layout.mailsignatur.an) return ''
  const zeilen = signaturZeilen(layout, cs)
  const logo = layout.logo.pfad ? `${supabaseUrl}/storage/v1/object/public/project-media/${layout.logo.pfad}` : ''
  if (!zeilen.length && !logo) return ''
  const name = typeof cs.company_name === 'string' ? cs.company_name : ''
  return `<div style="margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-family:Arial,sans-serif;font-size:13px;line-height:1.5;color:#334155">`
    + (logo ? `<img src="${esc(logo)}" alt="${esc(name)}" style="display:block;max-height:60px;max-width:220px;margin-bottom:8px">` : '')
    + zeilen.map((z) => esc(z)).join('<br>')
    + `</div>`
}

/** Setzt die Signatur ans Ende der Mail (vor das schließende </div> des Rahmens, sonst dahinter). */
export function haengeSignaturAn(html: string, signatur: string): string {
  if (!signatur) return html
  const i = html.lastIndexOf('</div>')
  return i >= 0 && html.slice(i + 6).trim() === '' ? html.slice(0, i) + signatur + html.slice(i) : html + signatur
}

/** Lädt Layout und Firmendaten und liefert die Signatur als HTML. Jeder Fehler (z. B. Spalte fehlt) ergibt '' – die Mail geht dann unverändert raus. */
export async function ladeMailSignaturHtml(): Promise<string> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
    const res = await fetch(`${url}/rest/v1/company_settings?select=*&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' })
    if (!res.ok) return ''
    const row = ((await res.json()) as Record<string, unknown>[])[0]
    if (!row || !row.dokument_layout) return ''
    return signaturHtml(normalisiereLayout(row.dokument_layout), row, url)
  } catch { return '' }
}
