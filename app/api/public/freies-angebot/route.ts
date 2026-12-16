import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse } from '@/lib/auth'
import { linkLage, rechne, type FreiePosition } from '@/lib/freies-angebot'
import { naechsteNummerServer } from '@/lib/nummernkreise-server'
import { setzePhaseBeauftragt } from '@/lib/angebot-annahme'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'

// ============================================================
// SCAFFOLD OS – Freies Angebot online ansehen, annehmen oder ablehnen (öffentlich, KEIN Login)
// Zugriff ausschließlich über den unerratbaren Token aus der Angebots-Mail; nie über eine interne Kennung, nie eine Liste.
//
// GET  ?token=…                         → das eine Angebot zum Token (Positionen, Summen, Absender)
// POST { token, art, name, notiz? }     → art 'annehmen' (Name Pflicht) oder 'ablehnen'. Nur solange das Angebot offen ist.
//        Bei Annahme: Zeitpunkt und Name werden festgehalten, die Nummer der Auftragsbestätigung vergeben, das Büro bekommt eine Mail.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const SINGLETON = '00000000-0000-0000-0000-000000000001'
const TOKEN = /^[0-9a-f]{64}$/
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const UNGUELTIG = 'Dieser Link ist ungültig oder abgelaufen. Bitte beim Absender ein neues Angebot anfordern.'
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const kurz = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)

async function zumToken(token: string): Promise<any | null> {
  if (!TOKEN.test(token)) return null
  const r = await fetch(`${url}/rest/v1/freie_angebote?annahme_token=eq.${token}&select=*,customers(name)&limit=1`, { headers, cache: 'no-store' })
  if (!r.ok) return null
  return (await r.json())[0] ?? null
}
async function firma(): Promise<Record<string, string> | null> {
  const r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON}&select=company_name,street,zip,city,phone,email`, { headers, cache: 'no-store' })
  return r.ok ? (await r.json())[0] ?? null : null
}

export async function GET(req: NextRequest) {
  try {
    const a = await zumToken(req.nextUrl.searchParams.get('token') || '')
    if (!a) return fehler(UNGUELTIG, 404)
    const lage = linkLage(a)
    if (lage === 'abgelaufen') return fehler(UNGUELTIG, 404)
    const positionen = (a.positionen || []) as FreiePosition[]
    const s = rechne(positionen, Number(a.ust_satz))
    return NextResponse.json({
      success: true,
      angebot: {
        nummer: a.nummer, datum: a.datum, gueltigBis: a.gueltig_bis, objekt: a.objekt, kunde: a.customers?.name || null, einleitung: a.einleitung, zahlungsbedingung: a.zahlungsbedingung, schlusstext: a.schlusstext, mengenCa: a.mengen_ca === true,
        positionen: positionen.map((p, i) => ({ nr: s.zeilen[i].nr, text: p.text, menge: p.menge, einheit: p.einheit, epCent: s.zeilen[i].epCent, gesamtCent: s.zeilen[i].gesamtCent, titel: p.titel === true, hinweis: p.hinweis === true })),
        titelSummen: s.titel.map((t) => ({ nr: t.nr, text: t.text, summeCent: t.summeCent })),
        nettoCent: s.nettoCent, ustCent: s.ustCent, bruttoCent: s.bruttoCent, ustSatz: s.ustSatz, lage, angenommenAm: a.angenommen_am, angenommenVon: a.angenommen_von,
      },
      firma: await firma(),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'public/freies-angebot GET') }
}

export async function POST(req: NextRequest) {
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const art = b.art === 'ablehnen' ? 'ablehnen' : b.art === 'annehmen' ? 'annehmen' : null
    if (!art) return fehler('Antwort ungültig.')
    const a = await zumToken(String(b.token || ''))
    if (!a) return fehler(UNGUELTIG, 404)
    const lage = linkLage(a)
    if (lage === 'abgelaufen') return fehler(UNGUELTIG, 404)
    if (lage !== 'offen') return fehler(lage === 'angenommen' ? 'Dieses Angebot wurde bereits angenommen.' : 'Dieses Angebot wurde bereits abgelehnt.', 409)
    const name = kurz(b.name, 120), notiz = kurz(b.notiz, 1000)
    if (art === 'annehmen' && name.length < 2) return fehler('Bitte Ihren Namen eintragen.')

    const jetzt = new Date().toISOString()
    const upd: Record<string, unknown> = { status: art === 'annehmen' ? 'angenommen' : 'abgelehnt', antwort_notiz: notiz || null, updated_at: jetzt }
    if (art === 'annehmen') {
      upd.angenommen_am = jetzt; upd.angenommen_von = `${name} (per Link)`
      if (!a.ab_nummer) { const nr = await naechsteNummerServer('order_confirm'); if (nr) upd.ab_nummer = nr }
    }
    // nur schreiben, wenn das Angebot seit dem Lesen noch offen ist (zwei Klicks gleichzeitig)
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${a.id}&status=in.(entwurf,versendet)`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(upd) })
    if (!p.ok) throw new Error(await p.text())
    if (!(await p.json())[0]) return fehler('Dieses Angebot wurde bereits beantwortet.', 409)
    if (art === 'annehmen' && (a as { project_id?: string | null }).project_id) await setzePhaseBeauftragt(String((a as { project_id?: string | null }).project_id))

    // Nachricht ans Büro (best effort): Die Antwort ist gespeichert, ein Mailfehler ändert daran nichts
    try {
      const f = await firma()
      const apiKey = process.env.RESEND_API_KEY
      if (f?.email && (apiKey || (await mailVersandMoeglich()))) {
        const wort = art === 'annehmen' ? 'angenommen' : 'abgelehnt'
        const basis = (process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, '')
        const client = await mailClient(apiKey, 'sonstiges', undefined)
        await client.emails.send({
          from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>', to: [f.email], subject: `Angebot ${a.nummer} wurde ${wort}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto"><p>Das Angebot <strong>${esc(a.nummer)}</strong>${a.customers?.name ? ` (${esc(a.customers.name)})` : ''} wurde über den Link ${wort}${name ? ` von ${esc(name)}` : ''}.</p>${notiz ? `<p>Bemerkung: ${esc(notiz)}</p>` : ''}<p><a href="${basis}/freies-angebot/${a.id}">Angebot öffnen</a></p></div>`,
        })
      }
    } catch { /* Benachrichtigung optional */ }
    return NextResponse.json({ success: true, lage: art === 'annehmen' ? 'angenommen' : 'abgelehnt' })
  } catch (err) { return serverErrorResponse(err, 'public/freies-angebot POST') }
}
