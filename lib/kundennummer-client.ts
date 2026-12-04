// ============================================================
// SCAFFOLD OS – Kundennummer eines Kunden für PDFs im Browser holen. Fehlt sie oder ist nicht lesbar, bleibt sie leer (das PDF wird trotzdem erstellt).
// ============================================================
export async function holeKundennummer(kundeId: string | null | undefined): Promise<string | null> {
  if (!kundeId) return null
  try {
    const j = await (await fetch('/api/kunden?id=' + encodeURIComponent(kundeId), { cache: 'no-store' })).json()
    const n = j?.success ? j.kunden?.[0]?.kundennummer : null
    return typeof n === 'string' && n.trim() ? n.trim() : null
  } catch { return null }
}
