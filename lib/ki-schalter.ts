// ============================================================
// SCAFFOLD OS – KI-Schalter je Betrieb (Einstellungen → KI-Funktionen)
//
// company_settings.ki_aktiv: true oder leer = KI-Funktionen an (bisheriges Verhalten), false = aus.
// Ist der Schalter aus, darf keine Anfrage an einen KI-Dienst gehen. Zwei Sperren:
//   1. kiGuard() am Anfang jeder KI-Route: antwortet mit 403 und einer klaren Meldung.
//   2. kiFetchMitRetry (lib/ki-fetch.ts) prüft noch einmal, falls eine Stelle die Route-Sperre nicht hat.
//
// Zwischenspeicher: 15 Sekunden je Server-Instanz. Nach dem Speichern wird er auf der speichernden Instanz sofort geleert;
// andere Instanzen übernehmen die Änderung spätestens nach 15 Sekunden.
// Fehlt die Spalte (SQL 228 noch nicht ausgeführt), gilt „an“. Kann der Wert aus anderem Grund nicht gelesen werden,
// gilt der zuletzt bekannte Wert, ohne einen solchen „aus“ (Datenschutz vor Verfügbarkeit). Ohne Datenbank-Zugangsdaten (nur Tests) gilt „an“.
// ============================================================

export const KI_AUS_MELDUNG = 'Die KI-Funktionen sind in diesem Betrieb ausgeschaltet. Ein Administrator kann sie unter Einstellungen → KI-Funktionen einschalten.'

const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const TTL_MS = 15_000

/** Wert aus der Datenbank: nur ein ausdrückliches false schaltet aus. */
export const kiAktivAusWert = (v: unknown): boolean => v !== false

/** Spalte fehlt in der Datenbank (SQL 228 noch nicht eingespielt). */
export const kiSpalteFehlt = (text: string): boolean => /ki_aktiv/.test(text) && /(column|schema cache|PGRST204|PGRST200|42703)/i.test(text)

let zwischenspeicher: { wert: boolean; bis: number } | null = null
let letzterBekannter: boolean | null = null

export function kiCacheLeeren(): void { zwischenspeicher = null }

export async function kiIstAktiv(): Promise<boolean> {
  const jetzt = Date.now()
  if (zwischenspeicher && zwischenspeicher.bis > jetzt) return zwischenspeicher.wert
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return true // ohne Datenbankzugang läuft auch die KI-Route selbst nicht; es gibt nichts zu entscheiden
  try {
    const res = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=ki_aktiv`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      if (kiSpalteFehlt(text)) { zwischenspeicher = { wert: true, bis: jetzt + TTL_MS }; letzterBekannter = true; return true }
      return letzterBekannter ?? false
    }
    const zeilen = await res.json()
    const wert = kiAktivAusWert(Array.isArray(zeilen) && zeilen[0] ? zeilen[0].ki_aktiv : null)
    zwischenspeicher = { wert, bis: jetzt + TTL_MS }
    letzterBekannter = wert
    return wert
  } catch {
    return letzterBekannter ?? false
  }
}

/** Antwort für eine KI-Route bei ausgeschaltetem Schalter; sonst null. */
export async function kiGuard(): Promise<Response | null> {
  if (await kiIstAktiv()) return null
  return new Response(JSON.stringify({ success: false, error: KI_AUS_MELDUNG, kiAus: true }), {
    status: 403,
    headers: { 'Content-Type': 'application/json' },
  })
}
