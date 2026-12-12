// Bezugsangaben für den Rechnungskopf (Server): Projektname, Bestellnummer des Kunden, Zwischenaufmaß der Rechnung.
// Best effort wie die Kundennummer: fehlt etwas oder schlägt die Abfrage fehl, bleiben die Felder leer – ein Dokument scheitert deswegen nie.
import { aufmassBezugZu, type KopfBezug } from './rechnung-kopf'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface ProjektKopf { id: string; name?: string | null; bestellnummer?: string | null; za?: { nr: number; stichtag: string; rechnungId?: string }[] | null }

async function ladeProjekte(ids: string[]): Promise<Map<string, ProjektKopf>> {
  const aus = new Map<string, ProjektKopf>()
  if (ids.length === 0) return aus
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return aus
  const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
  const felder = ['id,name,bestellnummer,za:data->zwischenaufmasse', 'id,name']
  try {
    for (let von = 0; von < ids.length; von += 100) {
      const teil = ids.slice(von, von + 100).join(',')
      for (const f of felder) {
        const r = await fetch(`${url}/rest/v1/projects?id=in.(${teil})&select=${f}`, { headers })
        if (!r.ok) continue
        for (const p of (await r.json()) as ProjektKopf[]) aus.set(p.id, p)
        break
      }
    }
  } catch { /* ohne Bezug */ }
  return aus
}

/** Rechnungen um `projekt_name`, `bestellnummer` und `aufmass_bezug` ergänzen (nur Rechnungen mit Projekt). */
export async function ergaenzeRechnungskopf<T extends { id?: string; project_id?: string | null }>(rows: T[]): Promise<(T & KopfBezug)[]> {
  const ids = [...new Set(rows.map((r) => r.project_id).filter((i): i is string => typeof i === 'string' && UUID.test(i)))]
  const projekte = await ladeProjekte(ids)
  return rows.map((r) => {
    const p = r.project_id ? projekte.get(r.project_id) : undefined
    if (!p) return r as T & KopfBezug
    return {
      ...r,
      projekt_name: p.name || null,
      bestellnummer: p.bestellnummer || null,
      aufmass_bezug: r.id && Array.isArray(p.za) ? aufmassBezugZu(r.id, p.za) : null,
    }
  })
}
