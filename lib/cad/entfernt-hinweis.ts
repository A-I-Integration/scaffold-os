// Rückmeldung nach dem Entfernen von Bauteilen (Statuszeile im CAD): sagt, was weg ist und wie es zurückkommt.
// kopien/gesetzt = von Hand entstandene Teile (werden gelöscht), berechnet = Teile aus der Gerüstberechnung (werden ausgeblendet).
export interface EntferntZahlen { kopien?: number; gesetzt?: number; berechnet?: number }

const teil = (n: number) => (n === 1 ? '1 Bauteil' : `${n} Bauteile`)

export function entferntHinweis(z: EntferntZahlen): string | null {
  const k = Math.max(0, Math.floor(z.kopien ?? 0)), g = Math.max(0, Math.floor(z.gesetzt ?? 0)), b = Math.max(0, Math.floor(z.berechnet ?? 0))
  const summe = k + g + b
  if (summe === 0) return null
  // Zurückholen: „Rückgängig“ gilt für alles; berechnete Teile zusätzlich über „Entferntes zurück“ (Reiter Datei)
  const weg = b > 0 && k + g === 0 ? 'entfernt' : 'gelöscht'
  const zurueck = b > 0 ? '„Rückgängig“ oder „Entferntes zurück“ holt es wieder' : '„Rückgängig“ holt es wieder'
  return `${teil(summe)} ${weg} · ${summe === 1 ? zurueck : zurueck.replace('holt es', 'holt sie')}`
}

/** Auswahl, die es im Modell nicht mehr gibt (z. B. nach „Rückgängig“ einer Kopie), gilt als keine Auswahl. */
export function gueltigeAuswahl(id: string | null, vorhandeneIds: Iterable<string> | null): string | null {
  if (!id || !vorhandeneIds) return id
  for (const x of vorhandeneIds) if (x === id) return id
  return null
}
