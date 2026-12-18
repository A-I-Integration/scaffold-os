import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { filterWert } from '@/lib/filter-wert'
import { firmenKontoLesen, lesetokenHolen, msKonfiguriert } from '@/lib/microsoft-mail'
import { ABLAGE_MAX_BYTE, pruefeAblage } from '@/lib/mail-ablegen'
import { ABLAGE_KATEGORIE, gegenseiteVon, normalisiere, richtungVon } from '@/lib/outlook-mails'
import { EMAIL_FORM, antwortAuf, antwortStandAusData, antwortStandErhoehen, type GesendeteMail } from '@/lib/anfrage-antworten'

// ============================================================
// SCAFFOLD OS – Antworten auf Mails aus der Anfrage (z. B. „Genehmigung anfragen“) bei der Anfrage ablegen
//
// GET  [?projekt=<id>]  prüft das verbundene Outlook-Postfach auf Antworten zu Mails, die aus einer Anfrage gesendet wurden,
//                       legt passende Antworten (Absender UND Betreff passen, nach dem Versand angekommen) bei der Anfrage ab
//                       (email_log, type 'abgelegt', Richtung 'erhalten') und liefert die Anfragen mit neuen Antworten.
// POST { projekt }      setzt den Zähler „neue Antworten“ der Anfrage zurück (wird beim Öffnen der Anfrage aufgerufen).
//
// Es wird nur gelesen und abgelegt, was eindeutig zu einer gesendeten Mail gehört. Ohne Lese-Freigabe (Mail.ReadWrite) passiert nichts.
// Zähler: projects.data.anfrageAntwort = { neu, zuletzt, von, betreff }. Keine Schema-Änderung.
// ============================================================

const GRAPH = 'https://graph.microsoft.com/v1.0'
const FELDER = 'id,subject,from,toRecipients,receivedDateTime,sentDateTime,hasAttachments,bodyPreview,categories'
const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const kopf = () => { const k = process.env.SUPABASE_SERVICE_ROLE_KEY!; return { 'Content-Type': 'application/json', apikey: k, Authorization: `Bearer ${k}` } }
const UUID = /^[0-9a-f-]{36}$/i
const TAGE = 30
const MAX_ADRESSEN = 15
const MIN_ABSTAND_MS = 60_000
let letztePruefung = 0

async function leseData(projektId: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${url()}/rest/v1/projects?id=eq.${projektId}&select=data`, { headers: kopf(), cache: 'no-store' })
  if (!r.ok) return null
  const rows = await r.json()
  if (!rows?.length) return null
  let d = rows[0].data
  if (typeof d === 'string') { try { d = JSON.parse(d) } catch { d = {} } }
  return d && typeof d === 'object' ? d : {}
}

async function schreibeData(projektId: string, data: Record<string, unknown>) {
  const r = await fetch(`${url()}/rest/v1/projects?id=eq.${projektId}`, { method: 'PATCH', headers: { ...kopf(), Prefer: 'return=minimal' }, body: JSON.stringify({ data }) })
  if (!r.ok) throw new Error(await r.text())
}

async function listeMitNeuen() {
  const r = await fetch(`${url()}/rest/v1/projects?data->anfrageAntwort->>neu=gt.0&select=id,name,adresse,data&limit=100`, { headers: kopf(), cache: 'no-store' })
  if (!r.ok) return []
  const rows = (await r.json()) as { id: string; name: string | null; adresse: string | null; data: unknown }[]
  return rows.flatMap((p) => {
    const s = antwortStandAusData(typeof p.data === 'string' ? (() => { try { return JSON.parse(p.data as string) } catch { return {} } })() : p.data)
    return s ? [{ projektId: p.id, name: p.name, adresse: p.adresse, neu: s.neu, zuletzt: s.zuletzt, von: s.von, betreff: s.betreff }] : []
  }).sort((a, b) => b.zuletzt.localeCompare(a.zuletzt))
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    // Menü-Zähler: nur der gespeicherte Zähler, ohne das Postfach abzufragen
    if (new URL(req.url).searchParams.get('anzahl') === '1') {
      const l = await listeMitNeuen()
      return NextResponse.json({ success: true, neu: l.reduce((a, e) => a + e.neu, 0), anfragen: l.length })
    }
    const nurProjekt = new URL(req.url).searchParams.get('projekt')
    if (nurProjekt && !UUID.test(nurProjekt)) return NextResponse.json({ success: false, error: 'Ungültige Anfrage-ID.' }, { status: 400 })

    let geprueft = false
    let neuAbgelegt = 0
    let hinweis: string | null = null

    const jetzt = Date.now()
    const konto = msKonfiguriert() ? await firmenKontoLesen() : null
    if (!konto) hinweis = 'Es ist kein Microsoft-Postfach verbunden. Antworten werden nur automatisch abgelegt, wenn das Postfach verbunden ist.'
    else if (!nurProjekt && jetzt - letztePruefung < MIN_ABSTAND_MS) geprueft = true // gerade erst geprüft
    else {
      let token: string | null = null
      try { token = await lesetokenHolen(konto) } catch { hinweis = 'Das Postfach ist nur zum Senden verbunden. Unter „E-Mail“ bitte „Outlook-Mails in Aufträgen anzeigen“ erlauben.' }
      if (token) {
        if (!nurProjekt) letztePruefung = jetzt
        const seit = new Date(jetzt - TAGE * 86_400_000).toISOString()
        const filter = nurProjekt ? `&project_id=eq.${nurProjekt}` : '&project_id=not.is.null'
        const lr = await fetch(`${url()}/rest/v1/email_log?type=eq.frei${filter}&sent_at=gte.${filterWert(seit)}&select=project_id,to_email,subject,sent_at&order=sent_at.desc&limit=300`, { headers: kopf(), cache: 'no-store' })
        const gesendet: GesendeteMail[] = lr.ok
          ? ((await lr.json()) as { project_id: string; to_email: string; subject: string; sent_at: string }[])
              .filter((z) => EMAIL_FORM.test(String(z.to_email || '').trim()))
              .map((z) => ({ projektId: z.project_id, an: z.to_email, betreff: z.subject, gesendetAm: z.sent_at }))
          : []
        const adressen = Array.from(new Set(gesendet.map((g) => g.an.trim().toLowerCase()))).slice(0, MAX_ADRESSEN)
        const auth = { Authorization: `Bearer ${token}` }
        const eigene = konto.email_address

        for (const adr of adressen) {
          const res = await fetch(`${GRAPH}/me/messages?$filter=${encodeURIComponent(`from/emailAddress/address eq '${adr.replace(/'/g, "''")}'`)}&$top=25&$select=${FELDER}`, { headers: auth })
          if (!res.ok) continue
          const j = (await res.json()) as { value?: Record<string, unknown>[] }
          for (const g of j.value || []) {
            const m = normalisiere(g)
            if (m.abgelegt) continue
            const bezug = antwortAuf({ id: m.id, vonAdresse: m.vonAdresse, betreff: m.betreff, datum: m.datum }, gesendet.filter((x) => x.an.trim().toLowerCase() === adr))
            if (!bezug) continue

            // Volltext und Original laden, ablegen
            const id = encodeURIComponent(m.id)
            const voll = await fetch(`${GRAPH}/me/messages/${id}?$select=${FELDER},body`, { headers: { ...auth, Prefer: 'outlook.body-content-type="text"' } })
            if (!voll.ok) continue
            const gv = (await voll.json()) as { categories?: unknown; body?: { content?: unknown } }
            const richtung = richtungVon(m, eigene)
            const gegen = gegenseiteVon(m, richtung)
            const pruefung = pruefeAblage({ project_id: bezug.projektId, customer_id: null, richtung, gegenseite: gegen.name, adresse: gegen.adresse, betreff: m.betreff, text: String(gv?.body?.content || ''), datum: m.datum })
            if (!pruefung.ok) continue
            const dop = await fetch(`${url()}/rest/v1/email_log?project_id=eq.${filterWert(pruefung.zeile.project_id)}&type=eq.abgelegt&subject=eq.${filterWert(pruefung.zeile.subject)}&sent_at=eq.${filterWert(pruefung.zeile.sent_at)}&select=id&limit=1`, { headers: kopf() })
            if (dop.ok && ((await dop.json()) as unknown[]).length) continue

            // Kunde der Anfrage übernehmen
            const pr = await fetch(`${url()}/rest/v1/projects?id=eq.${bezug.projektId}&select=customer_id`, { headers: kopf() })
            const kundeId = pr.ok ? (await pr.json())?.[0]?.customer_id || null : null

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
            const ins = await fetch(`${url()}/rest/v1/email_log`, { method: 'POST', headers: { ...kopf(), Prefer: 'return=minimal' }, body: JSON.stringify({ ...pruefung.zeile, customer_id: kundeId, attachment_path: pfad, attachment_name: name, sent_by: rolle.userId }) })
            if (!ins.ok) { console.error('[Anfrage-Antworten] Ablegen:', await ins.text()); continue }
            neuAbgelegt++

            // Zähler an der Anfrage
            try {
              const data = (await leseData(bezug.projektId)) || {}
              const neuerStand = antwortStandErhoehen(antwortStandAusData(data), { von: gegen.name || gegen.adresse, betreff: m.betreff, am: m.datum || new Date().toISOString() }, 1)
              await schreibeData(bezug.projektId, { ...data, anfrageAntwort: neuerStand })
            } catch (e) { console.error('[Anfrage-Antworten] Zähler:', e) }

            // in Outlook kennzeichnen, damit die Mail nicht noch einmal abgelegt wird
            try {
              const alt: string[] = Array.isArray(gv?.categories) ? gv.categories : []
              await fetch(`${GRAPH}/me/messages/${id}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ categories: Array.from(new Set([...alt, ABLAGE_KATEGORIE])) }) })
            } catch { /* ignorieren */ }
          }
        }
        geprueft = true
      }
    }

    return NextResponse.json({ success: true, geprueft, neuAbgelegt, hinweis, liste: await listeMitNeuen() })
  } catch (err) {
    return serverErrorResponse(err)
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const body = (await req.json().catch(() => null)) as { projekt?: unknown } | null
    const projekt = String(body?.projekt ?? '')
    if (!UUID.test(projekt)) return NextResponse.json({ success: false, error: 'Ungültige Anfrage-ID.' }, { status: 400 })
    const data = await leseData(projekt)
    if (!data) return NextResponse.json({ success: false, error: 'Anfrage nicht gefunden.' }, { status: 404 })
    if (!antwortStandAusData(data)) return NextResponse.json({ success: true })
    const { anfrageAntwort: _weg, ...rest } = data
    void _weg
    await schreibeData(projekt, rest)
    return NextResponse.json({ success: true })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
