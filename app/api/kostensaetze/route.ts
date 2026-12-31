import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { sperreFuerBereich } from '@/lib/sichtbarkeit-server'
import { KEINE_KOSTENSAETZE, normalisiereKostensaetze, pruefeKostensaetze } from '@/lib/kostensaetze'

// Kostensätze für den Deckungsbeitrag (Firmeneinstellung):
// GET → Sätze lesen (Admin/Disposition)
// PUT { lohnnebenProzent, fahrzeugProStunde, gemeinkostenProzent } → speichern (nur Admin)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const MIGRATION = 'Die Spalte für Kostensätze fehlt. Bitte zuerst die SQL phase-237-kostensaetze.sql in Supabase ausführen.'
const spalteFehlt = (t: string) => /kostensaetze/.test(t) && /(does not exist|schema cache|PGRST|42703)/i.test(t)

export async function GET() {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  const sperre = await sperreFuerBereich('loehne_kosten', r.role)
  if (sperre) return sperre
  try {
    const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=kostensaetze`, { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (spalteFehlt(t)) return NextResponse.json({ success: true, saetze: KEINE_KOSTENSAETZE, spalteFehlt: true, hinweis: MIGRATION }, { headers: { 'Cache-Control': 'no-store' } })
      throw new Error(t)
    }
    const row = ((await res.json()) as { kostensaetze?: unknown }[])[0]
    return NextResponse.json({ success: true, saetze: normalisiereKostensaetze(row?.kostensaetze) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'kostensaetze GET') }
}

export async function PUT(req: NextRequest) {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const fehler = pruefeKostensaetze(body)
    if (fehler) return NextResponse.json({ success: false, error: fehler }, { status: 400 })
    const saetze = normalisiereKostensaetze(body)
    const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ kostensaetze: saetze, updated_at: new Date().toISOString() }) })
    if (!res.ok) {
      const t = await res.text()
      if (spalteFehlt(t)) return NextResponse.json({ success: false, error: MIGRATION }, { status: 503 })
      throw new Error(t)
    }
    if (((await res.json()) as unknown[]).length === 0) return NextResponse.json({ success: false, error: 'Das Firmenprofil fehlt: bitte zuerst unter Einstellungen die Firmendaten speichern.' }, { status: 409 })
    return NextResponse.json({ success: true, saetze })
  } catch (err) { return serverErrorResponse(err, 'kostensaetze PUT') }
}
