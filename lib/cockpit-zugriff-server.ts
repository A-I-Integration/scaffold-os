// ============================================================
// SCAFFOLD OS – wer darf das Umsatz-Cockpit sehen? (Server)
// Freigabe je Benutzer in der Tabelle cockpit_zugriff (nur per Service-Rolle les- und schreibbar).
// Fehlt die Tabelle, sieht NIEMAND das Cockpit (sicherer Standard).
// Verwalten darf nur ein Admin, und zwar: ein bereits Freigeschalteter, oder – solange noch niemand freigeschaltet ist – jeder Admin (Ersteinrichtung).
// ============================================================

type Cfg = { url: string; headers: Record<string, string> }

/** Alle freigeschalteten Benutzer-IDs; null = Tabelle fehlt oder nicht lesbar. */
export async function ladeCockpitFreigaben(c: Cfg): Promise<Set<string> | null> {
  try {
    const r = await fetch(`${c.url}/rest/v1/cockpit_zugriff?select=user_id&limit=500`, { headers: c.headers, cache: 'no-store' })
    if (!r.ok) return null
    return new Set(((await r.json()) as { user_id: string }[]).map((x) => x.user_id))
  } catch { return null }
}

export function darfCockpitVerwalten(rolle: string, userId: string, freigaben: Set<string> | null): boolean {
  if (rolle !== 'admin' || !freigaben) return false
  return freigaben.size === 0 || freigaben.has(userId)
}
