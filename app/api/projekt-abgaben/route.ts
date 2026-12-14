import { NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ABGABE_VORLAUF, abgabeStatus } from '@/lib/abgabetermine'

// Dashboard: Anfragen & Angebote (Projekte in der Phase Anfrage/Angebot) mit Abgabetermin in den nächsten 14 Tagen oder schon überschritten.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

export async function GET() {
  const auth = await pruefeRolle(['admin', 'disponent'])
  if (!auth.ok) return auth.response
  try {
    const grenze = new Date(Date.now() + (ABGABE_VORLAUF + 1) * 86400000).toISOString().slice(0, 10)
    // archiviert_am fehlt in älteren Datenbanken: dann ohne diese Spalte laden
    let r = await fetch(`${url}/rest/v1/projects?dispo_phase=in.(anfrage,angebot)&archiviert_am=is.null&abgabedatum=lte.${grenze}&select=id,name,adresse,abgabedatum,abgabe_uhrzeit&order=abgabedatum.asc&limit=200`, { headers, cache: 'no-store' })
    if (!r.ok) r = await fetch(`${url}/rest/v1/projects?dispo_phase=in.(anfrage,angebot)&abgabedatum=lte.${grenze}&select=id,name,adresse,abgabedatum,abgabe_uhrzeit&order=abgabedatum.asc&limit=200`, { headers, cache: 'no-store' })
    if (!r.ok) return NextResponse.json({ success: true, projekte: [] })
    const heute = heuteIso()
    return NextResponse.json({ success: true, projekte: ((await r.json()) as { abgabedatum: string }[]).map((x) => ({ ...x, ...abgabeStatus(x.abgabedatum, heute) })) })
  } catch (e) { return serverErrorResponse(e, 'projekt-abgaben GET') }
}
