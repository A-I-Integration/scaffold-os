import { unzipSync, strFromU8 } from 'fflate'
import type { PdfZeile } from '@/lib/fremdangebot-lesen'

// ============================================================
// SCAFFOLD OS – Text aus einer Datei für eine Dokumentvorlage einlesen (Word, Text, PDF)
// Läuft im Browser: die Datei verlässt das Gerät nicht. Übernommen wird nur der Text; Formatierung, Tabellen-Layout, Bilder und Kopf-/Fußzeilen
// gehen dabei verloren und werden im Editor von Hand nachgezogen.
// ============================================================

export const MAX_DATEI_BYTES = 5_000_000
const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const dekodiere = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, n, d, h) => (n ? entities[m.toLowerCase()] : String.fromCodePoint(d ? Number(d) : parseInt(h, 16))))

/** Reiner Text aus dem Haupttext einer Word-Datei (word/document.xml): Absätze, Tabs, Zeilenumbrüche, Tabellenzellen. */
export function textAusDocxXml(xml: string): string {
  const absaetze = xml.replace(/<w:p(\s[^>]*)?\/>/g, '</w:p>').split(/<\/w:p>/).map((teil) => {
    const mitMarken = teil
      .replace(/<w:tab\s*\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n')
      .replace(/<\/w:tc>/g, '\t')
    return dekodiere(mitMarken.replace(/<[^>]+>/g, '')).replace(/\t+$/, '')
  })
  return absaetze.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function textAusDocx(daten: Uint8Array): string {
  let xml: Uint8Array | undefined
  try { xml = unzipSync(daten, { filter: (f) => f.name === 'word/document.xml' })['word/document.xml'] } catch { /* kein Zip */ }
  if (!xml) throw new Error('Das ist keine lesbare Word-Datei (docx). Alte .doc-Dateien bitte in Word als .docx speichern.')
  return textAusDocxXml(strFromU8(xml))
}

export function textAusPdfSeiten(seiten: PdfZeile[][]): string {
  return seiten.map((zeilen) => zeilen.map((z) => [...z.zellen].sort((a, b) => a.x - b.x).map((c) => c.s).join(' ').trim()).filter(Boolean).join('\n')).filter(Boolean).join('\n\n')
}

/** Text aus der gewählten Datei; wirft mit verständlicher Meldung. */
export async function textAusDatei(datei: File): Promise<string> {
  if (datei.size > MAX_DATEI_BYTES) throw new Error('Die Datei ist zu groß (höchstens 5 MB).')
  const name = datei.name.toLowerCase()
  let text = ''
  if (name.endsWith('.docx')) text = textAusDocx(new Uint8Array(await datei.arrayBuffer()))
  else if (name.endsWith('.txt')) text = (await datei.text()).replace(/\r\n/g, '\n')
  else if (name.endsWith('.pdf')) {
    const { holePdfZeilen } = await import('@/lib/fremdangebot-pdftext')
    text = textAusPdfSeiten(await holePdfZeilen(datei, 30))
  } else throw new Error('Bitte eine Word-Datei (.docx), ein PDF oder eine Textdatei (.txt) wählen.')
  if (!text.trim()) throw new Error('In der Datei wurde kein Text gefunden. Bei gescannten PDFs ist das nicht lesbar; bitte die Word-Datei verwenden.')
  return text.slice(0, 60000)
}
