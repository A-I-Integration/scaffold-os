import { NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { geschenkSichtbar } from '@/lib/geburtstage'
import { istGutscheinKategorie } from '@/lib/personal-dokumente'

// ============================================================
// SCAFFOLD OS – Meine Dokumente (Mitarbeiter-Zugang)
// GET → die Dokumente, die das Büro für den eingeloggten Mitarbeiter freigegeben hat (Badge Social, Bescheinigungen …).
// Gefunden wird der Mitarbeiter über employees.user_id des Logins. Niemand sieht fremde Dokumente; interne Notizen bleiben im Büro.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const SPALTE_FEHLT = /PGRST204|42703|column .* does not exist|Could not find the '/i
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

export async function GET() {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'])
  if (!rolle.ok) return rolle.response
  try {
    const m = await fetch(`${url}/rest/v1/employees?user_id=eq.${rolle.userId}&select=id`, { headers })
    if (!m.ok) throw new Error(await m.text())
    const ids: string[] = (await m.json()).map((e: { id: string }) => e.id)
    if (!ids.length) return NextResponse.json({ success: true, dokumente: [], verknuepft: false })
    const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
    const lese = (felder: string) => fetch(`${url}/rest/v1/employee_documents?employee_id=in.(${ids.join(',')})&fuer_mitarbeiter=eq.true&select=${felder}&order=created_at.desc`, { headers })
    const basis = 'id,kategorie,bezeichnung,ausgestellt_am,gueltig_bis,file_name'
    // Geschenk-Felder gibt es erst nach dem SQL phase-179; davor ohne diese Spalten lesen
    let r = await lese(`${basis},gruss,gutschein_code,sichtbar_ab`)
    if (!r.ok && SPALTE_FEHLT.test(await r.clone().text())) r = await lese(basis)
    if (!r.ok) {
      const t = await r.text()
      // SQL phase-mitarbeiter-dokumente-sichtbar noch nicht ausgeführt: es kann noch nichts freigegeben sein
      if (SPALTE_FEHLT.test(t)) return NextResponse.json({ success: true, dokumente: [], verknuepft: true })
      throw new Error(t)
    }
    type Zeile = { kategorie: string; file_name: string | null; gruss?: string | null; gutschein_code?: string | null; sichtbar_ab?: string | null }
    const dokumente = ((await r.json()) as Zeile[])
      // Ein Geschenk darf auch ohne Datei da sein (nur Gutscheincode und Gruß) und erscheint erst ab dem eingetragenen Tag
      .filter((d) => (istGutscheinKategorie(d.kategorie) ? geschenkSichtbar(d.sichtbar_ab, heute) : !!d.file_name))
      .map(({ sichtbar_ab: _ab, ...d }) => d)
    return NextResponse.json({ success: true, dokumente, verknuepft: true })
  } catch (err) {
    return serverErrorResponse(err, 'meine-dokumente/GET')
  }
}
