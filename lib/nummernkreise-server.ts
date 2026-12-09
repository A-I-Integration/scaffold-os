// Server-Helfer für die Nummernkreise: nächste Nummer je Kategorie ziehen, Fehler fressen (die Automatik soll kein
// Speichern blockieren – fehlt die SQL oder ist der Dienst gerade nicht da, bleibt das Feld leer und wird beim nächsten
// Aufruf nachgezogen).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }

export async function naechsteNummerServer(category: string): Promise<string | null> {
  try {
    const r = await fetch(`${url}/rest/v1/rpc/next_number`, { method: 'POST', headers, body: JSON.stringify({ p_category: category }) })
    if (!r.ok) return null
    const raw = await r.json()
    const t = typeof raw === 'string' ? raw : Array.isArray(raw) && raw.length > 0 ? String(raw[0]) : ''
    return t || null
  } catch { return null }
}
