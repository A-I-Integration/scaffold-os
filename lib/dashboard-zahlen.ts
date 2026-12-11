// ============================================================
// SCAFFOLD OS – Wer sieht die Geschäftszahlen auf der Übersicht? (reine Logik)
//
// Umsatz, Kosten, Gewinn, Marge und Lagerwert auf der Übersicht folgen derselben Freigabe wie das Umsatz-Cockpit
// (Tabelle cockpit_zugriff, gepflegt unter Abrechnung → Monatsabrechnung → „Wer sieht das Umsatz-Cockpit?“):
//   • Ist mindestens eine Person freigeschaltet, sehen NUR Freigeschaltete die Zahlen – egal ob Admin oder Disposition.
//     So kann jemand Admin sein (alles einrichten, Rechnungen schreiben) und trotzdem keine Geschäftszahlen sehen.
//   • Ist noch niemand freigeschaltet (oder fehlt die Tabelle), sehen Admins die Zahlen wie bisher; die Disposition nicht.
// Alles andere auf der Übersicht (Touren, Abwesenheiten, Lagerwarnungen, Projektliste) bleibt für beide Rollen sichtbar.
// Die Zahlen werden auf dem Server entfernt, nicht nur ausgeblendet.
// ============================================================

export function darfZahlenSehen(rolle: string, userId: string, freigaben: Set<string> | null): boolean {
  if (rolle !== 'admin' && rolle !== 'disponent') return false
  if (!freigaben || freigaben.size === 0) return rolle === 'admin'
  return freigaben.has(userId)
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const ohnePreis = (p: unknown): Obj => { const o = { ...obj(p) }; for (const k of ['value', 'margin', 'profit', 'revenue']) if (k in o) o[k] = 0; if ('kostenBekannt' in o) o.kostenBekannt = false; return o }

/** Antwort der Übersicht ohne Geschäftszahlen: Beträge auf 0, Auswertungen leer, Margen-Warnung entfernt, Kennzeichen gesetzt. */
export function ohneZahlen<T extends Obj>(antwort: T): T & { zahlenGesperrt: true } {
  const stats = { ...obj(antwort.stats) }
  for (const k of ['avgMargin', 'totalRevenue', 'totalEstimatedCosts', 'totalEstimatedProfit', 'inventoryValue', 'withValueCount', 'kalkPruefenCount']) if (k in stats) stats[k] = 0
  if ('kalkPruefenListe' in stats) stats.kalkPruefenListe = []
  const monate: Record<string, unknown[]> = {}
  for (const [m, liste] of Object.entries(obj(antwort.projectsByMonth))) monate[m] = (Array.isArray(liste) ? liste : []).map(ohnePreis)
  const aus: Obj = {
    ...antwort,
    stats,
    charts: { revenueByMonth: [], marginDistribution: {}, topProfitProjects: [] },
    projectsByMonth: monate,
    rechnungenByMonth: {},
    recentProjects: (Array.isArray(antwort.recentProjects) ? antwort.recentProjects : []).map(ohnePreis),
    alerts: (Array.isArray(antwort.alerts) ? antwort.alerts : []).filter((a) => !/marge/i.test(String(obj(a).title ?? ''))),
    zahlenGesperrt: true,
  }
  delete aus.debug
  return aus as T & { zahlenGesperrt: true }
}
