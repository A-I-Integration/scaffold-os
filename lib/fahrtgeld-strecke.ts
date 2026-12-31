// ============================================================
// SCAFFOLD OS – Strecke Wohnadresse → Firmenadresse (nur auf dem Server)
// Adressen werden über OpenStreetMap (Nominatim) gefunden, die Strecke kommt vom Routing-Dienst OSRM
// (Straßenroute: die kürzeste der vorgeschlagenen Routen, sonst die schnellste). Beide Dienste sind kostenlos und für gelegentliche Abfragen gedacht.
// Kann ein Dienst nicht antworten, gibt es keine erfundene Zahl, sondern eine klare Meldung.
// ============================================================
import { buildTable, geocodeAddress, type GeoPoint } from './routing'
import { externerDienstAktiv } from '@/lib/externe-dienste-server'
import { dienstAusMeldung } from '@/lib/externe-dienste'

const OSRM_ROUTE = 'https://router.project-osrm.org/route/v1/driving'

/** Kürzeste der vom Routing-Dienst vorgeschlagenen Straßenrouten in Metern (schnellste und Alternativen), oder null. */
async function kuerzesteRouteMeter(a: { lat: number; lng: number }, b: { lat: number; lng: number }): Promise<number | null> {
  try {
    const res = await fetch(`${OSRM_ROUTE}/${a.lng},${a.lat};${b.lng},${b.lat}?alternatives=3&overview=false`, { headers: { 'User-Agent': 'SCAFFOLD-OS/1.0 (Geruestbau; Kontakt: noreply@scaffoldos.de)' } })
    if (!res.ok) return null
    const j = await res.json()
    if (j.code !== 'Ok' || !Array.isArray(j.routes)) return null
    const m = (j.routes as { distance?: number }[]).map(r => r.distance).filter((d): d is number => typeof d === 'number' && d > 0)
    return m.length ? Math.min(...m) : null
  } catch { return null }
}

export type StreckeErgebnis = { ok: true; km: number } | { ok: false; fehler: string }

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

export async function berechneStreckeKm(wohnadresse: string, firmenadresse: string): Promise<StreckeErgebnis> {
  const wohn = wohnadresse.trim(), firma = firmenadresse.trim()
  if (!(await externerDienstAktiv('osm_dienste'))) return { ok: false, fehler: dienstAusMeldung('osm_dienste') }
  if (!wohn) return { ok: false, fehler: 'Bei dem Mitarbeiter ist keine Wohnadresse hinterlegt (oben unter Stammdaten eintragen).' }
  if (!firma) return { ok: false, fehler: 'Die Firmenadresse fehlt (Einstellungen → Firmenprofil: Straße, PLZ und Ort).' }
  const a = await geocodeAddress(wohn)
  if (!a) return { ok: false, fehler: `Die Wohnadresse „${wohn}“ wurde nicht gefunden. Bitte Straße, Hausnummer, PLZ und Ort prüfen.` }
  await pause(1100) // Fair-Use des Adress-Dienstes: höchstens eine Anfrage pro Sekunde
  const b = await geocodeAddress(firma)
  if (!b) return { ok: false, fehler: `Die Firmenadresse „${firma}“ wurde nicht gefunden. Bitte im Firmenprofil prüfen.` }
  const punkte: GeoPoint[] = [
    { label: 'Wohnung', address: wohn, lat: a.lat, lng: a.lng },
    { label: 'Betrieb', address: firma, lat: b.lat, lng: b.lng },
  ]
  const t = await buildTable(punkte)
  const kurz = await kuerzesteRouteMeter(a, b)
  const meter = kurz ?? t.distances?.[0]?.[1]
  if (typeof meter !== 'number' || !Number.isFinite(meter) || meter <= 0) return { ok: false, fehler: 'Der Routing-Dienst hat gerade keine Strecke geliefert. Bitte später noch einmal versuchen oder die Entfernung von Hand eintragen.' }
  return { ok: true, km: Math.round(meter / 100) / 10 }
}
