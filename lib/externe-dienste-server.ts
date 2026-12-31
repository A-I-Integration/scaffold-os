// Server: Lese-Schalter für die externen Dienste (company_settings.externe_dienste), 15 Sekunden Zwischenspeicher je Server-Instanz.
// Spalte fehlt oder ohne Datenbankzugang (Tests): Dienst an. Lesefehler: zuletzt bekannter Wert, ohne einen solchen aus (Datenschutz vor Verfügbarkeit).
import { dienstAktivAusWert, externeDiensteSpalteFehlt, type ExternerDienst } from '@/lib/externe-dienste'

const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const TTL_MS = 15_000

let zwischenspeicher: { wert: unknown; bis: number } | null = null
let letzterBekannter: unknown | undefined

export function externeDiensteCacheLeeren(): void { zwischenspeicher = null }

async function ladeWert(): Promise<unknown> {
  const jetzt = Date.now()
  if (zwischenspeicher && zwischenspeicher.bis > jetzt) return zwischenspeicher.wert
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=externe_dienste`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      if (externeDiensteSpalteFehlt(text)) { zwischenspeicher = { wert: null, bis: jetzt + TTL_MS }; letzterBekannter = null; return null }
      return letzterBekannter !== undefined ? letzterBekannter : { google_karten: false, osm_dienste: false, autodesk: false }
    }
    const zeilen = await res.json()
    const wert = Array.isArray(zeilen) && zeilen[0] ? zeilen[0].externe_dienste ?? null : null
    zwischenspeicher = { wert, bis: jetzt + TTL_MS }
    letzterBekannter = wert
    return wert
  } catch {
    return letzterBekannter !== undefined ? letzterBekannter : { google_karten: false, osm_dienste: false, autodesk: false }
  }
}

/** Darf eine Anfrage an diesen externen Dienst gehen? */
export async function externerDienstAktiv(dienst: ExternerDienst): Promise<boolean> {
  return dienstAktivAusWert(await ladeWert(), dienst)
}
