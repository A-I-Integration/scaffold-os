import { BUNDESLAENDER, bundeslandCode, bundeslandName, type BundeslandCode } from '@/lib/feiertage'
import { externerDienstAktiv } from '@/lib/externe-dienste-server'
import { erstelleNominatim, landZuCode, type Geocoder } from '@/lib/geodaten/geocoder'

// Bundesland des Betriebs: zuerst die Auswahl im Firmenprofil (company_settings.bundesland), sonst aus der Postleitzahl der Firmendaten (company_settings.zip), über den Adressdienst (OpenStreetMap/Nominatim).
// Ist der Dienst ausgeschaltet oder findet er nichts, gibt es kein Bundesland (dann gelten nur die bundesweiten Feiertage).
// Ergebnis wird je PLZ 24 Stunden zwischengespeichert (nur Treffer), damit der öffentliche Dienst nicht belastet wird.
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const TTL_MS = 24 * 3_600_000
let geocoder: Geocoder | null = null
const cache = new Map<string, { bis: number; code: BundeslandCode }>()

export interface FirmaBundesland { code: BundeslandCode; name: string; plz: string; quelle: 'manuell' | 'plz' }

export async function firmaBundesland(): Promise<FirmaBundesland | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const h = { apikey: key, Authorization: `Bearer ${key}` }
    // Spalte bundesland kommt per SQL (phase-251); fehlt sie noch, läuft die Abfrage ohne.
    let r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=zip,bundesland`, { headers: h })
    if (!r.ok) r = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=zip`, { headers: h })
    if (!r.ok) return null
    const zeile = (await r.json())?.[0]
    const plz = String(zeile?.zip ?? '').trim()
    const manuell = BUNDESLAENDER.find((b) => b.code === String(zeile?.bundesland ?? '').trim())
    if (manuell) return { code: manuell.code, name: manuell.name, plz: /^\d{5}$/.test(plz) ? plz : '', quelle: 'manuell' }
    if (!/^\d{5}$/.test(plz)) return null
    const hit = cache.get(plz)
    if (hit && hit.bis > Date.now()) return { code: hit.code, name: bundeslandName(hit.code), plz, quelle: 'plz' }
    if (!(await externerDienstAktiv('osm_dienste'))) return null
    geocoder ??= erstelleNominatim({ kontakt: process.env.GEOCODER_KONTAKT || 'info@scaffoldos.de' })
    if (!geocoder.plz) return null
    const t = await geocoder.plz(plz, landZuCode('Deutschland'))
    const code = bundeslandCode(t?.bundesland)
    if (!code) return null
    cache.set(plz, { bis: Date.now() + TTL_MS, code })
    return { code, name: bundeslandName(code), plz, quelle: 'plz' }
  } catch { return null }
}
