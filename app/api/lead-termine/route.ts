import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { istUuid, sortiereLeads, type LeadTermin } from '@/lib/lead-uebernahme'

// ============================================================
// SCAFFOLD OS – Terminanfragen (nur Hauptinstanz mit LEAD_INBOX; sonst 404)
//   GET   → Liste der gebuchten Termine mit Status (neu / übernommen)
//   PATCH → { id, kunde_id }: merkt den aus dem Lead entstandenen Kunden
// Den Kunden selbst legt die Seite über /api/kunden an (mit Dublettenprüfung).
// Nur Administrator und Disposition. Löschen gibt es nicht.
// Spalten kunde_id/uebernommen_am: supabase/lead-termine-uebernahme.sql
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

const BASIS = 'id,datum,uhrzeit,art,name,firma,email,telefon,nachricht,created_at'

export async function GET() {
  if (!process.env.LEAD_INBOX) return NextResponse.json({ error: 'Nur auf der Hauptinstanz verfügbar.' }, { status: 404 })
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const voll = `${BASIS},interessen,kunde_id,uebernommen_am`
    let res = await fetch(`${url}/rest/v1/lead_termine?select=${voll}&order=datum.desc,uhrzeit.desc&limit=500`, { headers, cache: 'no-store' })
    let migration = false
    if (!res.ok) {
      // Spalten aus den SQL-Dateien fehlen noch: mit Basisspalten laden und darauf hinweisen
      res = await fetch(`${url}/rest/v1/lead_termine?select=${BASIS}&order=datum.desc,uhrzeit.desc&limit=500`, { headers, cache: 'no-store' })
      migration = true
    }
    if (!res.ok) return NextResponse.json({ error: 'Termine konnten nicht geladen werden.' }, { status: 500 })
    const rows = (await res.json()) as LeadTermin[]
    // Kundennamen zu übernommenen Leads
    const ids = Array.from(new Set(rows.map((x) => x.kunde_id).filter((x): x is string => istUuid(x))))
    const namen: Record<string, string> = {}
    if (ids.length) {
      const kr = await fetch(`${url}/rest/v1/customers?id=in.(${ids.join(',')})&select=id,name`, { headers })
      if (kr.ok) for (const k of (await kr.json()) as { id: string; name: string }[]) namen[k.id] = k.name
    }
    const liste = sortiereLeads(rows).map((x) => ({ ...x, kunde_name: x.kunde_id ? namen[x.kunde_id] ?? null : null }))
    return NextResponse.json({ termine: liste, migrationFehlt: migration })
  } catch (e) {
    return serverErrorResponse(e)
  }
}

export async function PATCH(req: NextRequest) {
  if (!process.env.LEAD_INBOX) return NextResponse.json({ error: 'Nur auf der Hauptinstanz verfügbar.' }, { status: 404 })
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    if (!istUuid(body.id)) return NextResponse.json({ error: 'Ungültige Termin-ID.' }, { status: 400 })
    if (!istUuid(body.kunde_id)) return NextResponse.json({ error: 'Ungültige Kunden-ID.' }, { status: 400 })
    const kr = await fetch(`${url}/rest/v1/customers?id=eq.${body.kunde_id}&select=id`, { headers })
    if (!kr.ok || ((await kr.json()) as unknown[]).length === 0) return NextResponse.json({ error: 'Kunde nicht gefunden.' }, { status: 404 })
    const res = await fetch(`${url}/rest/v1/lead_termine?id=eq.${body.id}&select=id`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ kunde_id: body.kunde_id, uebernommen_am: new Date().toISOString() }),
    })
    if (!res.ok) {
      const t = await res.text()
      if (/kunde_id|uebernommen_am/.test(t)) return NextResponse.json({ error: 'Bitte zuerst supabase/lead-termine-uebernahme.sql ausführen.' }, { status: 409 })
      return NextResponse.json({ error: 'Speichern fehlgeschlagen.' }, { status: 500 })
    }
    if (((await res.json()) as unknown[]).length === 0) return NextResponse.json({ error: 'Termin nicht gefunden.' }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (e) {
    return serverErrorResponse(e)
  }
}
