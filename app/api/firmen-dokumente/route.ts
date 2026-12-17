import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { pruefeFirmenDokument, pruefeMitarbeiterAnzahl } from '@/lib/firmen-dokumente'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Unternehmensdokumente (Admin + Disposition)
// Handelsregister, Freistellung, Versicherungen, Unbedenklichkeitsbescheinigungen u. a. mit Ablaufdatum.
// Dateien liegen im privaten Bucket company-documents; Ansehen nur über signed-url.
//
// GET                 → alle Dokumente
// POST multipart: kategorie, bezeichnung, aussteller?, ausgestellt_am?, gueltig_bis?, notiz?, file? (PDF/JPG/PNG, max. 10 MB), ersetzt_id? (altes Dokument wird nach dem Speichern gelöscht)
// DELETE ?id=…        → Eintrag und Datei löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const ERLAUBT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }
const FELDER = 'id,kategorie,bezeichnung,aussteller,ausgestellt_am,gueltig_bis,file_name,notiz,created_at'
const FELDER_MIT_ZAHL = `${FELDER},mitarbeiter_anzahl,mindestlohn_bestaetigt`
const MIGRATION_ZAHL = 'Für Mitarbeiterzahl und Mindestlohn-Bestätigung fehlt noch die Datenbank-Erweiterung (SQL phase-160-firmen-dokumente-mitarbeiterzahl.sql und phase-161-firmen-dokumente-mindestlohn.sql im Supabase SQL Editor ausführen).'
const MIGRATION = 'Die Datenbank-Erweiterung für Unternehmensdokumente fehlt noch (SQL phase-159-firmen-dokumente.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /firmen_dokumente|relation|does not exist|schema cache/i.test(t)

async function loescheDatei(pfad: string | null | undefined) {
  if (!pfad) return
  // Nachrangig: Der Eintrag ist weg, ein Rest im Bucket ist ohne Eintrag nicht mehr abrufbar.
  await fetch(`${url}/storage/v1/object/company-documents/${pfad}`, { method: 'DELETE', headers }).catch(() => undefined)
}

export async function GET() {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  try {
    const abfrage = (f: string) => fetch(`${url}/rest/v1/firmen_dokumente?select=${f}&order=kategorie.asc,created_at.desc`, { headers })
    let res = await abfrage(FELDER_MIT_ZAHL)
    // Spalte noch nicht angelegt (phase-160): ohne Mitarbeiterzahl laden, damit die Seite weiter funktioniert
    if (!res.ok) { const t = await res.clone().text(); if (/mitarbeiter_anzahl|mindestlohn_bestaetigt/.test(t)) res = await abfrage(FELDER) }
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, dokumente: await res.json() })
  } catch (err) {
    return serverErrorResponse(err, 'firmen-dokumente/GET')
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let form: FormData
  try { form = await req.formData() } catch { return fehler('Ungültige Anfrage') }
  const p = pruefeFirmenDokument({
    kategorie: form.get('kategorie'), bezeichnung: form.get('bezeichnung'), aussteller: form.get('aussteller'),
    ausgestellt_am: form.get('ausgestellt_am'), gueltig_bis: form.get('gueltig_bis'), notiz: form.get('notiz'),
  })
  if (!p.ok) return fehler(p.fehler)
  const z = pruefeMitarbeiterAnzahl(form.get('mitarbeiter_anzahl'))
  if (!z.ok) return fehler(z.fehler)
  const ersetztId = String(form.get('ersetzt_id') || '')
  if (ersetztId && !UUID.test(ersetztId)) return fehler('ersetzt_id ungültig')
  const datei = form.get('file')
  const file = datei instanceof File && datei.size > 0 ? datei : null
  if (file) {
    if (!ERLAUBT[file.type]) return fehler('Nur PDF, JPG oder PNG erlaubt.')
    if (file.size > 10 * 1024 * 1024) return fehler('Datei zu groß (max. 10 MB).')
  }
  try {
    let filePath: string | null = null
    if (file) {
      filePath = `${crypto.randomUUID()}.${ERLAUBT[file.type]}`
      const up = await fetch(`${url}/storage/v1/object/company-documents/${filePath}`, {
        method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': file.type }, body: Buffer.from(await file.arrayBuffer()),
      })
      if (!up.ok) throw new Error(`Storage-Upload fehlgeschlagen: ${up.status} ${await up.text()}`)
    }
    const ins = await fetch(`${url}/rest/v1/firmen_dokumente`, {
      method: 'POST', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ kategorie: p.kategorie, bezeichnung: p.bezeichnung, aussteller: p.aussteller, ausgestellt_am: p.ausgestellt_am, gueltig_bis: p.gueltig_bis, notiz: p.notiz, file_path: filePath, file_name: file ? file.name.slice(0, 200) : null, created_by: rolle.userId, ...(p.kategorie === 'lohnbuero' && z.wert !== null ? { mitarbeiter_anzahl: z.wert } : {}), ...(p.kategorie === 'lohnbuero' && form.get('mindestlohn_bestaetigt') === '1' ? { mindestlohn_bestaetigt: true } : {}) }),
    })
    if (!ins.ok) { const t = await ins.text(); await loescheDatei(filePath); if (/mitarbeiter_anzahl|mindestlohn_bestaetigt/.test(t)) return fehler(MIGRATION_ZAHL, 503); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const neu = (await ins.json())[0]
    // „Erneuern“: das alte Dokument erst löschen, wenn das neue sicher gespeichert ist
    if (ersetztId) {
      const alt = await fetch(`${url}/rest/v1/firmen_dokumente?id=eq.${ersetztId}&select=file_path`, { headers })
      const altZeile = alt.ok ? (await alt.json())[0] : null
      if (altZeile) {
        const del = await fetch(`${url}/rest/v1/firmen_dokumente?id=eq.${ersetztId}`, { method: 'DELETE', headers })
        if (del.ok) await loescheDatei(altZeile.file_path)
      }
    }
    return NextResponse.json({ success: true, dokument: neu })
  } catch (err) {
    return serverErrorResponse(err, 'firmen-dokumente/POST')
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('id erforderlich')
  try {
    const sel = await fetch(`${url}/rest/v1/firmen_dokumente?id=eq.${filterWert(id)}&select=file_path`, { headers })
    if (!sel.ok) throw new Error(await sel.text())
    const zeile = (await sel.json())[0]
    if (!zeile) return fehler('Nicht gefunden', 404)
    const del = await fetch(`${url}/rest/v1/firmen_dokumente?id=eq.${filterWert(id)}`, { method: 'DELETE', headers })
    if (!del.ok) throw new Error(await del.text())
    await loescheDatei(zeile.file_path)
    return NextResponse.json({ success: true })
  } catch (err) {
    return serverErrorResponse(err, 'firmen-dokumente/DELETE')
  }
}
