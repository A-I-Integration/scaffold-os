// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement: PDF-Formblätter mit Formularfeldern am Bildschirm ausfüllen
//
// lesePdfFelder  liest die Formularfelder (AcroForm) eines PDFs: Textfelder, Ankreuzfelder, Auswahllisten, Optionsgruppen.
// fuellePdf      schreibt die Werte in das Original-PDF; Aufbau und Schrift des Formblatts bleiben erhalten.
// Läuft im Browser (pdf-lib). PDFs ohne Formularfelder (nur zum Ausdrucken) haben keine Felder: dann herunterladen,
// außerhalb ausfüllen und die ausgefüllte Fassung hochladen.
// ============================================================

import { PDFCheckBox, PDFDocument, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFString, PDFHexString, PDFTextField, type PDFField } from 'pdf-lib'

export type PdfFeldArt = 'text' | 'kreuz' | 'liste'
export interface PdfFeld {
  index: number
  name: string
  /** Beschriftung: die Kurzinfo (Tooltip) des Feldes, sonst der Feldname */
  titel: string
  art: PdfFeldArt
  /** Wert im PDF: Text, Auswahl bzw. angekreuzt */
  wert: string | boolean
  optionen: string[]
  maxLaenge: number | null
  mehrzeilig: boolean
  schreibgeschuetzt: boolean
  /** Seite (ab 1), wenn bestimmbar */
  seite: number | null
}
export type PdfWerte = Record<number, string | boolean>

const text = (v: unknown): string => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '')

async function lade(bytes: Uint8Array): Promise<PDFDocument> {
  try { return await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }) } catch { throw new Error('Das PDF konnte nicht gelesen werden.') }
}
function felderVon(pdf: PDFDocument): PDFField[] {
  try { return pdf.getForm().getFields() } catch { return [] }
}
function seiteVon(pdf: PDFDocument, f: PDFField): number | null {
  try {
    const ref = f.acroField.getWidgets()[0]?.P()
    if (!ref) return null
    const i = pdf.getPages().findIndex((p) => p.ref === ref)
    return i >= 0 ? i + 1 : null
  } catch { return null }
}
const titelVon = (f: PDFField): string => { try { return text(f.acroField.dict.get(PDFName.of('TU'))).trim() || f.getName() } catch { return f.getName() } }

export async function lesePdfFelder(bytes: Uint8Array): Promise<PdfFeld[]> {
  const pdf = await lade(bytes)
  const aus: PdfFeld[] = []
  felderVon(pdf).forEach((f) => {
    const grund = { index: 0, name: f.getName(), titel: titelVon(f), maxLaenge: null as number | null, mehrzeilig: false, schreibgeschuetzt: f.isReadOnly(), seite: seiteVon(pdf, f) }
    if (f instanceof PDFTextField) aus.push({ ...grund, art: 'text', wert: f.getText() ?? '', optionen: [], maxLaenge: f.getMaxLength() ?? null, mehrzeilig: f.isMultiline() })
    else if (f instanceof PDFCheckBox) aus.push({ ...grund, art: 'kreuz', wert: f.isChecked(), optionen: [] })
    else if (f instanceof PDFDropdown) aus.push({ ...grund, art: 'liste', wert: f.getSelected()[0] ?? '', optionen: f.getOptions() })
    else if (f instanceof PDFOptionList) aus.push({ ...grund, art: 'liste', wert: f.getSelected()[0] ?? '', optionen: f.getOptions() })
    else if (f instanceof PDFRadioGroup) aus.push({ ...grund, art: 'liste', wert: f.getSelected() ?? '', optionen: f.getOptions() })
    // Schaltflächen und Unterschriftsfelder lassen sich nicht ausfüllen
  })
  return aus.map((f, i) => ({ ...f, index: i }))
}

/** Schreibt die Werte (Feldnummer wie bei lesePdfFelder) in das PDF. Gibt auch die Namen der Felder zurück, die sich nicht setzen ließen. */
export async function fuellePdf(bytes: Uint8Array, werte: PdfWerte | Record<string, string | boolean>): Promise<{ daten: Uint8Array; fehlgeschlagen: string[] }> {
  const pdf = await lade(bytes)
  const form = (() => { try { return pdf.getForm() } catch { return null } })()
  const fehlgeschlagen: string[] = []
  if (!form) return { daten: bytes, fehlgeschlagen }
  const lesbar = felderVon(pdf).filter((f) => f instanceof PDFTextField || f instanceof PDFCheckBox || f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup)
  lesbar.forEach((f, i) => {
    const v = (werte as Record<string, string | boolean>)[String(i)]
    if (v === undefined) return
    try {
      if (f instanceof PDFTextField) f.setText(String(v) || undefined)
      else if (f instanceof PDFCheckBox) { if (v === true) f.check(); else f.uncheck() }
      else if (f instanceof PDFRadioGroup) { if (String(v)) f.select(String(v)); else f.clear() }
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList) { if (String(v)) f.select(String(v)); else f.clear() }
    } catch { fehlgeschlagen.push(f.getName()) }
  })
  try { form.updateFieldAppearances() } catch { /* Darstellung wird vom PDF-Programm beim Öffnen erneuert */ }
  return { daten: await pdf.save(), fehlgeschlagen }
}
