import { ladeMailSignaturHtml, haengeSignaturAn } from '@/lib/mail-signatur'
import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { freieAnhaengeAusBody } from '@/lib/mail-anhaenge'
import { MAIL_PRUEFUNG, abPdfName } from '@/lib/freies-angebot'
import { setzeAbRuecklauf } from '@/lib/ab-ruecklauf'

// ============================================================
// SCAFFOLD OS – Auftragsbestätigung zum Aufmaß-Angebot per E-Mail an den Kunden (Admin + Disposition)
// POST JSON: to, betreff, nachricht, pdfBase64 (im Browser aus GET /api/auftragsbestaetigung/[projectId] erzeugt), absender_id?
// Nur wenn das Angebot angenommen ist und eine AB-Nummer vergeben wurde. Gesendet wird nur auf ausdrücklichen Klick.
// Danach: E-Mail-Protokoll, projects.data.abErstelltAm und der Rücklauf „beim Kunden“ (abRuecklauf.versendetAm).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const MAX_PDF = 12 * 1024 * 1024

export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const { projectId } = await params
  if (!UUID.test(projectId)) return fehler('Projekt ungültig.')
  const to = String(b?.to ?? '').trim()
  if (!MAIL_PRUEFUNG.test(to)) return fehler('Bitte eine gültige E-Mail-Adresse eintragen.')
  const betreff = String(b.betreff ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
  const nachricht = String(b.nachricht ?? '').replace(/\u0000/g, '').trim().slice(0, 6000)
  if (!betreff || !nachricht) return fehler('Betreff und Text dürfen nicht leer sein.')
  const roh = String(b.pdfBase64 ?? '')
  const pdf = (roh.includes(',') ? roh.slice(roh.indexOf(',') + 1) : roh).replace(/\s/g, '')
  if (!pdf || !/^[A-Za-z0-9+/=]+$/.test(pdf)) return fehler('Die PDF der Auftragsbestätigung fehlt.')
  if (pdf.length * 0.75 > MAX_PDF) return fehler('Die PDF der Auftragsbestätigung ist zu groß.')
  const frei = freieAnhaengeAusBody(b.freieAnhaenge)
  if (!frei.ok) return fehler(frei.fehler)
  try {
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=id,customer_id,data`, { headers, cache: 'no-store' })
    if (!r.ok) throw new Error(await r.text())
    const projekt = (await r.json())[0]
    if (!projekt) return fehler('Projekt nicht gefunden.', 404)
    const data = (projekt.data ?? {}) as Record<string, unknown>
    if (data.angebotsStatus !== 'angenommen') return fehler('Die Auftragsbestätigung gibt es erst, wenn das Angebot angenommen ist.')
    const abNummer = String(data.auftragsbestaetigungNr || '').trim()
    if (!abNummer) return fehler('Für diesen Auftrag ist noch keine Nummer der Auftragsbestätigung vergeben.')

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) return fehler('E-Mail-Versand ist nicht eingerichtet.', 503)
    const dateiname = abPdfName(abNummer)
    const html = haengeSignaturAn(`<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>${esc(nachricht).replace(/\n/g, '<br>')}</p></div>`, await ladeMailSignaturHtml())
    const resend = await mailClient(apiKey, 'angebot', b.absender_id)
    const { data: gesendet, error } = await resend.emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [to], subject: betreff, html, attachments: [{ filename: dateiname, content: pdf }, ...frei.anhaenge],
    })
    if (error) throw new Error(error.message)

    // Stand im Projekt: AB erstellt und beim Kunden (best effort, der Versand ist raus)
    const jetzt = new Date().toISOString()
    let abRuecklauf: Record<string, string> | null = null
    try {
      const basis = { ...data, abErstelltAm: typeof data.abErstelltAm === 'string' && data.abErstelltAm ? data.abErstelltAm : jetzt }
      const e = setzeAbRuecklauf(basis, 'versendet', jetzt)
      if (!('fehler' in e)) {
        const p = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}`, { method: 'PATCH', headers, body: JSON.stringify({ data: { ...basis, abRuecklauf: e.abRuecklauf } }) })
        if (p.ok) abRuecklauf = e.abRuecklauf
      }
    } catch { abRuecklauf = null }

    try {
      let anhangPfad: string | null = `email-log/${crypto.randomUUID()}.pdf`
      const up = await fetch(`${url}/storage/v1/object/project-media/${anhangPfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' }, body: Buffer.from(pdf, 'base64') })
      if (!up.ok) anhangPfad = null
      const basisLog = { project_id: projectId, invoice_number: null, type: 'angebot', to_email: to, subject: betreff, resend_id: (gesendet as { id?: string } | null)?.id || null }
      const voll = { ...basisLog, body_html: html, attachment_path: anhangPfad, attachment_name: anhangPfad ? dateiname : null }
      const log = await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ ...voll, customer_id: projekt.customer_id || null, sent_by: rolle.userId, sent_from: process.env.MAIL_FROM || null }) })
      if (!log.ok) await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(voll) })
    } catch { /* Protokoll optional */ }

    return NextResponse.json({ success: true, abErstelltAm: (jetzt), abRuecklauf })
  } catch (err) { return serverErrorResponse(err, 'auftragsbestaetigung senden') }
}
