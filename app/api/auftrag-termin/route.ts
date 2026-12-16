import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { VARIANTE_INFO, dauerText, endeDatum, endeZeit, pruefeEinplanung, terminTitel } from '@/lib/auftrag-termin'

// ============================================================
// SCAFFOLD OS – Auftrag im Terminplan einplanen (Admin + Disposition)
// POST { project_id, variante, von, von_zeit?, dauer_wert, dauer_einheit, regie?, sub_name?, notiz? }
// Legt einen betrieblichen Termin an der Baustelle an; die Farbe im Terminplan richtet sich nach der Variante.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
const tabelleFehlt = (t: string) => /kalender_termine/.test(t) && /(does not exist|schema cache|PGRST205|42P01)/i.test(t)

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const p = pruefeEinplanung(b)
  if (!p.ok) return fehler(p.fehler)
  const e = p.wert
  try {
    const pr = await fetch(`${url}/rest/v1/projects?id=eq.${e.project_id}&select=id,name,adresse`, { headers, cache: 'no-store' })
    if (!pr.ok) throw new Error(await pr.text())
    const projekt = (await pr.json())[0] as { id: string; name: string | null; adresse: string | null } | undefined
    if (!projekt) return fehler('Baustelle nicht gefunden.', 404)
    const bis = endeDatum(e.von, e.dauer_wert, e.dauer_einheit)
    const bisZeit = endeZeit(e.von_zeit, e.dauer_wert, e.dauer_einheit)
    const beschreibung = [
      `${VARIANTE_INFO[e.variante].label}`, `Dauer: ${dauerText(e.dauer_wert, e.dauer_einheit)}`,
      e.regie ? 'Regiearbeit: Zeiten festhalten, ohne Berechnung an den Kunden' : '', e.sub_name ? `Leistung/Subunternehmer: ${e.sub_name}` : '', e.notiz ?? '',
    ].filter(Boolean).join('\n')
    const termin = {
      titel: terminTitel(projekt.name || projekt.adresse || 'Baustelle', e.variante, e.regie), beschreibung, ort: projekt.adresse ? projekt.adresse.slice(0, 200) : null,
      von: e.von, bis, ganztaegig: !e.von_zeit, von_zeit: e.von_zeit, bis_zeit: bisZeit, art: 'betrieblich', project_id: e.project_id, erstellt_von: rolle.userId,
      variante: e.variante, dauer_wert: e.dauer_wert, dauer_einheit: e.dauer_einheit, regie: e.regie, sub_name: e.sub_name,
    }
    const r = await fetch(`${url}/rest/v1/kalender_termine`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(termin) })
    if (!r.ok) {
      const t = await r.text()
      if (tabelleFehlt(t)) return fehler('Für den Terminplan fehlt noch die Datenbank-Phase 217 (supabase/phase-217-terminplan.sql im Supabase SQL Editor ausführen).', 503)
      if (spalteFehlt(t)) return fehler('Die Datenbank-Erweiterung für die Einplanung fehlt noch (SQL phase-214-auftrag-termine.sql im Supabase SQL Editor ausführen).', 503)
      throw new Error(t)
    }
    const id = ((await r.json()) as { id: string }[])[0]?.id
    return NextResponse.json({ success: true, id, von: e.von, bis })
  } catch (err) { return serverErrorResponse(err, 'auftrag-termin') }
}
