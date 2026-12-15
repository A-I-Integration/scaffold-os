import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse } from '@/lib/auth'
import { oeffentlichRateLimitPruefen } from '@/lib/rate-limit'
import { TOKEN_MUSTER, UUID_MUSTER, pruefeEingabe, pruefeDateiAngaben, sichererDateiname, dateikopfPasst, naechsteAnfrageNummer, zugangStatus, kundeFuerPortal, MAX_DATEI_BYTES, CODE_MUSTER, OFFEN, MAX_DATEIEN_GESAMT, haengeNachtrag, nachreichParameter } from '@/lib/anfragen'
import { sbUrl, sbHeaders, tabelleFehlt, MIGRATION, schreibeProtokoll, signierteUploadUrl, leseDateikopf, loescheDatei, benachrichtige, sendeBestaetigung } from '@/lib/anfragen-server'

// ============================================================
// SCAFFOLD OS – Kundenportal: Anfrage einreichen (öffentlich, Zugangslink statt Konto)
//   GET  ?token=…                → Firmenname und ggf. Kundenname für die Begrüßung
//   POST {aktion:'start', token, …Formular, dateien:[{name,type,size}]}
//        → Anfrage als ENTWURF speichern, je Datei eine kurzlebige Upload-Adresse (direkt in den privaten Speicher)
//   POST {aktion:'abschliessen', token, anfrage_id}
//        → Dateien serverseitig prüfen (Größe, Dateikopf), Anfrage auf „Neu“ setzen, Büro benachrichtigen.
//          Mehrfaches Abschließen ist unschädlich (kein zweiter Eintrag, keine zweite Mail).
//   POST {aktion:'nachreichen_start', token, anfrage_id, code, dateien:[…]} / {aktion:'nachreichen_abschliessen', token, anfrage_id, code, zusatz}
//        → Kunde ergänzt eine offene Anfrage (Dateien, Hinweis). Nur mit dem geheimen Nachreich-Code der Anfrage; Büro wird benachrichtigt.
// Der Entwurf ist im Büro unsichtbar, bis er abgeschlossen ist.
// ============================================================

const neuerCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('')
const fehler = (m: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ success: false, error: m, ...extra }, { status, headers: { 'Cache-Control': 'no-store' } })
const ungueltigerLink = () => fehler('Dieser Link ist ungültig, abgelaufen oder wurde widerrufen.', 404)

async function ladeZugang(token: string) {
  if (!TOKEN_MUSTER.test(token)) return null
  const abfrage = (felder: string) => fetch(`${sbUrl()}/rest/v1/anfrage_zugaenge?token=eq.${token}&select=${felder}`, { headers: sbHeaders() })
  let r = await abfrage('id,customer_id,bezeichnung,expires_at,revoked_at,ansprechpartner,ansprechpartner_email,ansprechpartner_telefon')
  if (!r.ok && /ansprechpartner/.test(await r.clone().text())) r = await abfrage('id,customer_id,bezeichnung,expires_at,revoked_at') // Datenbank ohne SQL phase-208
  if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) throw Object.assign(new Error(MIGRATION), { migration: true }); throw new Error(t) }
  const z = (await r.json())?.[0]
  return z && zugangStatus(z) === 'aktiv' ? z : null
}

export async function GET(req: NextRequest) {
  try {
    const rl = oeffentlichRateLimitPruefen(req, 'portal-get', { max: 60, fensterMs: 10 * 60_000 }); if (!rl.ok) return rl.response
    const z = await ladeZugang(req.nextUrl.searchParams.get('token') || '')
    if (!z) return ungueltigerLink()
    const [fr, kr] = await Promise.all([
      fetch(`${sbUrl()}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=company_name,phone,email`, { headers: sbHeaders() }),
      z.customer_id ? fetch(`${sbUrl()}/rest/v1/customers?id=eq.${z.customer_id}&select=name,contact_person,email,phone`, { headers: sbHeaders() }) : Promise.resolve(null),
    ])
    const f = fr.ok ? (await fr.json())?.[0] : null
    const k = kr && kr.ok ? (await kr.json())?.[0] : null
    // Nachreichen: Referenz der Anfrage zeigen, wenn Code und Anfrage zusammenpassen und die Anfrage noch offen ist
    const np = nachreichParameter(req.nextUrl.searchParams.get('nachreichen'))
    let nachreichen: { nummer: string | null; offen: boolean } | null = null
    if (np) { const a = await ladeNachreichAnfrage(np.id, np.code, z.id); nachreichen = a ? { nummer: a.nummer, offen: OFFEN.includes(a.status) } : { nummer: null, offen: false } }
    return NextResponse.json({ success: true, nachreichen, firma: f ? { name: f.company_name || null, telefon: f.phone || null, email: f.email || null } : null, kunde: kundeFuerPortal(k, z) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: any) { return err?.migration ? fehler(MIGRATION, 503) : serverErrorResponse(err, 'public/anfrage GET') }
}

export async function POST(req: NextRequest) {
  try {
    let b: any
    try { b = await req.json() } catch { return fehler('Ungültige Anfrage.') }
    const aktion = b?.aktion
    if (!['start', 'abschliessen', 'nachreichen_start', 'nachreichen_abschliessen'].includes(aktion)) return fehler('Ungültige Anfrage.')
    const rl = oeffentlichRateLimitPruefen(req, `portal-${aktion}`, aktion === 'start' || aktion === 'nachreichen_start' ? { max: 10, fensterMs: 60 * 60_000 } : { max: 40, fensterMs: 60 * 60_000 })
    if (!rl.ok) return rl.response
    const z = await ladeZugang(String(b.token || ''))
    if (!z) return ungueltigerLink()
    if (aktion === 'nachreichen_start') return await nachreichenStart(b, z)
    if (aktion === 'nachreichen_abschliessen') return await nachreichenAbschliessen(b, z)
    return aktion === 'start' ? await start(b, z) : await abschliessen(b, z, new URL(req.url).origin, String(b.token))
  } catch (err: any) { return err?.migration ? fehler(MIGRATION, 503) : serverErrorResponse(err, 'public/anfrage POST') }
}

async function start(b: any, z: { id: string; customer_id: string | null }) {
  // Bots füllen das versteckte Feld: still „Erfolg“ melden, nichts speichern
  if (b.website) return NextResponse.json({ success: true, anfrage_id: null, uploads: [] })
  const e = pruefeEingabe(b); if (!e.ok) return fehler(e.fehler)
  const d = pruefeDateiAngaben(b.dateien); if (!d.ok) return fehler(d.fehler)

  const basis = { ...e.daten, zugang_id: z.id, customer_id: z.customer_id || null, status: 'entwurf' }
  const anlegen = (daten: Record<string, unknown>) => fetch(`${sbUrl()}/rest/v1/externe_anfragen`, { method: 'POST', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(daten) })
  // Nachreich-Code (SQL phase-anfrage-nachreichen): fehlt die Spalte noch, wird die Anfrage ohne Nachreichen gespeichert
  let cr = await anlegen({ ...basis, nachreich_code: neuerCode() })
  if (!cr.ok) { const t0 = await cr.clone().text(); if (/nachreich_code/i.test(t0)) cr = await anlegen(basis) }
  if (!cr.ok) { const t = await cr.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
  const anfrage = (await cr.json())?.[0]
  if (!anfrage?.id) throw new Error('Anfrage konnte nicht angelegt werden')

  const uploads: { index: number; url: string }[] = []
  for (let i = 0; i < d.dateien.length; i++) {
    const f = d.dateien[i]
    const pfad = `${anfrage.id}/${crypto.randomUUID()}-${sichererDateiname(f.name)}`
    const url = await signierteUploadUrl(pfad)
    if (!url) { await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${anfrage.id}`, { method: 'DELETE', headers: sbHeaders() }); return fehler('Der Datei-Upload ist gerade nicht verfügbar. Bitte später erneut versuchen.', 503) }
    const ir = await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ anfrage_id: anfrage.id, dateiname: f.name.slice(0, 200), mime: f.type || null, groesse: f.size, storage_path: pfad, geprueft: false }) })
    if (!ir.ok) throw new Error(await ir.text())
    uploads.push({ index: i, url })
  }
  return NextResponse.json({ success: true, anfrage_id: anfrage.id, uploads }, { headers: { 'Cache-Control': 'no-store' } })
}

async function abschliessen(b: any, z: { id: string }, origin: string, token: string) {
  const id = String(b.anfrage_id || '')
  if (!UUID_MUSTER.test(id)) return fehler('Ungültige Anfrage.')
  const ar = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${id}&zugang_id=eq.${z.id}&select=id,status,nummer,nachreich_code`, { headers: sbHeaders() })
  let ar2 = ar
  if (!ar.ok && /nachreich_code/i.test(await ar.clone().text())) ar2 = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${id}&zugang_id=eq.${z.id}&select=id,status,nummer`, { headers: sbHeaders() })
  if (!ar2.ok) throw new Error(await ar2.text())
  const a = (await ar2.json())?.[0]
  if (!a) return fehler('Anfrage nicht gefunden.', 404)
  const code: string | null = a.nachreich_code && CODE_MUSTER.test(a.nachreich_code) ? a.nachreich_code : null
  // Schon abgeschickt (Doppelklick, erneuter Aufruf): nichts mehr tun
  if (a.status !== 'entwurf') return NextResponse.json({ success: true, nummer: a.nummer, code, bereitsAbgeschickt: true })

  // Dateien prüfen: vorhanden, Größe wie angegeben, Dateikopf passt zur Endung. Unzulässiges wird sofort gelöscht.
  const { dateien, abgelehnt } = await pruefeUnpruefteDateien(id)
  if (abgelehnt.length) return fehler(`Diese Dateien wurden nicht angenommen (nicht vollständig hochgeladen oder Dateityp stimmt nicht): ${abgelehnt.join(', ')}. Bitte erneut absenden.`, 422, { abgelehnt })
  if (dateien.length) await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien?anfrage_id=eq.${id}&geprueft=eq.false`, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ geprueft: true }) })

  // Entwurf → Neu (nur wenn noch Entwurf: zwei gleichzeitige Aufrufe erzeugen nur EINEN Eingang)
  const jahr = new Date().getFullYear()
  for (let versuch = 0; versuch < 4; versuch++) {
    const nr = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?nummer=like.AF-${jahr}-*&select=nummer&limit=5000`, { headers: sbHeaders() })
    if (!nr.ok) throw new Error(await nr.text())
    const nummer = naechsteAnfrageNummer(((await nr.json()) as { nummer: string }[]).map((x) => x.nummer), jahr)
    const pr = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${id}&status=eq.entwurf`, {
      method: 'PATCH', headers: { ...sbHeaders(), Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'neu', nummer, eingereicht_am: new Date().toISOString(), updated_at: new Date().toISOString() }),
    })
    if (pr.ok) {
      const rows = await pr.json()
      if (!rows?.length) { // jemand war schneller
        const cur = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${id}&select=nummer`, { headers: sbHeaders() })
        return NextResponse.json({ success: true, nummer: (await cur.json())?.[0]?.nummer || null, code, bereitsAbgeschickt: true })
      }
      await schreibeProtokoll(id, { aktion: 'eingereicht', nach: 'neu', text: `Anfrage ${nummer} über den Zugangslink eingegangen${dateien.length ? ` (${dateien.length} Datei${dateien.length === 1 ? '' : 'en'})` : ''}.` })
      const mail = await benachrichtige(id) // Fehler werden an der Anfrage vermerkt und lassen sich im Büro wiederholen
      // Eingangsbestätigung an den Kunden (nur mit E-Mail-Adresse); ein Fehler hier ändert nichts an der gespeicherten Anfrage
      const nl = code ? `${origin}/portal/${token}?nachreichen=${id}.${code}` : null
      const best = await sendeBestaetigung(id, nl)
      if (!best.ok) await schreibeProtokoll(id, { aktion: 'bestaetigung', text: `Bestätigungs-Mail an den Kunden fehlgeschlagen: ${best.fehler}` })
      return NextResponse.json({ success: true, nummer, code, benachrichtigt: mail.ok })
    }
    const t = await pr.text()
    if (!/duplicate|unique|23505/i.test(t)) throw new Error(t)
  }
  throw new Error('Nummernvergabe fehlgeschlagen')
}

/** Alle noch ungeprüften Dateien einer Anfrage prüfen: vorhanden, Größe wie angegeben, Dateikopf passt zur Endung. Unzulässiges wird sofort gelöscht. */
async function pruefeUnpruefteDateien(anfrageId: string) {
  const dr = await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien?anfrage_id=eq.${anfrageId}&geprueft=eq.false&select=id,dateiname,groesse,storage_path`, { headers: sbHeaders() })
  if (!dr.ok) throw new Error(await dr.text())
  const dateien = (await dr.json()) as { id: string; dateiname: string; groesse: number; storage_path: string }[]
  const abgelehnt: string[] = []
  for (const f of dateien) {
    const k = await leseDateikopf(f.storage_path)
    const gut = !!k && k.groesse > 0 && k.groesse <= MAX_DATEI_BYTES && k.groesse === Number(f.groesse) && dateikopfPasst(f.dateiname, k.kopf)
    if (!gut) {
      abgelehnt.push(f.dateiname)
      await loescheDatei(f.storage_path)
      await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien?id=eq.${f.id}`, { method: 'DELETE', headers: sbHeaders() })
    }
  }
  return { dateien, abgelehnt }
}

/** Anfrage zu Id, Code und Zugangslink; null, wenn sie nicht existiert oder der Code nicht passt (kein Hinweis, was davon). */
async function ladeNachreichAnfrage(id: string, code: string, zugangId: string) {
  if (!UUID_MUSTER.test(id) || !CODE_MUSTER.test(code)) return null
  const r = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${id}&zugang_id=eq.${zugangId}&nachreich_code=eq.${code}&select=id,status,nummer,beschreibung`, { headers: sbHeaders() })
  if (!r.ok) { const t = await r.text(); if (/nachreich_code/i.test(t)) return null; throw new Error(t) }
  return (await r.json())?.[0] as { id: string; status: string; nummer: string | null; beschreibung: string | null } | undefined ?? null
}
const NICHT_MEHR = 'Diese Anfrage kann nicht mehr ergänzt werden, weil sie schon bearbeitet wurde oder der Link nicht passt. Bitte rufen Sie uns kurz an oder schicken Sie eine neue Anfrage.'

type NachreichBody = { anfrage_id?: unknown; code?: unknown; dateien?: unknown; zusatz?: unknown }
async function nachreichenStart(b: NachreichBody, z: { id: string }) {
  const a = await ladeNachreichAnfrage(String(b.anfrage_id || ''), String(b.code || ''), z.id)
  if (!a || !OFFEN.includes(a.status)) return fehler(NICHT_MEHR, 404)
  const d = pruefeDateiAngaben(b.dateien ?? []); if (!d.ok) return fehler(d.fehler)
  const vr = await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien?anfrage_id=eq.${a.id}&select=id`, { headers: sbHeaders() })
  if (!vr.ok) throw new Error(await vr.text())
  if (((await vr.json()) as unknown[]).length + d.dateien.length > MAX_DATEIEN_GESAMT) return fehler(`Zu dieser Anfrage sind schon viele Dateien hinterlegt (höchstens ${MAX_DATEIEN_GESAMT}). Bitte schicken Sie den Rest per E-Mail.`)
  const uploads: { index: number; url: string }[] = []
  for (let i = 0; i < d.dateien.length; i++) {
    const f = d.dateien[i]
    const pfad = `${a.id}/${crypto.randomUUID()}-${sichererDateiname(f.name)}`
    const url = await signierteUploadUrl(pfad)
    if (!url) return fehler('Der Datei-Upload ist gerade nicht verfügbar. Bitte später erneut versuchen.', 503)
    const ir = await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ anfrage_id: a.id, dateiname: f.name.slice(0, 200), mime: f.type || null, groesse: f.size, storage_path: pfad, geprueft: false }) })
    if (!ir.ok) throw new Error(await ir.text())
    uploads.push({ index: i, url })
  }
  return NextResponse.json({ success: true, uploads }, { headers: { 'Cache-Control': 'no-store' } })
}

async function nachreichenAbschliessen(b: NachreichBody, z: { id: string }) {
  const a = await ladeNachreichAnfrage(String(b.anfrage_id || ''), String(b.code || ''), z.id)
  if (!a || !OFFEN.includes(a.status)) return fehler(NICHT_MEHR, 404)
  const zusatz = typeof b.zusatz === 'string' ? b.zusatz : ''
  const { dateien, abgelehnt } = await pruefeUnpruefteDateien(a.id)
  if (abgelehnt.length) return fehler(`Diese Dateien wurden nicht angenommen (nicht vollständig hochgeladen oder Dateityp stimmt nicht): ${abgelehnt.join(', ')}. Bitte erneut absenden.`, 422, { abgelehnt })
  const datumDe = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date())
  const neu = haengeNachtrag(a.beschreibung, zusatz, datumDe)
  const hatText = neu !== (a.beschreibung ?? '')
  if (!dateien.length && !hatText) return fehler('Bitte eine Datei auswählen oder einen Hinweis eintragen.')
  if (dateien.length) await fetch(`${sbUrl()}/rest/v1/externe_anfragen_dateien?anfrage_id=eq.${a.id}&geprueft=eq.false`, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ geprueft: true }) })
  const pr = await fetch(`${sbUrl()}/rest/v1/externe_anfragen?id=eq.${a.id}`, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ ...(hatText ? { beschreibung: neu } : {}), updated_at: new Date().toISOString() }) })
  if (!pr.ok) throw new Error(await pr.text())
  await schreibeProtokoll(a.id, { aktion: 'nachgereicht', text: `Kunde hat ergänzt${dateien.length ? `: ${dateien.length} Datei${dateien.length === 1 ? '' : 'en'}` : ''}${hatText ? `${dateien.length ? ' und' : ':'} einen Hinweis` : ''}.` })
  const mail = await benachrichtige(a.id, { dateien: dateien.length, text: hatText ? zusatz.trim() : '' })
  return NextResponse.json({ success: true, nummer: a.nummer, benachrichtigt: mail.ok })
}
