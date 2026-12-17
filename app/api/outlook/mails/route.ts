import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { filterWert } from '@/lib/filter-wert'
import { firmenKontoLesen, lesetokenHolen, msKonfiguriert } from '@/lib/microsoft-mail'
import { ABLAGE_MAX_BYTE, UUID, pruefeAblage } from '@/lib/mail-ablegen'
import { ABLAGE_KATEGORIE, freitextSuche, gegenseiteVon, graphIdGueltig, normalisiere, richtungVon, sortiere, suchtextFuer, type AuftragsKontext } from '@/lib/outlook-mails'

// ============================================================
// SCAFFOLD OS – Outlook-Anbindung: Mails des Firmenpostfachs am Auftrag finden und ablegen
//
// GET  ?status=1                              → { verbunden, lesen, adresse }
// GET  ?kundeEmail=&kundeName=&projekt=&adresse=&q=   → passende Mails (Vorschläge, oder Suche mit q)
// POST { id, project_id, customer_id? }       → legt genau diese Mail am Auftrag ab (email_log, type 'abgelegt')
//
// Es wird nichts automatisch abgelegt: das Büro bestätigt jede Mail. Gelesen wird nur mit der ausdrücklichen
// Freigabe „Mail.ReadWrite“; Mail.ReadWrite dient auch dazu, abgelegte Mails mit einer Kategorie zu kennzeichnen.
// Büro (Admin + Disposition).
// ============================================================

const GRAPH = 'https://graph.microsoft.com/v1.0'
const FELDER = 'id,subject,from,toRecipients,receivedDateTime,sentDateTime,hasAttachments,bodyPreview,categories'
const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const kopf = () => { const k = process.env.SUPABASE_SERVICE_ROLE_KEY!; return { 'Content-Type': 'application/json', apikey: k, Authorization: `Bearer ${k}` } }
const fehler = (text: string, status = 400, code?: string) => NextResponse.json({ success: false, error: text, ...(code ? { code } : {}) }, { status })

const NICHT_FREIGEGEBEN = 'Das Postfach ist nur zum Senden verbunden. Unter „E-Mail“ bitte „Outlook-Mails in Aufträgen anzeigen“ erlauben.'

async function verbindung() {
  if (!msKonfiguriert()) return { fehler: fehler('Die Microsoft-Anbindung ist für diese Instanz noch nicht eingerichtet.', 503, 'NICHT_EINGERICHTET') }
  const konto = await firmenKontoLesen()
  if (!konto) return { fehler: fehler('Es ist noch kein Microsoft-Postfach verbunden (E-Mail → Mit Microsoft verbinden).', 409, 'NICHT_VERBUNDEN') }
  return { konto }
}

async function token(konto: NonNullable<Awaited<ReturnType<typeof firmenKontoLesen>>>) {
  try { return { token: await lesetokenHolen(konto) } }
  catch { return { fehler: fehler(NICHT_FREIGEGEBEN, 409, 'LESEN_NICHT_FREIGEGEBEN') } }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const u = new URL(req.url)
    const v = await verbindung()
    if (v.fehler) {
      if (u.searchParams.get('status') === '1') return NextResponse.json({ success: true, verbunden: false, lesen: false, adresse: null })
      return v.fehler
    }
    const t = await token(v.konto)
    if (u.searchParams.get('status') === '1') return NextResponse.json({ success: true, verbunden: true, lesen: !t.fehler, adresse: v.konto.email_address })
    if (t.fehler) return t.fehler

    const k: AuftragsKontext = { kundeEmail: u.searchParams.get('kundeEmail'), kundeName: u.searchParams.get('kundeName'), projektName: u.searchParams.get('projekt'), adresse: u.searchParams.get('adresse') }
    const q = freitextSuche(u.searchParams.get('q'))
    const suche = q || suchtextFuer(k)
    if (!suche) return NextResponse.json({ success: true, mails: [], hinweis: 'Für diesen Auftrag gibt es keine Suchbegriffe. Bitte oben im Suchfeld etwas eingeben.' })

    const res = await fetch(`${GRAPH}/me/messages?$search=${encodeURIComponent(`"${suche}"`)}&$top=30&$select=${FELDER}`, { headers: { Authorization: `Bearer ${t.token}`, ConsistencyLevel: 'eventual' } })
    if (!res.ok) {
      const j: any = await res.json().catch(() => ({}))
      return fehler(`Outlook-Suche fehlgeschlagen (${res.status}): ${String(j?.error?.message || '').slice(0, 160)}`, 502)
    }
    const j: any = await res.json()
    const mails = sortiere((j.value || []).map((g: any) => normalisiere(g)), k).slice(0, 20)
    return NextResponse.json({ success: true, adresse: v.konto.email_address, mails })
  } catch (err) {
    return serverErrorResponse(err)
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const body = (await req.json().catch(() => null)) as { id?: unknown; project_id?: unknown; customer_id?: unknown } | null
    if (!body || !graphIdGueltig(body.id)) return fehler('Die Mail ist ungültig.')
    if (!UUID.test(String(body.project_id ?? ''))) return fehler('Das Projekt fehlt oder ist ungültig.')
    const v = await verbindung()
    if (v.fehler) return v.fehler
    const t = await token(v.konto)
    if (t.fehler) return t.fehler
    const auth = { Authorization: `Bearer ${t.token}` }
    const id = encodeURIComponent(body.id)

    const res = await fetch(`${GRAPH}/me/messages/${id}?$select=${FELDER},body`, { headers: { ...auth, Prefer: 'outlook.body-content-type="text"' } })
    if (!res.ok) return fehler(`Die Mail konnte nicht aus Outlook geladen werden (${res.status}).`, 502)
    const g: any = await res.json()
    const m = normalisiere(g)
    const richtung = richtungVon(m, v.konto.email_address)
    const gegen = gegenseiteVon(m, richtung)
    const pruefung = pruefeAblage({ project_id: body.project_id, customer_id: body.customer_id, richtung, gegenseite: gegen.name, adresse: gegen.adresse, betreff: m.betreff, text: String(g?.body?.content || m.vorschau), datum: m.datum })
    if (!pruefung.ok) return fehler(pruefung.fehler)

    // schon abgelegt? (gleiche Mail = gleicher Betreff und gleicher Zeitpunkt am selben Auftrag)
    const dop = await fetch(`${url()}/rest/v1/email_log?project_id=eq.${filterWert(pruefung.zeile.project_id)}&type=eq.abgelegt&subject=eq.${filterWert(pruefung.zeile.subject)}&sent_at=eq.${filterWert(pruefung.zeile.sent_at)}&select=id&limit=1`, { headers: kopf() })
    if (dop.ok && ((await dop.json()) as unknown[]).length) return fehler('Diese Mail ist bei diesem Auftrag schon abgelegt.', 409, 'SCHON_ABGELEGT')

    // Original als .eml mitspeichern (bis 10 MB), damit auch Anhänge erhalten bleiben
    let pfad: string | null = null, name: string | null = null
    const roh = await fetch(`${GRAPH}/me/messages/${id}/$value`, { headers: auth })
    if (roh.ok) {
      const bytes = Buffer.from(await roh.arrayBuffer())
      if (bytes.length > 0 && bytes.length <= ABLAGE_MAX_BYTE) {
        const p = `email-log/${crypto.randomUUID()}.eml`
        const k = process.env.SUPABASE_SERVICE_ROLE_KEY!
        const up = await fetch(`${url()}/storage/v1/object/project-media/${p}`, { method: 'POST', headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/octet-stream' }, body: bytes })
        if (up.ok) { pfad = p; name = 'Mail.eml' }
      }
    }

    const ins = await fetch(`${url()}/rest/v1/email_log`, { method: 'POST', headers: { ...kopf(), Prefer: 'return=representation' }, body: JSON.stringify({ ...pruefung.zeile, attachment_path: pfad, attachment_name: name, sent_by: rolle.userId }) })
    if (!ins.ok) {
      const tx = await ins.text()
      if (/richtung|gegenseite|text_inhalt|email_log_type_check|violates check/i.test(tx)) return fehler('Die Datenbank-Erweiterung für „Mail ablegen“ fehlt noch (SQL phase-mail-ablegen.sql ausführen).', 409)
      throw new Error(tx)
    }

    // in Outlook kennzeichnen (nur Hinweis, Fehler hier ändern nichts am Ablegen)
    let gekennzeichnet = false
    try {
      const alt: string[] = Array.isArray(g?.categories) ? g.categories : []
      const kat = await fetch(`${GRAPH}/me/messages/${id}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ categories: Array.from(new Set([...alt, ABLAGE_KATEGORIE])) }) })
      gekennzeichnet = kat.ok
    } catch { /* ignorieren */ }
    return NextResponse.json({ success: true, richtung, gekennzeichnet, mitOriginal: !!pfad })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
