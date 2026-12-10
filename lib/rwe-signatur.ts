import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { UnterschriftFeld } from '@/lib/rwe-anforderung'

// ============================================================
// SCAFFOLD OS – Unterschrift des Auftragnehmers („Für AN“) und Datum in die RWE-Anforderung setzen
// Läuft im Browser: die PDF verlässt den Rechner nicht, bis die Person sie selbst versendet.
// ============================================================

/** Setzt die gezeichnete Unterschrift (PNG) in das Feld „Für AN“ der ersten Seite und das Datum (TT.MM.JJJJ) neben „Datum:“. */
export async function unterschreibeAnforderung(pdf: Uint8Array, png: Uint8Array, feld: UnterschriftFeld, datum: string): Promise<Uint8Array> {
  const dok = await PDFDocument.load(pdf)
  const seite = dok.getPage(0)
  const bild = await dok.embedPng(png)
  const x = feld.fuerAnX + 6
  const untenY = feld.datumY + 11
  const hoehe = Math.max(20, feld.fuerAnY - untenY - 4)
  const breite = Math.min(180, (bild.width / bild.height) * hoehe)
  seite.drawImage(bild, { x, y: untenY, width: breite, height: hoehe })
  const schrift = await dok.embedFont(StandardFonts.Helvetica)
  seite.drawText(datum, { x: feld.datumX + 96, y: feld.datumY, size: 10, font: schrift, color: rgb(0, 0, 0) })
  return dok.save()
}
