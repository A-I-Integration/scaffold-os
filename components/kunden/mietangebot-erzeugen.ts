import { erzeugeMietangebotPdf } from '@/lib/mietangebot-pdf'
import type { VermietungPosition } from '@/lib/materialvermietung'

/** Baut das Mietangebot aus dem Formularstand und lädt die PDF herunter. Gibt den Dateinamen zurück. */
export function generateMietangebotPdfDatei(e: {
  nummer: string
  kunde: { name: string; adresse: string; ansprech?: string | null }
  beginn: string
  ende: string | null
  ustSatz: number
  positionen: VermietungPosition[]
  bemerkung: string
  firma: Record<string, unknown> | null
}): string {
  const doc = erzeugeMietangebotPdf({
    nummer: e.nummer, datum: new Date().toISOString().slice(0, 10), kundeName: e.kunde.name, kundeAdresse: e.kunde.adresse || null,
    ansprechpartner: e.kunde.ansprech ?? null, objekt: null, mietbeginn: e.beginn, mietende: e.ende, taxRate: e.ustSatz,
    positions: e.positionen, bemerkung: e.bemerkung.trim() || null, firma: e.firma,
  })
  const name = `Mietangebot_${e.nummer.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`
  doc.save(name)
  return name
}
