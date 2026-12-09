import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { pruefeUnterschriftBild } from '@/lib/dokument-unterschrift'

// ============================================================
// SCAFFOLD OS – Meine Dokumente: vom Büro erstellte Dokumente (Mitarbeiter-Zugang)
// GET  → die für den eingeloggten Mitarbeiter freigegebenen Dokumente (Text, Status der Unterschrift)
// POST { id, unterschrift }  → Dokument digital unterschreiben (gezeichnete Unterschrift, Zeitpunkt, Prüfsumme des Textes)
// Gefunden wird der Mitarbeiter über employees.user_id. Niemand sieht oder unterschreibt fremde Dokumente.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROLLEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager']
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const spalteFehlt = (t: string) => /PGRST204|PGRST205|42703|42P01|column .* does not exist|Could not find the |schema cache/i.test(t)

async function meineIds(userId: string): Promise<string[]> {
  const m = await fetch(`${url}/rest/v1/employees?user_id=eq.${userId}&select=id`, { headers, cache: 'no-store' })
  if (!m.ok) throw new Error(await m.text())
  return (await m.json()).map((e: { id: string }) => e.id)
}

export async function GET() {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const ids = await meineIds(rolle.userId)
    if (!ids.length) return NextResponse.json({ success: true, dokumente: [] })
    const r = await fetch(`${url}/rest/v1/employee_erstellte_dokumente?employee_id=in.(${ids.join(',')})&fuer_mitarbeiter=eq.true&select=id,titel,inhalt,gesendet_am,unterschrift_noetig,unterschrieben_am&order=gesendet_am.desc`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (spalteFehlt(t)) return NextResponse.json({ success: true, dokumente: [] }); throw new Error(t) }
    return NextResponse.json({ success: true, dokumente: await r.json() })
  } catch (err) { return serverErrorResponse(err, 'meine-dokumente/erstellt/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  if (!b || !UUID.test(String(b.id))) return fehler('Dokument ungültig')
  const bild = pruefeUnterschriftBild(b.unterschrift)
  if (!bild.ok) return fehler(bild.fehler)
  try {
    const ids = await meineIds(rolle.userId)
    const r = await fetch(`${url}/rest/v1/employee_erstellte_dokumente?id=eq.${b.id}&fuer_mitarbeiter=eq.true&select=id,employee_id,inhalt,unterschrift_noetig,unterschrieben_am`, { headers, cache: 'no-store' })
    if (!r.ok) throw new Error(await r.text())
    const d = (await r.json())[0] as { id: string; employee_id: string; inhalt: string; unterschrift_noetig: boolean; unterschrieben_am: string | null } | undefined
    if (!d || !ids.includes(d.employee_id)) return fehler('Dokument nicht gefunden', 404)
    if (!d.unterschrift_noetig) return fehler('Für dieses Dokument ist keine Unterschrift vorgesehen.', 409)
    if (d.unterschrieben_am) return fehler('Dieses Dokument ist bereits unterschrieben.', 409)
    const hash = createHash('sha256').update(d.inhalt, 'utf8').digest('hex')
    // Nur schreiben, solange noch nicht unterschrieben (verhindert doppeltes Unterschreiben bei gleichzeitigen Aufrufen)
    const u = await fetch(`${url}/rest/v1/employee_erstellte_dokumente?id=eq.${d.id}&unterschrieben_am=is.null`, {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ unterschrieben_am: new Date().toISOString(), unterschrift: bild.dataUrl, unterschrift_hash: hash, unterschrieben_von: rolle.userId }),
    })
    if (!u.ok) throw new Error(await u.text())
    if (!(await u.json()).length) return fehler('Dieses Dokument ist bereits unterschrieben.', 409)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'meine-dokumente/erstellt/POST') }
}
