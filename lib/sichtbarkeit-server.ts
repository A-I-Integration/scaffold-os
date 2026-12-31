// Server: Lese-Schalter für die Sichtbarkeit je Betrieb (company_settings.sichtbarkeit), 15 Sekunden Zwischenspeicher je Server-Instanz.
// Spalte fehlt oder ohne Datenbankzugang (Tests): nichts zusätzlich ausgeblendet. Lesefehler: zuletzt bekannter Wert, ohne einen solchen
// ist für alle einstellbaren Rollen alles ausgeblendet (Datenschutz vor Verfügbarkeit).
import { NextResponse } from 'next/server'
import { istAusgeblendet, ausgeblendeteBereiche, sichtbarkeitMeldung, sichtbarkeitSpalteFehlt, SICHTBARKEIT_BEREICHE, type SichtbarkeitBereich } from '@/lib/sichtbarkeit'

const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const TTL_MS = 15_000
const ALLES_AUS = Object.fromEntries(SICHTBARKEIT_BEREICHE.map((b) => [b.id, [...b.rollen]]))

let zwischenspeicher: { wert: unknown; bis: number } | null = null
let letzterBekannter: unknown | undefined

export function sichtbarkeitCacheLeeren(): void { zwischenspeicher = null }

async function ladeWert(): Promise<unknown> {
  const jetzt = Date.now()
  if (zwischenspeicher && zwischenspeicher.bis > jetzt) return zwischenspeicher.wert
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=sichtbarkeit`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      if (sichtbarkeitSpalteFehlt(text)) { zwischenspeicher = { wert: null, bis: jetzt + TTL_MS }; letzterBekannter = null; return null }
      return letzterBekannter !== undefined ? letzterBekannter : ALLES_AUS
    }
    const zeilen = await res.json()
    const wert = Array.isArray(zeilen) && zeilen[0] ? zeilen[0].sichtbarkeit ?? null : null
    zwischenspeicher = { wert, bis: jetzt + TTL_MS }
    letzterBekannter = wert
    return wert
  } catch {
    return letzterBekannter !== undefined ? letzterBekannter : ALLES_AUS
  }
}

/** Ist dieser Bereich für die Rolle in diesem Betrieb ausgeblendet? */
export async function bereichAusgeblendet(bereich: SichtbarkeitBereich, rolle: string | null | undefined): Promise<boolean> {
  if (!rolle || rolle === 'admin') return false
  return istAusgeblendet(await ladeWert(), bereich, rolle)
}

/** Alle für die Rolle ausgeblendeten Bereiche. */
export async function ausgeblendeteBereicheFuer(rolle: string | null | undefined): Promise<SichtbarkeitBereich[]> {
  if (!rolle || rolle === 'admin') return []
  return ausgeblendeteBereiche(await ladeWert(), rolle)
}

/** 403-Antwort, wenn der Bereich für die Rolle ausgeblendet ist, sonst null. Wird in den API-Routen direkt nach der Rollenprüfung aufgerufen. */
export async function sperreFuerBereich(bereich: SichtbarkeitBereich, rolle: string | null | undefined): Promise<NextResponse | null> {
  if (!(await bereichAusgeblendet(bereich, rolle))) return null
  return NextResponse.json({ success: false, ausgeblendet: true, error: sichtbarkeitMeldung(bereich) }, { status: 403 })
}
