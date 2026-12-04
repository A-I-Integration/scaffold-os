// Kundennummer für Dokumente (Server): holt sie zu einer oder mehreren customer_id.
// Fehlt die Spalte noch (SQL phase-kundennummer nicht ausgeführt) oder schlägt die Abfrage fehl, bleibt die Nummer leer –
// ein Dokument darf deswegen nie scheitern.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function conf() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
  return { url, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` } }
}

/** customer_id → Kundennummer (nur Kunden mit Nummer) */
export async function kundennummernZu(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const gueltig = [...new Set(ids.filter((i): i is string => typeof i === 'string' && UUID.test(i)))]
  const aus = new Map<string, string>()
  if (gueltig.length === 0) return aus
  try {
    const { url, headers } = conf()
    for (let von = 0; von < gueltig.length; von += 100) {
      const r = await fetch(`${url}/rest/v1/customers?id=in.(${gueltig.slice(von, von + 100).join(',')})&select=id,kundennummer`, { headers })
      if (!r.ok) return aus
      for (const k of (await r.json()) as { id: string; kundennummer: string | null }[]) if (k.kundennummer && k.kundennummer.trim()) aus.set(k.id, k.kundennummer.trim())
    }
  } catch { /* ohne Nummer */ }
  return aus
}

export async function kundennummerZu(id: string | null | undefined): Promise<string | null> {
  return id ? (await kundennummernZu([id])).get(id) ?? null : null
}

/** Rechnungen (oder andere Zeilen mit customer_id) um `customer_number` ergänzen. */
export async function ergaenzeKundennummer<T extends { customer_id?: string | null }>(rows: T[]): Promise<(T & { customer_number: string | null })[]> {
  const nr = await kundennummernZu(rows.map((r) => r.customer_id))
  return rows.map((r) => ({ ...r, customer_number: (r.customer_id && nr.get(r.customer_id)) || null }))
}
