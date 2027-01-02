import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { mailClient } from '@/lib/mail-versand'
import {
  MAX_BATCH, MAX_EMPFAENGER, AUSSCHLUSS_TEXT, ausschlussGrund, zaehleAusschluesse, pruefeKampagne,
  abmeldeUrl, anbieterZeilen, newsletterHtml, betreffSauber, istMail, istUuid, type EmpfaengerKunde,
} from '@/lib/newsletter'

// ============================================================
// SCAFFOLD OS – Newsletter (SQL phase-248). Nur Administrator und Disposition.
// Versand ausschließlich an Kunden mit vermerkter Einwilligung, ohne Abmeldung, aktiv und mit gültiger E-Mail-Adresse –
// das wird beim Senden auf dem Server noch einmal geprüft (nicht nur in der Oberfläche).
// GET  ?empfaenger=1          → { empfaenger: [{id,name,email,auftraggeberart}], ausgeschlossen: {grund: anzahl} }
// GET  ?kampagnen=1           → Liste mit Zahlen (gesendet / Fehler / übersprungen)
// GET  ?kampagne_id=…         → Protokoll einer Kampagne
// POST { aktion:'test', betreff, text, an }                → Testmail an eine Adresse (mit „[TEST]“ im Betreff)
// POST { aktion:'anlegen', betreff, text, customer_ids }   → legt die Kampagne an, Antwort { kampagne_id }
// POST { aktion:'senden', kampagne_id, customer_ids }      → sendet höchstens 20 je Aufruf; schon Gesendete werden übersprungen (kein Doppelversand)
// Absender: zugeordnetes Postfach für „Alles andere“ (E-Mail → Versand), sonst wie bei den übrigen Kunden-Mails.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const MIGRATION = 'Die Datenbank-Erweiterung für den Newsletter fehlt noch: bitte phase-248-newsletter.sql in Supabase ausführen.'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const fehlt = (t: string) => /(newsletter_|customers)/.test(t) && /(does not exist|schema cache|column|relation|42703|42P01|PGRST2)/i.test(t)
const basis = () => (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')

type KundeZeile = EmpfaengerKunde & { id: string; name: string | null; auftraggeberart: string | null; newsletter_token: string | null }
const KUNDE_FELDER = 'id,name,email,is_active,auftraggeberart,newsletter_einwilligung_am,newsletter_abgemeldet_am,newsletter_token'

async function anbieter(): Promise<string[]> {
  try {
    const r = await fetch(`${url}/rest/v1/company_settings?select=company_name,street,zip,city,handelsregister,geschaeftsfuehrer,ust_id&limit=1`, { headers })
    if (!r.ok) return []
    const z = ((await r.json()) as Parameters<typeof anbieterZeilen>[0][])[0]
    return z ? anbieterZeilen(z) : []
  } catch { return [] }
}

const absender = () => process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>'

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const p = req.nextUrl.searchParams

    if (p.get('empfaenger') === '1') {
      const res = await fetch(`${url}/rest/v1/customers?select=${KUNDE_FELDER}&order=name.asc&limit=5000`, { headers })
      if (!res.ok) {
        const t = await res.text().catch(() => '')
        if (fehlt(t)) return NextResponse.json({ success: true, empfaenger: [], ausgeschlossen: {}, spalte_fehlt: true, hinweis: MIGRATION })
        return fehler('Die Kunden konnten nicht gelesen werden.', 502)
      }
      const kunden = (await res.json()) as KundeZeile[]
      const empfaenger = kunden.filter((k) => !ausschlussGrund(k)).map((k) => ({ id: k.id, name: k.name || 'Ohne Namen', email: k.email, auftraggeberart: k.auftraggeberart }))
      return NextResponse.json({ success: true, empfaenger, ausgeschlossen: zaehleAusschluesse(kunden), gesamt: kunden.length })
    }

    if (p.get('kampagnen') === '1') {
      const kr = await fetch(`${url}/rest/v1/newsletter_kampagnen?select=id,betreff,geplant_an,created_at&order=created_at.desc&limit=100`, { headers })
      if (!kr.ok) {
        const t = await kr.text().catch(() => '')
        if (fehlt(t)) return NextResponse.json({ success: true, kampagnen: [], spalte_fehlt: true, hinweis: MIGRATION })
        return fehler('Die Kampagnen konnten nicht gelesen werden.', 502)
      }
      const kampagnen = (await kr.json()) as { id: string; betreff: string; geplant_an: number; created_at: string }[]
      const zaehler: Record<string, { gesendet: number; fehler: number; uebersprungen: number }> = {}
      if (kampagnen.length) {
        const vr = await fetch(`${url}/rest/v1/newsletter_versand?kampagne_id=in.(${kampagnen.map((k) => k.id).join(',')})&select=kampagne_id,status&limit=100000`, { headers })
        if (vr.ok) for (const v of (await vr.json()) as { kampagne_id: string; status: 'gesendet' | 'fehler' | 'uebersprungen' }[]) {
          const z = (zaehler[v.kampagne_id] ||= { gesendet: 0, fehler: 0, uebersprungen: 0 })
          z[v.status]++
        }
      }
      return NextResponse.json({ success: true, kampagnen: kampagnen.map((k) => ({ ...k, ...(zaehler[k.id] || { gesendet: 0, fehler: 0, uebersprungen: 0 }) })) })
    }

    const kid = p.get('kampagne_id')
    if (kid) {
      if (!istUuid(kid)) return fehler('Die Kampagnen-ID ist ungültig.')
      const vr = await fetch(`${url}/rest/v1/newsletter_versand?kampagne_id=eq.${kid}&select=email,status,fehler,created_at&order=created_at.asc&limit=5000`, { headers })
      if (!vr.ok) return fehler('Das Protokoll konnte nicht gelesen werden.', 502)
      return NextResponse.json({ success: true, versand: await vr.json() })
    }

    return fehler('Bitte empfaenger=1, kampagnen=1 oder kampagne_id angeben.')
  } catch (err) {
    return serverErrorResponse(err, 'newsletter/GET')
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return fehler('Ungültige Anfrage.')
    const aktion = String(body.aktion ?? '')
    if ((aktion === 'test' || aktion === 'senden') && !basis()) return fehler('NEXT_PUBLIC_APP_URL ist nicht gesetzt: ohne die Adresse funktioniert der Abmeldelink nicht. Es wurde nichts gesendet.', 409)

    // ─── Testmail ───
    if (aktion === 'test') {
      const k = pruefeKampagne(body)
      if (!k.ok) return fehler(k.fehler)
      const an = String(body.an ?? '').trim()
      if (!istMail(an)) return fehler('Bitte eine gültige E-Mail-Adresse für die Testmail eingeben.')
      const firma = await anbieter()
      const client = await mailClient(process.env.RESEND_API_KEY, 'sonstiges')
      const { error } = await client.emails.send({
        from: absender(), to: [an], subject: `[TEST] ${betreffSauber(k.betreff)}`,
        html: newsletterHtml({ text: k.text, anbieter: firma, abmeldeUrl: abmeldeUrl(basis(), '00000000-0000-0000-0000-000000000000') }),
      })
      if (error) return fehler(`Die Testmail konnte nicht gesendet werden: ${error.message}`, 502)
      return NextResponse.json({ success: true })
    }

    // ─── Kampagne anlegen ───
    if (aktion === 'anlegen') {
      const k = pruefeKampagne(body)
      if (!k.ok) return fehler(k.fehler)
      const ids = Array.isArray(body.customer_ids) ? body.customer_ids.filter(istUuid) : []
      if (ids.length === 0) return fehler('Bitte mindestens einen Empfänger auswählen.')
      if (ids.length > MAX_EMPFAENGER) return fehler(`Es sind höchstens ${MAX_EMPFAENGER} Empfänger pro Kampagne möglich.`)
      const res = await fetch(`${url}/rest/v1/newsletter_kampagnen`, {
        method: 'POST', headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ betreff: k.betreff, text: k.text, geplant_an: new Set(ids).size, created_by: r.userId }),
      })
      if (!res.ok) {
        const t = await res.text().catch(() => '')
        if (fehlt(t)) return fehler(MIGRATION, 409)
        return fehler('Die Kampagne konnte nicht angelegt werden.', 502)
      }
      const neu = ((await res.json()) as { id: string }[])[0]
      return NextResponse.json({ success: true, kampagne_id: neu?.id })
    }

    // ─── Senden (Stapel) ───
    if (aktion === 'senden') {
      const kid = String(body.kampagne_id ?? '')
      if (!istUuid(kid)) return fehler('Die Kampagnen-ID ist ungültig.')
      const ids = [...new Set((Array.isArray(body.customer_ids) ? body.customer_ids : []).filter(istUuid))] as string[]
      if (ids.length === 0) return fehler('Keine Empfänger angegeben.')
      if (ids.length > MAX_BATCH) return fehler(`Höchstens ${MAX_BATCH} Empfänger je Aufruf.`)

      const kr = await fetch(`${url}/rest/v1/newsletter_kampagnen?id=eq.${kid}&select=betreff,text&limit=1`, { headers })
      if (!kr.ok) return fehler('Die Kampagne konnte nicht gelesen werden.', 502)
      const kampagne = ((await kr.json()) as { betreff: string; text: string }[])[0]
      if (!kampagne) return fehler('Kampagne nicht gefunden.', 404)

      const [cr, vr, firma] = await Promise.all([
        fetch(`${url}/rest/v1/customers?id=in.(${ids.join(',')})&select=${KUNDE_FELDER}`, { headers }),
        fetch(`${url}/rest/v1/newsletter_versand?kampagne_id=eq.${kid}&customer_id=in.(${ids.join(',')})&select=id,customer_id,status`, { headers }),
        anbieter(),
      ])
      if (!cr.ok) return fehler('Die Kunden konnten nicht gelesen werden.', 502)
      const kunden = new Map(((await cr.json()) as KundeZeile[]).map((k) => [k.id, k]))
      const vorhanden = new Map(vr.ok ? ((await vr.json()) as { id: string; customer_id: string; status: string }[]).map((v) => [v.customer_id, v]) : [])

      const client = await mailClient(process.env.RESEND_API_KEY, 'sonstiges')
      const ergebnis = { gesendet: 0, fehler: 0, uebersprungen: 0, schon_erledigt: 0 }

      for (const id of ids) {
        const alt = vorhanden.get(id)
        if (alt && alt.status !== 'fehler') { ergebnis.schon_erledigt++; continue }   // nie doppelt senden
        const k = kunden.get(id)
        let status: 'gesendet' | 'fehler' | 'uebersprungen'
        let meldung: string | null = null
        const email = k?.email?.trim() || ''
        if (!k) { status = 'uebersprungen'; meldung = 'Kunde nicht gefunden' }
        else {
          const grund = ausschlussGrund(k)
          if (grund) { status = 'uebersprungen'; meldung = AUSSCHLUSS_TEXT[grund] }
          else if (!k.newsletter_token) { status = 'uebersprungen'; meldung = 'kein Abmelde-Schlüssel vorhanden' }
          else {
            const { error } = await client.emails.send({
              from: absender(), to: [email], subject: betreffSauber(kampagne.betreff),
              html: newsletterHtml({ text: kampagne.text, anbieter: firma, abmeldeUrl: abmeldeUrl(basis(), k.newsletter_token) }),
            })
            if (error) { status = 'fehler'; meldung = error.message.slice(0, 300) } else status = 'gesendet'
          }
        }
        ergebnis[status]++
        const zeile = { kampagne_id: kid, customer_id: k ? id : null, email: email || '(keine)', status, fehler: meldung }
        if (alt) await fetch(`${url}/rest/v1/newsletter_versand?id=eq.${alt.id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ status, fehler: meldung, email: zeile.email }) })
        else await fetch(`${url}/rest/v1/newsletter_versand`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(zeile) })
      }
      return NextResponse.json({ success: true, ...ergebnis })
    }

    return fehler('Unbekannte Aktion.')
  } catch (err) {
    return serverErrorResponse(err, 'newsletter/POST')
  }
}
