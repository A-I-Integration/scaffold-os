import { erzeugeMietangebotPdf } from '@/lib/mietangebot-pdf'
import type { VermietungPosition } from '@/lib/materialvermietung'

export interface MietangebotFormular {
  nummer: string
  kunde: { name: string; adresse: string; ansprech?: string | null }
  beginn: string
  ende: string | null
  /** Mietbeginn offen: nur die Wochen werden gedruckt */
  mietdauerWochen?: number | null
  ustSatz: number
  positionen: VermietungPosition[]
  bemerkung: string
  uebergabe?: string | null
  firma: Record<string, unknown> | null
}

/** Baut das Mietangebot aus dem Formularstand, ohne es zu speichern (für die Vorschau). */
export function baueMietangebotPdf(e: MietangebotFormular): { doc: ReturnType<typeof erzeugeMietangebotPdf>; name: string } {
  const doc = erzeugeMietangebotPdf({
    nummer: e.nummer, datum: new Date().toISOString().slice(0, 10), kundeName: e.kunde.name, kundeAdresse: e.kunde.adresse || null,
    ansprechpartner: e.kunde.ansprech ?? null, objekt: null, mietbeginn: e.beginn, mietende: e.ende, mietdauerWochen: e.mietdauerWochen ?? null, taxRate: e.ustSatz,
    positions: e.positionen, bemerkung: e.bemerkung.trim() || null, firma: e.firma, uebergabe: e.uebergabe ?? null,
  })
  const name = `Mietangebot_${e.nummer.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`
  return { doc, name }
}

/** Baut das Mietangebot und lädt die PDF direkt herunter. Gibt den Dateinamen zurück. */
export function generateMietangebotPdfDatei(e: MietangebotFormular): string {
  const { doc, name } = baueMietangebotPdf(e)
  doc.save(name)
  return name
}
