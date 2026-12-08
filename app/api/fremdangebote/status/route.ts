import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { MAIL_PRUEFUNG, naechsterStatus, type StatusAktion } from '@/lib/fremdangebot-status'

// ============================================================
// SCAFFOLD OS – „Jetzt beauftragen“ / „Jetzt freimelden“ für ein Nachunternehmer-Angebot (Admin + Disposition)
// POST JSON: id, aktion ('beauftragen' | 'freimelden' | 'zuruecksetzen'),
//   optional mit Mail: to, betreff, nachricht, absender_id – gesendet wird nur, wenn `to` angegeben ist.
// Status und Datum werden erst gesetzt, nachdem die Mail erfolgreich raus ist. Das Original-PDF geht als Anhang mit.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const AKTIONEN: StatusAktion[] = ['beauftragen', 'freimelden', 'zuruecksetzen']

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  const aktion = String(b?.aktion || '') as StatusAktion
  if (!UUID.test(id)) return fehler('id erforderlich')
  if (!AKTIONEN.includes(aktion)) return fehler('Aktion ungültig')
  const to = String(b?.to ?? '').trim()
  if (to && aktion === 'zuruecksetzen') return fehler('Beim Zurücksetzen wird keine Mail gesendet.')
  if (to && !MAIL_PRUEFUNG.test(to)) return fehler('Bitte eine gültige E-Mail-Adresse eintragen.')
  try {
    const r = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${id}&select=id,status,bezeichnung,file_path,file_name`, { headers })
    if (!r.ok) { const t = await r.text(); if (/fremd_angebote|relation|does not exist|schema cache|status/i.test(t)) return fehler('Die Datenbank-Erweiterung für Nachunternehmer-Angebote fehlt noch (SQL phase-162-fremdangebote.sql ausführen).', 503); throw new Error(t) }
    const zeile = (await r.json())[0]
    if (!zeile) return fehler('Nicht gefunden.', 404)
    const neu = naechsterStatus(zeile.status, aktion)
    if (!neu.ok) return fehler(neu.fehler, 409)

    if (to) {
      const betreff = String(b.betreff ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
      const text = String(b.nachricht ?? '').replace(/\u0000/g, '').trim().slice(0, 4000)
      if (!betreff || !text) return fehler('Betreff und Text dürfen nicht leer sein.')
      const apiKey = process.env.RESEND_API_KEY
      if (!apiKey && !(await mailVersandMoeglich())) return fehler('E-Mail-Versand nicht eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).', 503)
      const anhang: { filename: string; content: string }[] = []
      if (zeile.file_path) {
        const f = await fetch(`${url}/storage/v1/object/fremdangebote/${zeile.file_path}`, { headers })
        if (f.ok) anhang.push({ filename: String(zeile.file_name || 'Angebot.pdf'), content: Buffer.from(await f.arrayBuffer()).toString('base64') })
      }
      const resend = await mailClient(apiKey, 'sonstiges', b.absender_id)
      const { error } = await resend.emails.send({
        from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
        to: [to], subject: betreff,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>${esc(text).replace(/\n/g, '<br>')}</p></div>`,
        ...(anhang.length ? { attachments: anhang } : {}),
      })
      if (error) throw new Error(error.message)
    }

    const jetzt = new Date().toISOString()
    const upd: Record<string, unknown> = { status: neu.status, updated_at: jetzt }
    if (neu.status === 'beauftragt') { upd.beauftragt_am = jetzt; upd.freigemeldet_am = null }
    if (neu.status === 'freigemeldet') upd.freigemeldet_am = jetzt
    if (neu.status === 'entwurf') { upd.beauftragt_am = null; upd.freigemeldet_am = null }
    // Nur schreiben, wenn der Status seit dem Lesen unverändert ist (zwei Klicks gleichzeitig)
    const p = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${id}&status=eq.${zeile.status}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(upd) })
    if (!p.ok) throw new Error(await p.text())
    const aktualisiert = (await p.json())[0]
    if (!aktualisiert) return fehler('Der Status wurde zwischenzeitlich geändert. Bitte neu laden.', 409)
    return NextResponse.json({ success: true, angebot: aktualisiert, mailGesendet: !!to })
  } catch (err) { return serverErrorResponse(err, 'fremdangebote/status') }
}
