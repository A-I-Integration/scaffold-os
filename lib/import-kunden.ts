// ============================================================
// SCAFFOLD OS – Kundenimport: Namen aus Altsoftware bereinigen
// Adressfelder aus Altsoftware (z. B. Optimus) haben im Namen oft mehrere Zeilen:
//   "Feldstr. 5\nz.Hd. Frau Pia Root"  →  Name „Feldstr. 5“, Ansprechpartner „Frau Pia Root“
//   "Kleusberg GmbH & Co.KG\n"         →  Name „Kleusberg GmbH & Co.KG“
// Regel: Zeilen trennen, Leerzeilen weg, „z.Hd. …“ (zu Händen) wird der Ansprechpartner, übrige Zeilen werden mit „, “ verbunden.
// ============================================================

const ZHD = /^\s*(?:z\.?\s?hd\.?|z\.?\s?h\.|zu\s+h(?:ä|ae)nden)\s*:?\s*(.*)$/i

export function bereinigeKundenname(roh: unknown): { name: string; ansprechpartner: string | null } {
  const zeilen = String(roh ?? '').split(/\r?\n/).map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const teile: string[] = []
  let ansprechpartner: string | null = null
  for (const z of zeilen) {
    const m = ZHD.exec(z)
    if (m) { if (m[1].trim() && !ansprechpartner) ansprechpartner = m[1].trim(); continue }
    teile.push(z)
  }
  return { name: teile.join(', '), ansprechpartner }
}
