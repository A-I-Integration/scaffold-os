// ============================================================
// SCAFFOLD OS – Mail ablegen: reine Hilfsfunktionen (Prüfung, Aufbereitung)
// Eine abgelegte Mail steht in email_log mit type 'abgelegt'.
// ============================================================

export const ABLAGE_MAX_BYTE = 10 * 1024 * 1024
export const ABLAGE_MAX_TEXT = 50_000
export const ERLAUBTE_ENDUNGEN = ['eml', 'msg', 'pdf', 'png', 'jpg', 'jpeg', 'docx', 'xlsx', 'txt'] as const
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Richtung = 'gesendet' | 'erhalten'

export interface AblageEingabe {
  project_id?: unknown
  customer_id?: unknown
  richtung?: unknown
  gegenseite?: unknown
  adresse?: unknown
  betreff?: unknown
  text?: unknown
  datum?: unknown
  dateiName?: unknown
}

export interface AblageZeile {
  project_id: string
  customer_id: string | null
  type: 'abgelegt'
  richtung: Richtung
  gegenseite: string | null
  to_email: string
  subject: string
  text_inhalt: string
  body_html: string
  sent_at: string
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

/** Klartext sicher als HTML darstellen (für die Vorschau im Verlauf). */
export function textZuHtml(text: string): string {
  return `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap;word-break:break-word">${esc(text)}</div>`
}

/** Dateiendung klein, ohne Punkt; null wenn nicht erlaubt. */
export function endungVon(name: string): string | null {
  const m = /\.([A-Za-z0-9]{2,5})$/.exec(String(name || ''))
  const e = m ? m[1].toLowerCase() : ''
  return (ERLAUBTE_ENDUNGEN as readonly string[]).includes(e) ? e : null
}

/** Dateiname ohne Pfad und Sonderzeichen (für Anzeige). */
export function sauberDateiname(name: string): string {
  return String(name || 'Datei').split(/[\\/]/).pop()!.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Datei'
}

/** Prüft die Eingabe und macht daraus eine Zeile für email_log. Fehler als Text (ein Satz, deutsch). */
export function pruefeAblage(e: AblageEingabe, jetzt: Date = new Date()): { ok: true; zeile: AblageZeile } | { ok: false; fehler: string } {
  const projectId = String(e.project_id ?? '')
  if (!UUID.test(projectId)) return { ok: false, fehler: 'Das Projekt fehlt oder ist ungültig.' }
  const customerRaw = e.customer_id == null || e.customer_id === '' ? null : String(e.customer_id)
  if (customerRaw && !UUID.test(customerRaw)) return { ok: false, fehler: 'Der Kunde ist ungültig.' }
  const richtung = e.richtung === 'erhalten' ? 'erhalten' : e.richtung === 'gesendet' ? 'gesendet' : null
  if (!richtung) return { ok: false, fehler: 'Bitte angeben, ob die Mail gesendet oder erhalten wurde.' }
  const betreff = String(e.betreff ?? '').trim().slice(0, 300)
  if (!betreff) return { ok: false, fehler: 'Bitte einen Betreff eintragen.' }
  const text = String(e.text ?? '').slice(0, ABLAGE_MAX_TEXT)
  const gegenseite = String(e.gegenseite ?? '').trim().slice(0, 200) || null
  const adresse = String(e.adresse ?? '').trim().slice(0, 200)
  if (!gegenseite && !adresse) return { ok: false, fehler: 'Bitte die Gegenseite (Name oder E-Mail-Adresse) eintragen.' }
  let sentAt = jetzt
  if (e.datum != null && String(e.datum).trim() !== '') {
    const d = new Date(String(e.datum))
    if (Number.isNaN(d.getTime())) return { ok: false, fehler: 'Das Datum ist ungültig.' }
    if (d.getTime() > jetzt.getTime() + 86_400_000) return { ok: false, fehler: 'Das Datum liegt in der Zukunft.' }
    sentAt = d
  }
  return {
    ok: true,
    zeile: {
      project_id: projectId,
      customer_id: customerRaw,
      type: 'abgelegt',
      richtung,
      gegenseite,
      to_email: adresse || gegenseite || '-',
      subject: betreff,
      text_inhalt: text,
      body_html: textZuHtml(text),
      sent_at: sentAt.toISOString(),
    },
  }
}

export const RICHTUNG_LABEL: Record<string, string> = { gesendet: '📤 Gesendet', erhalten: '📥 Erhalten' }
