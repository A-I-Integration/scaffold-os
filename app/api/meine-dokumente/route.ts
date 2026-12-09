import { NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'

// ============================================================
// SCAFFOLD OS – Meine Dokumente (Mitarbeiter-Zugang)
// GET → die Dokumente, die das Büro für den eingeloggten Mitarbeiter freigegeben hat (Badge Social, Bescheinigungen …).
// Gefunden wird der Mitarbeiter über employees.user_id des Logins. Niemand sieht fremde Dokumente; interne Notizen bleiben im Büro.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

export async function GET() {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'])
  if (!rolle.ok) return rolle.response
  try {
    const m = await fetch(`${url}/rest/v1/employees?user_id=eq.${rolle.userId}&select=id`, { headers })
    if (!m.ok) throw new Error(await m.text())
    const ids: string[] = (await m.json()).map((e: { id: string }) => e.id)
    if (!ids.length) return NextResponse.json({ success: true, dokumente: [], verknuepft: false })
    const r = await fetch(`${url}/rest/v1/employee_documents?employee_id=in.(${ids.join(',')})&fuer_mitarbeiter=eq.true&select=id,kategorie,bezeichnung,ausgestellt_am,gueltig_bis,file_name&order=created_at.desc`, { headers })
    if (!r.ok) {
      const t = await r.text()
      // SQL phase-mitarbeiter-dokumente-sichtbar noch nicht ausgeführt: es kann noch nichts freigegeben sein
      if (/PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)) return NextResponse.json({ success: true, dokumente: [], verknuepft: true })
      throw new Error(t)
    }
    return NextResponse.json({ success: true, dokumente: (await r.json()).filter((d: { file_name: string | null }) => d.file_name), verknuepft: true })
  } catch (err) {
    return serverErrorResponse(err, 'meine-dokumente/GET')
  }
}
