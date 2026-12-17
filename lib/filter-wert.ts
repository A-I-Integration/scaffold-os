// Macht einen Wert für die Verwendung in einer Datenbank-Abfrage-URL sicher
// (z. B. `?id=eq.${filterWert(id)}`). Ohne diese Kodierung könnte ein Wert mit
// `&` oder `,` weitere Filter in die Abfrage einschleusen. UUIDs, Datumswerte
// und Zahlen bleiben unverändert.
export function filterWert(wert: unknown): string {
  return encodeURIComponent(String(wert ?? ''))
}
