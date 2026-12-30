// ============================================================
// SCAFFOLD OS – Filter der Projektliste beim Kunden (Jahr + Stand), reine Logik
//
// Stand-Gruppen (aus projects.data):
//   nicht_beauftragt = Vermerk data.nichtBeauftragt (Anfrage ohne Auftrag abgelegt, Grund steht dort)
//   abgelehnt        = angebotsStatus 'abgelehnt' (der Kunde hat das Angebot abgelehnt)
//   beauftragt       = angebotsStatus 'angenommen'
//   offen            = Angebot erstellt/versendet/gelesen/Korrektur gewünscht
//   ohne_angebot     = noch kein Angebotsstatus
// Ein Vermerk „nicht beauftragt“ hat Vorrang vor dem Angebotsstatus.
// ============================================================
export const STAND_GRUPPEN = ['offen', 'beauftragt', 'abgelehnt', 'nicht_beauftragt', 'ohne_angebot'] as const
export type StandGruppe = (typeof STAND_GRUPPEN)[number]
export const STAND_GRUPPE_LABEL: Record<StandGruppe, string> = {
  offen: 'Angebot offen', beauftragt: 'Beauftragt', abgelehnt: 'Abgelehnt', nicht_beauftragt: 'Nicht beauftragt', ohne_angebot: 'Ohne Angebot',
}

export interface FilterProjekt { id: string; created_at: string; data?: unknown }

export function standGruppe(data: unknown): StandGruppe {
  const d = (data ?? {}) as { nichtBeauftragt?: unknown; angebotsStatus?: unknown }
  if (d.nichtBeauftragt && typeof d.nichtBeauftragt === 'object') return 'nicht_beauftragt'
  const s = typeof d.angebotsStatus === 'string' ? d.angebotsStatus : ''
  if (s === 'abgelehnt') return 'abgelehnt'
  if (s === 'angenommen') return 'beauftragt'
  if (s) return 'offen'
  return 'ohne_angebot'
}

export function projektJahr(createdAt: string | null | undefined): string {
  const m = typeof createdAt === 'string' ? /^(\d{4})-/.exec(createdAt) : null
  return m ? m[1] : ''
}

export function verfuegbareJahre(projekte: FilterProjekt[]): string[] {
  return [...new Set(projekte.map((p) => projektJahr(p.created_at)).filter(Boolean))].sort((a, b) => (a < b ? 1 : -1))
}

export function zaehleStand(projekte: FilterProjekt[]): Record<StandGruppe, number> {
  const z = { offen: 0, beauftragt: 0, abgelehnt: 0, nicht_beauftragt: 0, ohne_angebot: 0 } as Record<StandGruppe, number>
  for (const p of projekte) z[standGruppe(p.data)]++
  return z
}

/** jahr/stand = 'alle' → kein Filter */
export function filtereProjekte<T extends FilterProjekt>(projekte: T[], jahr: string, stand: string): T[] {
  return projekte.filter((p) => (jahr === 'alle' || projektJahr(p.created_at) === jahr) && (stand === 'alle' || standGruppe(p.data) === stand))
}
