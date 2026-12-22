import { erzeugeBriefPdf } from '@/lib/brief-pdf'

// ============================================================
// SCAFFOLD OS – Serienbrief an Mitarbeiter als PDF auf dem Briefpapier der Firma
// Jeder Brief ist ein eigenes Dokument mit Logo, Kopf und Fußzeile aus dem Dokumenten-Maker (Einstellungen → Dokumente), mit Anschrift des
// Mitarbeiters, Ort und Datum, fetter Betreffzeile und Text. Die Briefe werden zu einer PDF zusammengefügt; Seitenzahlen zählen je Brief.
// Vorher im Browser `stelleLayoutSicher()` aufrufen, damit Logo und Briefpapier gelten.
// ============================================================
export interface BriefEingabe { betreff: string; text: string; /** Anschrift des Empfängers, eine Zeile je Eintrag (Name, Straße, PLZ Ort) */ empfaenger: string[] }

/** „Straße, PLZ Ort“ (so steht die Wohnadresse im Mitarbeiterstamm) in Zeilen. Ohne Angabe bleibt nur der Name. */
export function anschriftZeilen(name: string, adresse: string | null | undefined): string[] {
  const teile = String(adresse || '').split(',').map((t) => t.trim()).filter(Boolean)
  return [name.trim(), ...teile].filter(Boolean)
}

export async function baueSerienbriefPdf(briefe: BriefEingabe[], cs: Record<string, unknown>, datum: string): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const aus = await PDFDocument.create()
  for (const b of briefe) {
    const doc = erzeugeBriefPdf('', b.text, cs, undefined, { empfaenger: b.empfaenger, datum, betreff: b.betreff })
    const einzel = await PDFDocument.load(doc.output('arraybuffer'))
    const seiten = await aus.copyPages(einzel, einzel.getPageIndices())
    seiten.forEach((s) => aus.addPage(s))
  }
  return aus.save()
}
