// ============================================================
// SCAFFOLD OS – Schreiben aus der Mitarbeiterakte (Abmahnung, Anlage zum Arbeitsvertrag, Kündigung usw.) als PDF auf dem Briefpapier
//
// Kopf (Logo), Absenderzeile und Fußzeile kommen aus dem Dokumenten-Maker (Einstellungen → Dokumente), derselbe Briefbogen wie bei Angebot
// und Rechnung. Der Text wird unverändert gesetzt (Zeilenumbrüche bleiben, lange Zeilen werden umbrochen, Seitenumbruch automatisch).
// Vorher im Browser `stelleLayoutSicher()` aufrufen, damit Logo und Briefpapier gelten.
// ============================================================
import { jsPDF } from 'jspdf'
import { zeichneKopf, schliesseDokumentAb } from './dokument-layout-pdf'

export interface BriefUnterschrift { bild: string; am: string; hash?: string | null }

const L = 14
const UNTEN = 258
const ZEILE = 4.8
const ERSTE_SEITE_Y = 55
const FOLGE_Y = 28

/** Ein Absatz ist fett, wenn er ein Paragraphenkopf („§ 1 …“) oder die Betreffzeile ist. */
export const istFettZeile = (z: string) => /^§\s*\d+/.test(z.trim()) || /^Betreff:/i.test(z.trim())

export function erzeugeBriefPdf(titel: string, text: string, cs: Record<string, unknown>, unterschrift?: BriefUnterschrift): jsPDF {
  const doc = new jsPDF('p', 'mm', 'a4')
  const B = doc.internal.pageSize.getWidth()
  if (!zeichneKopf(doc, titel, cs, undefined, { brief: true })) {
    const name = String(cs.company_name || '')
    if (name) { doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(15, 23, 42); doc.text(name, L, 20) }
  }
  // Absenderzeile über der Anschrift (wie im Briefkopf der Belege)
  const absender = [cs.company_name, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' - ')
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42)
  if (absender) {
    doc.setFontSize(7); doc.text(absender, L, 48)
    doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.15); doc.line(L, 49, L + doc.getTextWidth(absender), 49)
  }

  let y = ERSTE_SEITE_Y
  const neueSeite = () => { doc.addPage(); y = FOLGE_Y }
  doc.setFontSize(10)
  for (const roh of text.replace(/\r\n/g, '\n').split('\n')) {
    const fett = istFettZeile(roh)
    doc.setFont('helvetica', fett ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(15, 23, 42)
    if (!roh.trim()) { y += ZEILE; if (y > UNTEN) neueSeite(); continue }
    for (const z of doc.splitTextToSize(roh, B - 2 * L) as string[]) {
      if (y > UNTEN) { neueSeite(); doc.setFont('helvetica', fett ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(15, 23, 42) }
      doc.text(z, L, y); y += ZEILE
    }
  }

  if (unterschrift && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(unterschrift.bild)) {
    let h = 20; let w = 60
    try { const p = doc.getImageProperties(unterschrift.bild); w = (h * p.width) / p.height; if (w > 80) { w = 80; h = (w * p.height) / p.width } } catch { /* feste Größe */ }
    if (y + h + 14 > UNTEN) neueSeite()
    y += 4
    doc.addImage(unterschrift.bild, 'PNG', L, y, w, h); y += h + 4
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(15, 23, 42)
    doc.text(`Digital unterschrieben am ${unterschrift.am}`, L, y); y += 3.6
    if (unterschrift.hash) doc.text(doc.splitTextToSize(`Prüfsumme (SHA-256) des Textes: ${unterschrift.hash}`, B - 2 * L) as string[], L, y)
  }

  // Fußzeile des Briefpapiers auf allen Seiten; ohne Layout bleibt die Seite ohne Fuß
  schliesseDokumentAb(doc, null, cs)
  return doc
}
