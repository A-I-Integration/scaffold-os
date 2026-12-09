// ============================================================
// SCAFFOLD OS – Dokumenten-Maker: Kopf, Fußzeile und AGB-Rückseite in den jsPDF-Dokumenten (Browser)
//
// Das aktive Layout (aus company_settings.dokument_layout) wird einmal geladen und hier abgelegt (setzeAktivesLayout, siehe
// lib/dokument-layout-client.ts). Ist keins aktiv, bleibt alles beim bisherigen Aussehen: jede Funktion hier meldet das (false/null) zurück
// und der Aufrufer zeichnet wie bisher. Die Erzeugerfunktionen der Dokumente bleiben dadurch synchron.
// Ein hochgeladenes AGB-PDF wird erst am Ende angehängt (async: ergaenzeAgbPdf), weil dafür das fertige PDF nötig ist.
// ============================================================
import type { jsPDF } from 'jspdf'
import { hexZuRgb, fussZeilen, agbFuer, type DokumentLayout, type DokumentArt } from '@/lib/dokument-layout'

export interface LogoAsset { dataUrl: string; format: 'PNG' | 'JPEG'; breite: number; hoehe: number }
export interface AktivesLayout { layout: DokumentLayout; logo: LogoAsset | null; agbPdf: ArrayBuffer | null }

let aktiv: AktivesLayout | null = null
export const setzeAktivesLayout = (a: AktivesLayout | null) => { aktiv = a }
export const holeAktivesLayout = (): AktivesLayout | null => aktiv
/** Akzentfarbe für Überschriften und Kopf; ohne Layout das bisherige Blau. */
export const akzent = (): [number, number, number] => (aktiv ? hexZuRgb(aktiv.layout.farbe) : [30, 58, 138])

const MAX_LOGO_BREITE = 60

/** Kopfbereich (0–35 mm). Gibt false zurück, wenn kein Layout aktiv ist: dann zeichnet der Aufrufer den bisherigen Kopf. */
export function zeichneKopf(doc: jsPDF, titel: string, cs: Record<string, any>, art?: DokumentArt): boolean {
  if (!aktiv) return false
  const { layout } = aktiv
  // Logo nur auf den Dokumentarten, denen es im Dokumenten-Maker zugeordnet ist
  const logo = art && layout.logo.fuer[art] === false ? null : aktiv.logo
  const B = doc.internal.pageSize.getWidth()
  const [r, g, b] = hexZuRgb(layout.farbe)
  const band = layout.kopf.variante === 'band'
  const name = layout.kopf.firmennameZeigen ? String(cs.company_name || '') : ''
  const h = logo ? layout.logo.hoeheMm : 0
  const w = logo ? Math.min(MAX_LOGO_BREITE, (h * logo.breite) / logo.hoehe) : 0
  const hh = logo ? (w * logo.hoehe) / logo.breite : 0
  const farbeText: [number, number, number] = band ? [255, 255, 255] : [r, g, b]
  if (band) { doc.setFillColor(r, g, b); doc.rect(0, 0, B, 35, 'F') }
  else { doc.setDrawColor(r, g, b); doc.setLineWidth(0.6); doc.line(14, 33, B - 14, 33); doc.setLineWidth(0.2) }
  const yLogo = Math.max(2, (band ? 35 : 33) / 2 - hh / 2)
  const setzeLogo = (x: number) => {
    if (!logo) return
    if (band) { doc.setFillColor(255, 255, 255); doc.rect(x - 1.5, yLogo - 1.5, w + 3, hh + 3, 'F') }
    doc.addImage(logo.dataUrl, logo.format, x, yLogo, w, hh)
  }
  doc.setTextColor(...farbeText); doc.setFont('helvetica', 'bold')
  const pos = layout.logo.position
  const text = (t: string, x: number, size: number, align: 'left' | 'right') => { doc.setFontSize(size); doc.text(t, x, 20, { align }) }
  if (pos === 'rechts') {
    setzeLogo(B - 14 - w)
    text(titel, 14, 20, 'left')
    if (name) text(name, B - 14 - w - (band ? 5 : 4), 12, 'right')
  } else if (pos === 'mitte') {
    setzeLogo((B - w) / 2)
    if (name) text(name, 14, 12, 'left')
    text(titel, B - 14, 20, 'right')
  } else {
    setzeLogo(14)
    if (name) text(name, 14 + w + (logo ? 5 : 0), 12, 'left')
    text(titel, B - 14, 20, 'right')
  }
  doc.setFont('helvetica', 'normal')
  return true
}

/** AGB als Text auf eigenen Seiten am Ende; Rückgabe: erste Seite der AGB (oder null, wenn keine angehängt wurden). */
function haengeAgbTextAn(doc: jsPDF, layout: DokumentLayout): number | null {
  const roh = layout.agb.text.replace(/\r\n/g, '\n').trim()
  if (!roh) return null
  const zeilen: string[] = doc.splitTextToSize(roh, 182)
  const proSeite = 56
  const erste = doc.getNumberOfPages() + 1
  for (let i = 0; i < zeilen.length; i += proSeite) {
    doc.addPage()
    const [r, g, b] = hexZuRgb(layout.farbe)
    if (i === 0) { doc.setTextColor(r, g, b); doc.setFontSize(12); doc.setFont('helvetica', 'bold'); doc.text('Allgemeine Geschäftsbedingungen', 14, 22) }
    doc.setTextColor(51, 65, 85); doc.setFontSize(8.5); doc.setFont('helvetica', 'normal')
    doc.text(zeilen.slice(i, i + proSeite), 14, i === 0 ? 32 : 20, { lineHeightFactor: 1.35 })
  }
  return erste
}

/**
 * Abschluss eines Dokuments: AGB-Text anhängen und Fußzeile (mit Seitenzahl) auf alle Seiten des eigentlichen Dokuments setzen.
 * Gibt false zurück, wenn kein Layout aktiv ist (dann bleibt es beim bisherigen Abschluss des Aufrufers).
 */
export function schliesseDokumentAb(doc: jsPDF, art: DokumentArt, cs: Record<string, any>): boolean {
  if (!aktiv) return false
  const { layout } = aktiv
  const hauptSeiten = doc.getNumberOfPages()
  if (agbFuer(layout, art) === 'text') haengeAgbTextAn(doc, layout)
  const B = doc.internal.pageSize.getWidth()
  const zeilen = fussZeilen(layout, cs)
  for (let s = 1; s <= hauptSeiten; s++) {
    doc.setPage(s)
    doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
    const links = layout.fuss.ausrichtung === 'links'
    let y = 292 - 3.8 * zeilen.length
    if (zeilen.length) { doc.setDrawColor(226, 232, 240); doc.line(14, y - 4, B - 14, y - 4) }
    for (const z of zeilen) { doc.text(z, links ? 14 : B / 2, y, { align: links ? 'left' : 'center' }); y += 3.8 }
    if (layout.fuss.seitenzahl && hauptSeiten > 1) doc.text(`Seite ${s} von ${hauptSeiten}`, B - 14, 292, { align: 'right' })
  }
  return true
}

const zuBytes = (b: string): Uint8Array => { const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }

/** Hängt – wenn eingestellt – das hochgeladene AGB-PDF hinter das fertige Dokument. Ohne AGB-PDF kommt das Dokument unverändert zurück. */
export async function ergaenzeAgbPdf(pdf: Uint8Array | ArrayBuffer, art: DokumentArt): Promise<Uint8Array> {
  const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf)
  if (!aktiv || agbFuer(aktiv.layout, art) !== 'pdf' || !aktiv.agbPdf) return bytes
  const { PDFDocument } = await import('pdf-lib')
  const haupt = await PDFDocument.load(bytes)
  const agb = await PDFDocument.load(aktiv.agbPdf)
  const seiten = await haupt.copyPages(agb, agb.getPageIndices())
  seiten.forEach((p) => haupt.addPage(p))
  return haupt.save()
}

/** Fertiges jsPDF-Dokument → Blob, mit angehängtem AGB-PDF falls eingestellt. */
export async function dokumentBlob(doc: jsPDF, art: DokumentArt): Promise<Blob> {
  const bytes = await ergaenzeAgbPdf(doc.output('arraybuffer'), art)
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
}

/** data:-URI (wie jsPDF output('datauristring')) → mit angehängtem AGB-PDF, wieder als data:-URI. */
export async function dataUriMitAgb(dataUri: string, art: DokumentArt): Promise<string> {
  if (!aktiv || agbFuer(aktiv.layout, art) !== 'pdf' || !aktiv.agbPdf) return dataUri
  const komma = dataUri.indexOf(',')
  const bytes = await ergaenzeAgbPdf(zuBytes(dataUri.slice(komma + 1).replace(/\s/g, '')), art)
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return dataUri.slice(0, komma + 1) + btoa(s)
}

/** Speichert/lädt das Dokument herunter; mit eingestelltem AGB-PDF wird es vorher angehängt. Ohne AGB-PDF wie doc.save. */
export async function speichereDokument(doc: jsPDF, art: DokumentArt, dateiname: string): Promise<void> {
  if (!aktiv || agbFuer(aktiv.layout, art) !== 'pdf' || !aktiv.agbPdf) { doc.save(dateiname); return }
  const blob = await dokumentBlob(doc, art)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = dateiname; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
