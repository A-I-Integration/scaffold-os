import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse, pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { istGueltigeEmail } from '@/lib/email-verlauf'
import { textZuHtml } from '@/lib/email-kunde'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { anhangName, freieAnhaengeAusBody } from '@/lib/mail-anhaenge'
import { MAX_DOKUMENTE, pruefeDokumentAnhaenge } from '@/lib/genehmigung-anfrage'

// ============================================================
// SCAFFOLD OS – Mail aus einer Anfrage an eine Firma (z. B. Genehmigung anfragen)
//
// POST /api/anfragen/[projektId]/mail
//   { to, subject, text, dokumentIds?: string[], freieAnhaenge?: [{ name, content(Base64) }], absender_id? }
//   dokumentIds = Dokumente DIESER Anfrage (project_media); sie werden hier aus der Ablage geladen und angehängt.
//   Dokumente anderer Projekte werden abgelehnt.
//
// Die Mail wird mit der Anfrage gespeichert (email_log.project_id) und, wenn die Anfrage einen Kunden hat, auch mit diesem.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f-]{36}$/i
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function POST(req: NextRequest, { params }: { params: Promise<{ projektId: string }> }) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  const { projektId } = await params
  try {
    if (!UUID.test(projektId)) return fehler('Ungültige Anfrage-ID.')
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) return fehler('E-Mail-Versand nicht eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).', 503)

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return fehler('Ungültige Anfrage.')
    const to = String(body.to || '').trim()
    const subject = String(body.subject || '').trim()
    const text = String(body.text || '')
    const ids: string[] = Array.isArray(body.dokumentIds) ? [...new Set(body.dokumentIds.map(String))] as string[] : []
    if (!istGueltigeEmail(to)) return fehler('Bitte eine gültige Empfänger-Adresse angeben.')
    if (!subject || subject.length > 200) return fehler('Betreff fehlt oder ist zu lang (max. 200 Zeichen).')
    if (!text.trim() || text.length > 20000) return fehler('Nachricht fehlt oder ist zu lang.')
    if (ids.length > MAX_DOKUMENTE || ids.some((i) => !UUID.test(i))) return fehler('Ungültige Dokument-Auswahl.')
    const freie = freieAnhaengeAusBody(body.freieAnhaenge)
    if (!freie.ok) return fehler(freie.fehler)

    // Anfrage muss existieren
    const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}&select=id,name,customer_id`, { headers })
    if (!pRes.ok) throw new Error(await pRes.text())
    const projekt = (await pRes.json())?.[0]
    if (!projekt) return fehler('Anfrage nicht gefunden.', 404)

    // Dokumente: müssen zu DIESER Anfrage gehören
    const dokumente: { filename: string; content: string }[] = []
    if (ids.length) {
      const mRes = await fetch(`${url}/rest/v1/project_media?id=in.(${ids.join(',')})&project_id=eq.${projektId}&select=id,file_name,storage_path`, { headers })
      if (!mRes.ok) throw new Error(await mRes.text())
      const zeilen: { id: string; file_name: string; storage_path: string }[] = await mRes.json()
      if (zeilen.length !== ids.length) return fehler('Ein gewähltes Dokument gehört nicht zu dieser Anfrage.', 403)
      const geladen: { name: string; bytes: number; base64: string }[] = []
      for (const z of zeilen) {
        if (!z.storage_path || z.storage_path.includes('..')) return fehler('Ungültiger Dateipfad.')
        const f = await fetch(`${url}/storage/v1/object/project-media/${z.storage_path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
        if (!f.ok) return fehler(`„${anhangName(z.file_name)}“ konnte nicht aus der Ablage geladen werden.`, 502)
        const buf = Buffer.from(await f.arrayBuffer())
        geladen.push({ name: anhangName(z.file_name), bytes: buf.length, base64: buf.toString('base64') })
      }
      const pruef = pruefeDokumentAnhaenge(geladen.map((g) => ({ name: g.name, bytes: g.bytes })))
      if (pruef) return fehler(pruef, 413)
      for (const g of geladen) dokumente.push({ filename: g.name, content: g.base64 })
    }

    const alle = [...dokumente, ...freie.anhaenge]
    const from = process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>'
    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #f59e0b;">SCAFFOLD OS</h2>
        ${textZuHtml(text)}
      </div>`
    const namenHtml = alle.length ? `<p style="font-size:12px;color:#666">Anhänge: ${alle.map((a) => esc(a.filename)).join(', ')}</p>` : ''

    const resend = await mailClient(apiKey, 'sonstiges', body.absender_id)
    const { data, error } = await resend.emails.send({ from, to: [to], subject, html: htmlBody, attachments: alle.length ? alle : undefined })
    if (error) throw new Error(error.message)

    // Protokoll – ein Fehler hier macht den erfolgreichen Versand nicht rückgängig
    let protokolliert = true
    try {
      const logRes = await fetch(`${url}/rest/v1/email_log`, {
        method: 'POST', headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          customer_id: projekt.customer_id || null, project_id: projektId, sent_by: rolle.userId, sent_from: from,
          type: 'frei', to_email: to, subject, resend_id: data?.id || null, body_html: htmlBody + namenHtml,
          attachment_name: alle[0]?.filename ?? null,
        }),
      })
      if (!logRes.ok) { protokolliert = false; console.error('[Anfrage-Mail] Protokoll:', await logRes.text()) }
    } catch (e) { protokolliert = false; console.error('[Anfrage-Mail] Protokollierung fehlgeschlagen:', e) }

    return NextResponse.json({ success: true, id: data?.id, protokolliert })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
