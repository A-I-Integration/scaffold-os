import { ladeMailSignaturHtml, haengeSignaturAn } from '@/lib/mail-signatur'
import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { freieAnhaengeAusBody } from '@/lib/mail-anhaenge'
import { MAIL_PRUEFUNG, abPdfName } from '@/lib/freies-angebot'

// ============================================================
// SCAFFOLD OS – Auftragsbestätigung zum Freien Angebot per E-Mail an den Kunden (Admin + Disposition)
// POST JSON: id, to, betreff, nachricht, pdfBase64 (im Browser mit dem Dokumenten-Layout erzeugt), absender_id?
// Nur für angenommene Angebote mit Nummer der Auftragsbestätigung. Gesendet wird nur auf ausdrücklichen Klick.
// Nach erfolgreichem Versand wird der Versand im E-Mail-Protokoll abgelegt (keine neue Datenbank-Spalte nötig).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const MAX_PDF = 12 * 1024 * 1024

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  const to = String(b?.to ?? '').trim()
  if (!MAIL_PRUEFUNG.test(to)) return fehler('Bitte eine gültige E-Mail-Adresse eintragen.')
  const betreff = String(b.betreff ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
  const nachricht = String(b.nachricht ?? '').replace(/\u0000/g, '').trim().slice(0, 6000)
  if (!betreff || !nachricht) return fehler('Betreff und Text dürfen nicht leer sein.')
  const roh = String(b.pdfBase64 ?? '')
  const pdf = roh.includes(',') ? roh.slice(roh.indexOf(',') + 1) : roh
  if (!pdf || !/^[A-Za-z0-9+/=\s]+$/.test(pdf)) return fehler('Die PDF der Auftragsbestätigung fehlt.')
  if (pdf.length * 0.75 > MAX_PDF) return fehler('Die PDF der Auftragsbestätigung ist zu groß.')
  const frei = freieAnhaengeAusBody(b.freieAnhaenge)
  if (!frei.ok) return fehler(frei.fehler)
  try {
    const r = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}&select=id,nummer,status,customer_id,project_id,ab_nummer`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (/PGRST205|schema cache|does not exist|ab_nummer/i.test(t)) return fehler('Die Datenbank-Erweiterung für Annahme und Auftragsbestätigung fehlt noch (SQL phase-176-freie-angebote-auftrag.sql ausführen).', 503); throw new Error(t) }
    const a = (await r.json())[0]
    if (!a) return fehler('Angebot nicht gefunden.', 404)
    if (a.status !== 'angenommen') return fehler('Die Auftragsbestätigung gibt es erst, wenn das Angebot angenommen ist.')
    if (!a.ab_nummer) return fehler('Für dieses Angebot ist noch keine Nummer der Auftragsbestätigung vergeben.')

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) return fehler('E-Mail-Versand ist nicht eingerichtet.', 503)
    const dateiname = abPdfName(a.ab_nummer)
    const html = haengeSignaturAn(`<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>${esc(nachricht).replace(/\n/g, '<br>')}</p></div>`, await ladeMailSignaturHtml())
    const resend = await mailClient(apiKey, 'angebot', b.absender_id)
    const { data, error } = await resend.emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [to], subject: betreff, html, attachments: [{ filename: dateiname, content: pdf.replace(/\s/g, '') }, ...frei.anhaenge],
    })
    if (error) throw new Error(error.message)

    try {
      let anhangPfad: string | null = `email-log/${crypto.randomUUID()}.pdf`
      const up = await fetch(`${url}/storage/v1/object/project-media/${anhangPfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' }, body: Buffer.from(pdf.replace(/\s/g, ''), 'base64') })
      if (!up.ok) anhangPfad = null
      const basis = { project_id: a.project_id || null, invoice_number: null, type: 'angebot', to_email: to, subject: betreff, resend_id: (data as { id?: string } | null)?.id || null }
      const voll = { ...basis, body_html: html, attachment_path: anhangPfad, attachment_name: anhangPfad ? dateiname : null }
      const log = await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ ...voll, customer_id: a.customer_id || null, sent_by: rolle.userId, sent_from: process.env.MAIL_FROM || null }) })
      if (!log.ok) await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(voll) })
    } catch { /* Protokoll optional */ }

    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/ab-senden') }
}
