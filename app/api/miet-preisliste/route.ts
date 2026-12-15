import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { bereinigeStaffel, pruefePreislisteEintrag } from '@/lib/miet-preisliste'

// ============================================================
// SCAFFOLD OS – Mietpreisliste (Gerüste mit Staffelpreisen, Anlieferungszonen)
// GET                      → alle Einträge (Chef, Disposition)
// POST { art, gruppe, bezeichnung, staffel:[{ab,preis}], id? }   → neu anlegen oder (mit id) ändern
// DELETE ?id=…             → Eintrag löschen
// Fehlt die Tabelle noch (SQL Phase 214), kommt tabelleFehlt:true statt eines Absturzes.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /miet_preisliste|42P01|PGRST205|does not exist/i.test(t)

export async function GET() {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const r = await fetch(`${url}/rest/v1/miet_preisliste?select=id,art,gruppe,bezeichnung,staffel,sortierung&order=sortierung.asc,bezeichnung.asc&limit=1000`, { headers })
    if (!r.ok) {
      const t = await r.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, eintraege: [], tabelleFehlt: true })
      throw new Error(t)
    }
    const zeilen = (await r.json()) as Array<{ staffel: unknown }>
    return NextResponse.json({ success: true, eintraege: zeilen.map((z) => ({ ...z, staffel: bereinigeStaffel(z.staffel) })), tabelleFehlt: false })
  } catch (err) { return serverErrorResponse(err, 'miet-preisliste/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage')
    const p = pruefePreislisteEintrag(b)
    if (!p.ok) return fehler(p.fehler)
    const id = b.id === undefined || b.id === null || b.id === '' ? null : String(b.id)
    if (id && !UUID.test(id)) return fehler('Ungültige ID.')
    const daten = { ...p.eintrag, created_by: rolle.userId }
    const r = id
      ? await fetch(`${url}/rest/v1/miet_preisliste?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ art: daten.art, gruppe: daten.gruppe, bezeichnung: daten.bezeichnung, staffel: daten.staffel }) })
      : await fetch(`${url}/rest/v1/miet_preisliste`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(daten) })
    if (!r.ok) {
      const t = await r.text()
      if (tabelleFehlt(t) && !/duplicate|unique/i.test(t)) return fehler('Die Tabelle für die Mietpreisliste fehlt noch. Bitte zuerst das SQL „phase-214“ ausführen.', 409)
      if (/duplicate|unique|23505/i.test(t)) return fehler('Diesen Eintrag gibt es schon (gleiches Gerüst und gleiche Standhöhe bzw. Zone).', 409)
      throw new Error(t)
    }
    return NextResponse.json({ success: true, eintrag: (await r.json())[0] ?? null })
  } catch (err) { return serverErrorResponse(err, 'miet-preisliste/POST') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!UUID.test(id)) return fehler('Ungültige ID.')
  try {
    const r = await fetch(`${url}/rest/v1/miet_preisliste?id=eq.${id}`, { method: 'DELETE', headers })
    if (!r.ok) throw new Error(await r.text())
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'miet-preisliste/DELETE') }
}
