import { ladeMailSignaturHtml, haengeSignaturAn } from '@/lib/mail-signatur'
import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { ladeProjektAnlagen } from '@/lib/projekt-anlage'
import { LINK_TAGE, MAIL_PRUEFUNG, pdfName } from '@/lib/freies-angebot'

// ============================================================
// SCAFFOLD OS – Freies Angebot per E-Mail versenden (Admin + Disposition)
// POST JSON: id, to, betreff, nachricht, pdfBase64 (im Browser mit dem Dokumenten-Layout erzeugt), absender_id?, mitLink?
// mitLink (Standard an): Die Mail enthält einen Link, über den der Kunde das Angebot ohne Login ansehen, annehmen oder ablehnen kann.
// Der Link gilt 60 Tage; ein erneuter Versand verlängert ihn.
// Hat das Angebot eine Anlage (phase-200), wird sie als zweiter Anhang mitgeschickt.
// Gesendet wird nur auf ausdrücklichen Klick. Erst nach erfolgreichem Versand wird das Angebot als „versendet“ markiert
// und der Versand im E-Mail-Protokoll abgelegt.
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
  if (!pdf || !/^[A-Za-z0-9+/=\s]+$/.test(pdf)) return fehler('Die Angebots-PDF fehlt.')
  if (pdf.length * 0.75 > MAX_PDF) return fehler('Die Angebots-PDF ist zu groß.')
  try {
    // anlage_pfad/anlage_name kommen per SQL (phase-200); fehlen die Spalten noch, wird ohne Anlage gelesen
    let r = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}&select=id,nummer,status,customer_id,project_id,anlage_pfad,anlage_name`, { headers, cache: 'no-store' })
    if (!r.ok) r = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}&select=id,nummer,status,customer_id,project_id`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (/PGRST205|schema cache|does not exist/i.test(t)) return fehler('Die Datenbank-Erweiterung für freie Angebote fehlt noch (SQL phase-175-freie-angebote.sql ausführen).', 503); throw new Error(t) }
    const a = (await r.json())[0]
    if (!a) return fehler('Angebot nicht gefunden.', 404)

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) return fehler('E-Mail-Versand ist nicht eingerichtet.', 503)
    const dateiname = pdfName(a.nummer)
    // Anlage (z. B. Fremdangebot) aus dem Speicher holen und als zweiten Anhang mitschicken; fehlt die Datei, wird nicht gesendet
    const anhaenge: { filename: string; content: string }[] = [{ filename: dateiname, content: pdf.replace(/\s/g, '') }]
    const ohneAngebotsAnlage = b.ohneAngebotsAnlage === true
    const ohneAnlagen = Array.isArray(b.ohneAnlagen) ? b.ohneAnlagen.map(String).filter((x) => UUID.test(x)) : []
    if (a.anlage_pfad && !ohneAngebotsAnlage) {
      const f = await fetch(`${url}/storage/v1/object/project-media/${a.anlage_pfad}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' })
      if (!f.ok) return fehler('Die Anlage zum Angebot konnte nicht gelesen werden. Bitte die Anlage entfernen oder neu hochladen.', 502)
      anhaenge.push({ filename: String(a.anlage_name || 'Anlage.pdf'), content: Buffer.from(await f.arrayBuffer()).toString('base64') })
    }
    // Anlagen der Anfrage (Skizzen, Fremdangebote; „Anlagen“ bei Anfragen & Angebote) gehen ebenfalls mit
    if (a.project_id) {
      const pa = await ladeProjektAnlagen(String(a.project_id), ohneAnlagen)
      if (!pa.ok) return fehler(pa.fehler, 502)
      const belegt = new Set(anhaenge.map((x) => x.filename.toLowerCase()))
      for (const x of pa.anlagen) {
        let name = x.filename, n = 2
        while (belegt.has(name.toLowerCase())) name = x.filename.replace(/(\.pdf)?$/i, `-${n++}.pdf`)
        belegt.add(name.toLowerCase())
        anhaenge.push({ filename: name, content: x.content })
      }
    }
    // Annahme-Link: vorhandenen weiterverwenden, Frist neu setzen. Vor Phase 176 gibt es die Spalten nicht: dann ohne Link senden.
    let link = ''
    if (b.mitLink !== false) {
      try {
        const t = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}&select=annahme_token`, { headers, cache: 'no-store' })
        if (t.ok) {
          const token = (await t.json())[0]?.annahme_token || (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
          const ablauf = new Date(Date.now() + LINK_TAGE * 86400000).toISOString()
          const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify({ annahme_token: token, annahme_ablauf: ablauf }) })
          if (p.ok) link = `${(process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, '')}/angebot/frei/${token}`
        }
      } catch { link = '' }
    }
    const knopf = link ? `<p style="margin:24px 0"><a href="${link}" style="display:inline-block;background:#e8590c;color:#ffffff;padding:12px 22px;text-decoration:none;border-radius:6px;font-weight:bold">Angebot online ansehen und annehmen</a></p><p style="color:#64748b;font-size:12px">Der Link gilt ${LINK_TAGE} Tage.</p>` : ''
    const html = haengeSignaturAn(`<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>${esc(nachricht).replace(/\n/g, '<br>')}</p>${knopf}</div>`, await ladeMailSignaturHtml())
    const resend = await mailClient(apiKey, 'angebot', b.absender_id)
    const { data, error } = await resend.emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [to], subject: betreff, html, attachments: anhaenge,
    })
    if (error) throw new Error(error.message)

    const jetzt = new Date().toISOString()
    // Status nur aus dem Entwurf heraus ändern: Ein angenommenes Angebot bleibt angenommen, auch wenn es noch einmal verschickt wird
    const upd: Record<string, unknown> = { versendet_am: jetzt, versendet_an: to, updated_at: jetzt, ...(a.status === 'entwurf' ? { status: 'versendet' } : {}) }
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${id}&select=*,customers(*),projects(id,name,adresse)`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(upd) })
    const angebot = p.ok ? (await p.json())[0] : null

    // E-Mail-Protokoll (best effort): Der Versand ist raus, ein Fehler hier ändert daran nichts
    try {
      let anhangPfad: string | null = `email-log/${crypto.randomUUID()}.pdf`
      const up = await fetch(`${url}/storage/v1/object/project-media/${anhangPfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' }, body: Buffer.from(pdf, 'base64') })
      if (!up.ok) anhangPfad = null
      const basis = { project_id: a.project_id || null, invoice_number: null, type: 'angebot', to_email: to, subject: betreff, resend_id: (data as { id?: string } | null)?.id || null }
      const voll = { ...basis, body_html: html, attachment_path: anhangPfad, attachment_name: anhangPfad ? dateiname : null }
      const log = await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ ...voll, customer_id: a.customer_id || null, sent_by: rolle.userId, sent_from: process.env.MAIL_FROM || null }) })
      if (!log.ok) await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(voll) })
    } catch { /* Protokoll optional */ }

    return NextResponse.json({ success: true, angebot, link: link || null })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/senden') }
}
