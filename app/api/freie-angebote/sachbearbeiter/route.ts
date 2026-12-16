import { NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { anzeigeName, teileMehrfachNamen } from '@/lib/sachbearbeiter'

// ============================================================
// SCAFFOLD OS – Auswahlliste „Sachbearbeiter“ im Freien Angebot (Admin + Disposition)
// Liefert nur Namen der Büro-Logins (Admin, Disposition, Bauleitung) und wer gerade angemeldet ist – keine Kontakt- oder Personaldaten.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}` }

export async function GET() {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  try {
    const p = await fetch(`${url}/rest/v1/profiles?role=in.(admin,disponent,bauleiter)&select=id,email,full_name&limit=200`, { headers, cache: 'no-store' })
    if (!p.ok) throw new Error(await p.text())
    const profile = (await p.json()) as { id: string; email: string | null; full_name: string | null }[]
    // Namen aus der Mitarbeiterkartei, wenn der Login dort verknüpft ist (nur Vor- und Nachname)
    const ids = profile.map((x) => x.id)
    let namen = new Map<string, { first_name: string; last_name: string }>()
    if (ids.length) {
      const e = await fetch(`${url}/rest/v1/employees?user_id=in.(${ids.join(',')})&select=user_id,first_name,last_name`, { headers, cache: 'no-store' })
      if (e.ok) namen = new Map(((await e.json()) as { user_id: string; first_name: string; last_name: string }[]).map((x) => [x.user_id, x]))
    }
    const personen = profile
      .map((x) => ({ id: x.id, name: anzeigeName({ full_name: x.full_name, email: x.email, ...namen.get(x.id) }) }))
      .filter((x) => x.name)
    // Trägt ein Login mehrere Namen („Anna Muster & Bernd Beispiel“), wird jeder Name einzeln wählbar
    const einzeln = teileMehrfachNamen(personen).sort((a, b) => a.name.localeCompare(b.name, 'de'))
    return NextResponse.json({ success: true, personen: einzeln, ich: rolle.userId })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/sachbearbeiter') }
}
