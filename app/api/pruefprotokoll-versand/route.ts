import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { baueProtokollMail, istLive, mitVersandVermerk, schonVersendet, sollProtokollSenden, waehleEmpfaenger } from '@/lib/pruefprotokoll-versand'

// ============================================================
// SCAFFOLD OS – Prüfprotokoll nach der Freigabe per Mail an den Auftraggeber
// POST JSON: project_id, event_id, pdfBase64 (im Browser mit lib/pruefprotokoll-pdf erzeugt)
// Wer die Freigabe speichern darf (alle Rollen), löst auch den Versand aus. Der Server prüft selbst, dass das Ereignis zu diesem
// Projekt gehört und wirklich eine Freigabe ohne offene Mängel ist, und sendet pro Ereignis höchstens einmal.
// TESTMODUS ist Standard: ohne Umgebungsvariable PRUEFPROTOKOLL_VERSAND_LIVE=1 geht jede Mail nur an die Testadresse (lib/pruefprotokoll-versand.ts).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_PDF = 12 * 1024 * 1024
const antwort = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
interface Zeile { id?: string; type?: string; created_at?: string; name?: string | null; adresse?: string | null; email?: string | null; company_name?: string | null; customer_id?: string | null; data?: unknown; pruefung_details?: { freigegeben?: boolean; maengel_festgestellt?: boolean; maengel_behoben?: boolean; pruefdatum?: string; naechste_pruefung?: string } | null }
const hole = async (pfad: string): Promise<Zeile[]> => { const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' }); if (!r.ok) throw new Error(await r.text()); return r.json() }

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return antwort('Ungültige Anfrage') }
  const projektId = String(b?.project_id || ''), ereignisId = String(b?.event_id || '')
  if (!UUID.test(projektId) || !UUID.test(ereignisId)) return antwort('Projekt oder Ereignis ungültig.')
  const roh = String(b?.pdfBase64 ?? '')
  const pdf = (roh.includes(',') ? roh.slice(roh.indexOf(',') + 1) : roh).replace(/\s/g, '')
  if (!pdf || !/^[A-Za-z0-9+/=]+$/.test(pdf)) return antwort('Das Prüfprotokoll-PDF fehlt.')
  if (pdf.length * 0.75 > MAX_PDF) return antwort('Das Prüfprotokoll-PDF ist zu groß.')
  try {
    const ereignis = (await hole(`project_events?id=eq.${ereignisId}&project_id=eq.${projektId}&select=id,type,pruefung_details,created_at`))[0]
    if (!ereignis || ereignis.type !== 'pruefung_freigabe') return antwort('Prüfung nicht gefunden.', 404)
    if (!sollProtokollSenden(ereignis.pruefung_details)) return NextResponse.json({ success: true, versendet: false, grund: 'Das Protokoll geht nur bei einer Freigabe ohne offene Mängel an den Auftraggeber.' })
    const projekt = (await hole(`projects?id=eq.${projektId}&select=id,name,adresse,data,customer_id`))[0]
    if (!projekt) return antwort('Projekt nicht gefunden.', 404)
    if (schonVersendet(projekt.data, ereignisId)) return NextResponse.json({ success: true, versendet: false, grund: 'Das Protokoll zu dieser Prüfung wurde schon versendet.' })

    const [kunde, firma] = await Promise.all([
      projekt.customer_id ? hole(`customers?id=eq.${projekt.customer_id}&select=id,name,email`).then((l) => l[0] ?? null).catch(() => null) : Promise.resolve(null),
      hole('company_settings?select=company_name&limit=1').then((l) => l[0] ?? null).catch(() => null),
    ])
    const empfaenger = waehleEmpfaenger(kunde?.email, istLive(process.env.PRUEFPROTOKOLL_VERSAND_LIVE))
    if (!empfaenger.to) return NextResponse.json({ success: true, versendet: false, grund: 'Beim Kunden ist keine gültige E-Mail-Adresse hinterlegt. Das Protokoll wurde nicht versendet.' })
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) return antwort('E-Mail-Versand ist nicht eingerichtet.', 503)

    const d = ereignis.pruefung_details ?? {}
    const mail = baueProtokollMail({ projekt: String(projekt.name || 'Projekt'), adresse: projekt.adresse, pruefdatum: d.pruefdatum || String(ereignis.created_at ?? '').slice(0, 10), naechstePruefung: d.naechste_pruefung, firma: firma?.company_name, empfaenger })
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>${esc(mail.text).replace(/\n/g, '<br>')}</p></div>`
    const dateiname = `Pruefprotokoll_${String(projekt.name || 'Projekt').replace(/[^A-Za-z0-9._-]+/g, '_')}_${(d.pruefdatum || String(ereignis.created_at ?? '').slice(0, 10))}.pdf`
    const client = await mailClient(apiKey, 'sonstiges')
    const { data: gesendet, error } = await client.emails.send({ from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>', to: [empfaenger.to], subject: mail.betreff, html, attachments: [{ filename: dateiname, content: pdf }] })
    if (error) throw new Error(error.message)

    // Erst nach erfolgreichem Versand merken, damit eine fehlgeschlagene Mail später noch einmal gesendet werden kann
    const neu = mitVersandVermerk(projekt.data, ereignisId, { am: new Date().toISOString(), an: empfaenger.to, test: empfaenger.test })
    await fetch(`${url}/rest/v1/projects?id=eq.${projektId}`, { method: 'PATCH', headers, body: JSON.stringify({ data: neu }) }).catch(() => undefined)
    try {
      await fetch(`${url}/rest/v1/email_log`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ project_id: projektId, invoice_number: null, type: 'sonstiges', to_email: empfaenger.to, subject: mail.betreff, resend_id: (gesendet as { id?: string } | null)?.id || null, body_html: html, customer_id: projekt.customer_id || null, sent_by: rolle.userId }) })
    } catch { /* Protokoll optional */ }
    return NextResponse.json({ success: true, versendet: true, an: empfaenger.to, test: empfaenger.test, kundenEmail: empfaenger.kundenEmail })
  } catch (err) { return serverErrorResponse(err, 'pruefprotokoll-versand') }
}
