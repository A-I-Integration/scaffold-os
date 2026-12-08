import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { nachweisStatus, versendbar, mappeZuGross, MAX_MAPPE_BYTES } from '@/lib/nachweise-mappe'
import { kategorieLabel } from '@/lib/firmen-dokumente'
import { benutzerName, schreibeProtokoll } from '@/lib/anfragen-server'

// ============================================================
// Nachweise (Unternehmensdokumente) per Mail mit Anhängen verschicken, z. B. zu einer Ausschreibung. Admin + Disposition.
// Abgelaufene Nachweise und Einträge ohne Datei werden nie verschickt. Läuft ein Nachweis vor dem Abgabetermin ab,
// geht er nur mit bewusst=true raus. Mit anfrage_id wird der Versand im Protokoll der Anfrage vermerkt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

interface Doku { id: string; kategorie: string; bezeichnung: string; gueltig_bis: string | null; file_path: string | null; file_name: string | null }

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return NextResponse.json({ success: false, error: 'Ungültige Anfrage' }, { status: 400 }) }
  const ids: string[] = Array.isArray(b?.ids) ? [...new Set<string>(b.ids.map(String))] : []
  const to = String(b?.to ?? '').trim()
  const betreff = String(b?.betreff ?? '').trim().slice(0, 200)
  const anfrageId = b?.anfrage_id ? String(b.anfrage_id) : ''
  if (ids.length === 0 || ids.length > 30 || !ids.every((i) => UUID.test(i))) return NextResponse.json({ success: false, error: 'Bitte mindestens einen Nachweis auswählen.' }, { status: 400 })
  if (!MAIL.test(to)) return NextResponse.json({ success: false, error: 'Bitte eine gültige E-Mail-Adresse eintragen.' }, { status: 400 })
  if (!betreff) return NextResponse.json({ success: false, error: 'Bitte einen Betreff eintragen.' }, { status: 400 })
  if (anfrageId && !UUID.test(anfrageId)) return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 })
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey && !(await mailVersandMoeglich())) return NextResponse.json({ success: false, error: 'E-Mail-Versand nicht eingerichtet (weder Microsoft-Postfach noch RESEND_API_KEY).' }, { status: 503 })
  try {
    let abgabe: string | null = null
    if (anfrageId) {
      const ar = await fetch(`${url}/rest/v1/externe_anfragen?id=eq.${anfrageId}&select=nummer,abgabedatum`, { headers })
      const a = ar.ok ? (await ar.json())[0] : null
      if (!a) return NextResponse.json({ success: false, error: 'Anfrage nicht gefunden.' }, { status: 404 })
      abgabe = a.abgabedatum || null
    }
    const res = await fetch(`${url}/rest/v1/firmen_dokumente?id=in.(${ids.join(',')})&select=id,kategorie,bezeichnung,gueltig_bis,file_path,file_name`, { headers })
    if (!res.ok) throw new Error(await res.text())
    const docs = (await res.json()) as Doku[]
    if (docs.length !== ids.length) return NextResponse.json({ success: false, error: 'Mindestens ein Nachweis existiert nicht mehr. Bitte die Seite neu laden.' }, { status: 404 })
    const heute = heuteIso()
    const stati = docs.map((d) => ({ d, s: nachweisStatus(d, heute, abgabe) }))
    const gesperrt = stati.filter((x) => !versendbar(x.s))
    if (gesperrt.length) return NextResponse.json({ success: false, error: `Nicht versendbar (abgelaufen oder ohne Datei): ${gesperrt.map((x) => x.d.bezeichnung).join(', ')}.` }, { status: 409 })
    const frueh = stati.filter((x) => x.s === 'laeuft_vor_abgabe_ab')
    if (frueh.length && b?.bewusst !== true) return NextResponse.json({ success: false, braucht_bestaetigung: true, error: `Läuft vor dem Abgabetermin ab: ${frueh.map((x) => x.d.bezeichnung).join(', ')}. Bitte bewusst bestätigen.` }, { status: 409 })

    const dateien: { filename: string; buf: Buffer }[] = []
    const benutzt = new Set<string>()
    for (const { d } of stati) {
      const r = await fetch(`${url}/storage/v1/object/company-documents/${d.file_path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
      if (!r.ok) return NextResponse.json({ success: false, error: `Die Datei zu „${d.bezeichnung}“ konnte nicht gelesen werden.` }, { status: 502 })
      const buf = Buffer.from(await r.arrayBuffer())
      let name = String(d.file_name || 'Nachweis.pdf').replace(/[\\/:*?"<>|]/g, '_')
      for (let i = 2; benutzt.has(name.toLowerCase()); i++) name = name.replace(/(\.[^.]*)?$/, `_${i}$1`)
      benutzt.add(name.toLowerCase())
      dateien.push({ filename: name, buf })
    }
    if (mappeZuGross(dateien.map((x) => x.buf.length))) return NextResponse.json({ success: false, error: `Die Anhänge sind zusammen größer als ${Math.round(MAX_MAPPE_BYTES / 1048576)} MB. Bitte weniger Nachweise je Mail auswählen und in zwei Mails senden.` }, { status: 413 })

    const text = typeof b.nachricht === 'string' ? esc(b.nachricht.trim().slice(0, 3000)).replace(/\n/g, '<br>') : ''
    const liste = stati.map((x) => `<li>${esc(kategorieLabel(x.d.kategorie))}: ${esc(x.d.bezeichnung)}</li>`).join('')
    const resend = await mailClient(apiKey, 'sonstiges', b?.absender_id)
    const { error } = await resend.emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [to], subject: betreff,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">${text ? `<p>${text}</p>` : ''}<p>Anbei:</p><ul>${liste}</ul></div>`,
      attachments: dateien.map((x) => ({ filename: x.filename, content: x.buf.toString('base64') })),
    })
    if (error) throw new Error(error.message)
    if (anfrageId) await schreibeProtokoll(anfrageId, { benutzerId: rolle.userId, benutzerName: await benutzerName(rolle.userId), aktion: 'nachweise_versendet', text: `${dateien.length} Nachweis(e) an ${to} gesendet` })
    return NextResponse.json({ success: true, anzahl: dateien.length })
  } catch (err) { return serverErrorResponse(err, 'firmen-dokumente/versand') }
}
