// ============================================================
// SCAFFOLD OS – Tagesplan-Login (Monitor im Betrieb)
//
// Ein Login nur für den Bildschirm im Büro/Lager: kein Menü, keine Daten,
// nur der Plan des Tages (aus Disposition → Plan). Wie beim Statiker gilt
// „Standard = gesperrt“: nur die hier aufgelisteten Pfade sind erlaubt, jede
// andere Seite leitet um, jede andere API-Route antwortet mit 403.
//
// Erkannt wird der Login am Flag `app_metadata.tagesplan = true`. Das lässt
// sich nur mit dem Service-Schlüssel setzen (beim Anlegen unter
// Mitarbeiter → Zugänge), nie durch den Nutzer selbst.
// ============================================================

export const TAGESPLAN_ROLLE = 'tagesplan'
export const TAGESPLAN_STARTSEITE = '/tagesplan'

/** Pfade (inkl. Unterpfade), die der Tagesplan-Login aufrufen darf. */
export const TAGESPLAN_ERLAUBTE_PFADE = [
  '/tagesplan',
  '/api/tagesplan',
  '/login',
  '/passwort-reset',
  '/passwort-vergessen',
] as const

type UserMitMetadaten = { app_metadata?: Record<string, unknown> | null } | null | undefined

export function istTagesplan(user: UserMitMetadaten): boolean {
  return user?.app_metadata?.tagesplan === true
}

export function tagesplanDarfPfad(pfad: string): boolean {
  if (typeof pfad !== 'string' || !pfad.startsWith('/')) return false
  if (pfad.includes('//') || pfad.includes('..') || pfad.includes('\\')) return false
  return TAGESPLAN_ERLAUBTE_PFADE.some((erlaubt) => pfad === erlaubt || pfad.startsWith(erlaubt + '/'))
}

export type TagesplanEntscheidung = 'erlaubt' | 'api-sperre' | 'umleiten'

export function tagesplanEntscheidung(pfad: string): TagesplanEntscheidung {
  if (tagesplanDarfPfad(pfad)) return 'erlaubt'
  return pfad === '/api' || pfad.startsWith('/api/') ? 'api-sperre' : 'umleiten'
}

/** Reihenfolge im Tagesplan: nach Startzeit (ohne Zeit ans Ende), dann nach Anlage. */
export function tagesplanSortieren<T extends { start_zeit: string | null; created_at?: string | null }>(zeilen: T[]): T[] {
  return [...zeilen].sort((a, b) => {
    const za = a.start_zeit ?? '99:99', zb = b.start_zeit ?? '99:99'
    if (za !== zb) return za < zb ? -1 : 1
    return (a.created_at ?? '') < (b.created_at ?? '') ? -1 : 1
  })
}
