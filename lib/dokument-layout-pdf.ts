// ============================================================
// SCAFFOLD OS – Dokumenten-Maker: Kopf, Fußzeile und AGB-Rückseite in den jsPDF-Dokumenten (Browser)
//
// Das aktive Layout (aus company_settings.dokument_layout) wird einmal geladen und hier abgelegt (setzeAktivesLayout, siehe
// lib/dokument-layout-client.ts). Ist keins aktiv, bleibt alles beim bisherigen Aussehen: jede Funktion hier meldet das (false/null) zurück
// und der Aufrufer zeichnet wie bisher. Die Erzeugerfunktionen der Dokumente bleiben dadurch synchron.
// Ein hochgeladenes AGB-PDF wird erst am Ende angehängt (async: ergaenzeAgbPdf), weil dafür das fertige PDF nötig ist.
// ============================================================
import { anschriftZeilen, sachbearbeiterZeilen } from '@/lib/anschrift-zeilen'
import type { jsPDF } from 'jspdf'
import { hexZuRgb, fussZeilen, fussSpalten, agbFuer, type DokumentLayout, type DokumentArt } from '@/lib/dokument-layout'

export interface LogoAsset { dataUrl: string; format: 'PNG' | 'JPEG'; breite: number; hoehe: number }
export interface AktivesLayout { layout: DokumentLayout; logo: LogoAsset | null; agbPdf: ArrayBuffer | null }

let aktiv: AktivesLayout | null = null
export const setzeAktivesLayout = (a: AktivesLayout | null) => { aktiv = a }
export const holeAktivesLayout = (): AktivesLayout | null => aktiv
/** Akzentfarbe für Überschriften und Kopf; ohne Layout das bisherige Blau. */
export const akzent = (): [number, number, number] => (aktiv ? hexZuRgb(aktiv.layout.farbe) : [30, 58, 138])

const MAX_LOGO_BREITE = 60

/** Kopfbereich (0–35 mm). Gibt false zurück, wenn kein Layout aktiv ist: dann zeichnet der Aufrufer den bisherigen Kopf. */
export function zeichneKopf(doc: jsPDF, titel: string, cs: Record<string, any>, art?: DokumentArt, opts?: { brief?: boolean }): boolean {
  if (!aktiv) return false
  const { layout } = aktiv
  if (layout.kopf.variante === 'briefbogen' && opts?.brief) return zeichneBriefKopfBild(doc, cs, art)
  // Logo nur auf den Dokumentarten, denen es im Dokumenten-Maker zugeordnet ist
  const logo = art && layout.logo.fuer[art] === false ? null : aktiv.logo
  const B = doc.internal.pageSize.getWidth()
  const [r, g, b] = hexZuRgb(layout.farbe)
  // Briefbogen: Dokumente, die den Briefkopf noch nicht selbst zeichnen, bekommen die schlichte Variante (Linie und Titel)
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

/** Briefbogen: nur das Logo (oder der Firmenname) oben, kein Band, kein Titel – der Titel steht im Briefkopf darunter. */
function zeichneBriefKopfBild(doc: jsPDF, cs: Record<string, unknown>, art?: DokumentArt): boolean {
  if (!aktiv) return false
  const { layout } = aktiv
  const logo = art && layout.logo.fuer[art] === false ? null : aktiv.logo
  const B = doc.internal.pageSize.getWidth()
  const [r, g, b] = hexZuRgb(layout.farbe)
  const pos = layout.logo.position
  if (logo) {
    const h = Math.min(layout.logo.hoeheMm, 30)
    const w = Math.min(MAX_LOGO_BREITE, (h * logo.breite) / logo.hoehe)
    const hh = (w * logo.hoehe) / logo.breite
    const x = pos === 'links' ? 14 : pos === 'mitte' ? (B - w) / 2 : B - 14 - w
    doc.addImage(logo.dataUrl, logo.format, x, 8, w, hh)
  } else if (layout.kopf.firmennameZeigen && cs.company_name) {
    doc.setTextColor(r, g, b); doc.setFont('helvetica', 'bold'); doc.setFontSize(15)
    const x = pos === 'links' ? 14 : pos === 'mitte' ? B / 2 : B - 14
    doc.text(String(cs.company_name), x, 20, { align: pos === 'links' ? 'left' : pos === 'mitte' ? 'center' : 'right', maxWidth: B - 28 })
    doc.setFont('helvetica', 'normal')
  }
  return true
}

export interface BriefkopfEingabe {
  /** Anschrift des Empfängers, Name zuerst */
  empfaenger: string[]
  /** rechts neben der Anschrift: erste Zeile (Ort, Datum) groß, die übrigen klein (z. B. Sachbearbeiter, Kundennummer) */
  rechts: string[]
  /** Titelzeilen unter der Anschrift, z. B. [['Angebot:', 'AN26/0285'], ['Objekt:', '…']] */
  titel: [string, string][]
}
/**
 * Briefkopf unter dem Logo: Absenderzeile über der Anschrift, Anschrift links, Datum und Sachbearbeiter rechts, darunter die fett gesetzten Titelzeilen.
 * Gibt die Höhe zurück, ab der der Inhalt beginnen kann.
 */
export function zeichneBriefkopf(doc: jsPDF, cs: Record<string, unknown>, k: BriefkopfEingabe): number {
  const B = doc.internal.pageSize.getWidth()
  const absender = [cs.company_name, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' - ')
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42)
  if (absender) {
    doc.setFontSize(7); doc.text(absender, 14, 48)
    doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.15); doc.line(14, 49, 14 + doc.getTextWidth(absender), 49)
  }
  doc.setFontSize(10)
  const links = anschriftZeilen(k.empfaenger).flatMap((l) => doc.splitTextToSize(l, 88) as string[]).slice(0, 8)
  links.forEach((t, i) => doc.text(t, 14, 55 + i * 4.8))
  let yR = 55
  const rechtsZeilen = [k.rechts[0], ...sachbearbeiterZeilen(k.rechts.slice(1))].filter((x) => x !== undefined)
  rechtsZeilen.forEach((t, i) => {
    if (i === 0) { doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(t, B - 14, yR, { align: 'right' }); yR += 8 }
    else { doc.setFontSize(7.5); doc.text(doc.splitTextToSize(t, 60) as string[], B - 74, yR); yR += (doc.splitTextToSize(t, 60) as string[]).length * 3.6 }
  })
  let y = Math.max(55 + links.length * 4.8, yR) + 8
  doc.setFontSize(10)
  for (const [label, wert] of k.titel) {
    doc.setFont('helvetica', 'bold'); doc.text(label, 14, y)
    const zeilen = doc.splitTextToSize(wert, B - 28 - 26) as string[]
    doc.text(zeilen, 40, y)
    y += zeilen.length * 4.8 + 1.5
  }
  doc.setFont('helvetica', 'normal')
  return y + 3
}

/** AGB als Text auf eigenen Seiten am Ende; Rückgabe: erste Seite der AGB (oder null, wenn keine angehängt wurden). */
function haengeAgbTextAn(doc: jsPDF, layout: DokumentLayout): number | null {
  const roh = layout.agb.text.replace(/\r\n/g, '\n').trim()
  if (!roh) return null
  // Umbruch mit der Schrift messen, in der gedruckt wird (sonst läuft der Text bis an den Rand)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
  const zeilen: string[] = doc.splitTextToSize(roh, 182)
  const proSeite = 56
  const erste = doc.getNumberOfPages() + 1
  for (let i = 0; i < zeilen.length; i += proSeite) {
    doc.addPage()
    const [r, g, b] = hexZuRgb(layout.farbe)
    if (i === 0) { doc.setTextColor(r, g, b); doc.setFontSize(12); doc.setFont('helvetica', 'bold'); doc.text('Allgemeine Geschäftsbedingungen', 14, 22) }
    doc.setTextColor(51, 65, 85); doc.setFontSize(8.5); doc.setFont('helvetica', 'normal')
    doc.text(zeilen.slice(i, i + proSeite), 14, i === 0 ? 32 : 24, { lineHeightFactor: 1.35 })
  }
  return erste
}

/** Eine Zeile wie „3. Rückgabe des Mietmaterials“ ist eine Überschrift (nummeriert, kurz, ohne Satzpunkt am Ende). */
export function istMietbedingungUeberschrift(z: string): boolean {
  const t = z.trim()
  return /^\d{1,2}\.\s+\S/.test(t) && t.length <= 70 && !/[.:;]$/.test(t)
}

/** Mietbedingungen als Text auf eigenen Seiten (Überschriften fett, Absätze mit Abstand). Rückgabe: erste Seite oder null, wenn kein Text da ist. */
export function haengeMietbedingungenAn(doc: jsPDF, text: string, farbe: string, oben = 28, unten = 270): number | null {
  const roh = text.replace(/\r\n/g, '\n').trim()
  if (!roh) return null
  const erste = doc.getNumberOfPages() + 1
  doc.addPage()
  const [r, g, b] = hexZuRgb(farbe)
  let y = oben
  doc.setTextColor(r, g, b); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('Mietbedingungen', 14, y); y += 8
  for (const zeile of roh.split('\n')) {
    if (!zeile.trim()) { y += 2; continue }
    const ueber = istMietbedingungUeberschrift(zeile)
    doc.setFont('helvetica', ueber ? 'bold' : 'normal'); doc.setFontSize(ueber ? 9.5 : 8.5)
    const teile: string[] = doc.splitTextToSize(zeile.trim(), 182)
    const hoehe = teile.length * 4.4 + (ueber ? 2 : 1.5)
    if (y + hoehe + (ueber ? 8 : 0) > unten) { doc.addPage(); y = oben }
    if (ueber) { y += 2; doc.setTextColor(r, g, b) } else doc.setTextColor(51, 65, 85)
    doc.text(teile, 14, y, { lineHeightFactor: 1.3 })
    y += hoehe
  }
  return erste
}

/** Bricht zu lange Fußzeilen-Zeilen auf die verfügbare Breite um (sonst laufen sie über den Seitenrand und werden abgeschnitten). */
function umbrechen(doc: jsPDF, zeilen: string[], breite: number): string[] {
  return zeilen.flatMap((z) => (z ? (doc.splitTextToSize(z, breite) as string[]) : [z]))
}

/**
 * Abschluss eines Dokuments: AGB-Text anhängen und Fußzeile (mit Seitenzahl) auf alle Seiten des eigentlichen Dokuments setzen.
 * Gibt false zurück, wenn kein Layout aktiv ist (dann bleibt es beim bisherigen Abschluss des Aufrufers).
 */
export function schliesseDokumentAb(doc: jsPDF, art: DokumentArt | null, cs: Record<string, any>, opts?: { folgeTitel?: (n: number) => string }): boolean {
  if (!aktiv) return false
  const { layout } = aktiv
  const hauptSeiten = doc.getNumberOfPages()
  // Ohne Dokumentart (z. B. Schreiben aus der Mitarbeiterakte) werden keine AGB angehängt
  if (art && agbFuer(layout, art) === 'text') haengeAgbTextAn(doc, layout)
  const B = doc.internal.pageSize.getWidth()
  const brief = layout.kopf.variante === 'briefbogen'
  if (brief) {
    // Briefbogen: dreispaltige Fußzeile auf jeder Seite, „Seite X von Y“ zählt auch die angehängten AGB-Seiten, Folgeseiten tragen „N. Seite zum …“
    const gesamt = doc.getNumberOfPages()
    const { spalten, frei: freiRoh, zeile } = fussSpalten(layout, cs)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
    const frei = umbrechen(doc, freiRoh, B - 28)
    const zeilenMax = Math.max(0, ...spalten.map((c) => c.length))
    const breite = (B - 28) / 3
    for (let s = 1; s <= gesamt; s++) {
      doc.setPage(s)
      doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
      if (s > 1 && s > hauptSeiten && opts?.folgeTitel) {
        doc.setFontSize(8); doc.text(opts.folgeTitel(s), 14, 16); doc.setFontSize(7)
      }
      const hoehe = 3.3 * (zeilenMax + (frei.length ? frei.length + 1 : 0) + (zeile ? 1 : 0))
      let y0 = 289 - hoehe
      spalten.forEach((c, i) => c.forEach((t, j) => { if (t) doc.text(t, 14 + i * breite, y0 + j * 3.3) }))
      y0 += 3.3 * zeilenMax + 3.3
      frei.forEach((t, j) => doc.text(t, 14, y0 + j * 3.3))
      // Letzte Zeile (Anordnung „mit Registerzeile“): Geschäftsführer und USt-IdNr. links, Seitenzahl rechts
      if (zeile) doc.text((doc.splitTextToSize(zeile, B - 28 - 30) as string[])[0], 14, 289)
      if (layout.fuss.seitenzahl) doc.text(`Seite ${s} von ${gesamt}`, B - 14, 289, { align: 'right' })
    }
    return true
  }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
  const zeilen = umbrechen(doc, fussZeilen(layout, cs), B - 28)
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

/**
 * Platz in mm, den die Fußzeile unten auf der Seite braucht (inkl. kleinem Abstand). Mit dem aktiven Layout wird so gerechnet, wie
 * schliesseDokumentAb zeichnet; ohne Layout kommt 0. Tabellen und Summenblöcke müssen darüber enden, sonst laufen sie in die Fußzeile.
 */
export function fussPlatzMm(doc: jsPDF, cs: Record<string, any>): number {
  if (!aktiv) return 0
  const { layout } = aktiv
  const B = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const schrift = doc.getFontSize()
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
  try {
    let oberkante: number
    if (layout.kopf.variante === 'briefbogen') {
      const { spalten, frei: freiRoh, zeile } = fussSpalten(layout, cs)
      const frei = umbrechen(doc, freiRoh, B - 28)
      const zeilenMax = Math.max(0, ...spalten.map((c) => c.length))
      oberkante = 289 - 3.3 * (zeilenMax + (frei.length ? frei.length + 1 : 0) + (zeile ? 1 : 0))
    } else {
      const zeilen = umbrechen(doc, fussZeilen(layout, cs), B - 28)
      oberkante = 292 - 3.8 * zeilen.length - (zeilen.length ? 4 : 0)
    }
    return Math.max(0, Math.ceil(H - oberkante + 3))
  } finally { doc.setFontSize(schrift) }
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
