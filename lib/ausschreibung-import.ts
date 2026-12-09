// ============================================================
// SCAFFOLD OS – Ausschreibungspaket im Browser lesen (ZIP entpacken, einordnen, Eckdaten lesen)
// Die ZIP-Datei verlässt das Gerät dabei nicht; hochgeladen werden danach die einzelnen Dateien.
// ============================================================

import { unzipSync, strFromU8 } from 'fflate'
import { endung, leseEckdaten, ordneEin, zaehleFormularFelder, LIMITS, type Eckdaten, type Einordnung } from '@/lib/ausschreibung'

export interface PaketDatei extends Einordnung { name: string; ordner: string; groesse: number; felder: number; daten: Uint8Array }
export interface Paket { dateien: PaketDatei[]; eckdaten: Eckdaten; uebersprungen: string[] }

const versteckt = (pfad: string) => pfad.split('/').some((t) => t.startsWith('.') || t === '__MACOSX') || /(^|\/)(thumbs\.db|desktop\.ini)$/i.test(pfad)

// Dateinamen ohne UTF-8-Kennung liest fflate als Latin-1. Alte ZIP-Programme schreiben Umlaute aber in der DOS-Kodierung (CP437);
// das erkennt man an Steuerzeichen (0x80–0x9F), die in echten Namen nie vorkommen. Dann werden die deutschen Zeichen zurückübersetzt.
const CP437: Record<string, string> = { '\u0084': 'ä', '\u0094': 'ö', '\u0081': 'ü', '\u008e': 'Ä', '\u0099': 'Ö', '\u009a': 'Ü', '\u00e1': 'ß', '\u0082': 'é', '\u0085': 'à', '\u008a': 'è' }
export const repariereName = (name: string): string => (/[\u0080-\u009f]/.test(name) ? name.replace(/[\u0080-\u009f\u00e1]/g, (z) => CP437[z] ?? '_') : name)

/**
 * Entpackt eine ZIP-Datei samt enthaltener ZIP-Dateien (bis zu drei Ebenen). Liegt alles in einem einzigen Hauptordner,
 * wird dieser weggelassen (er wiederholt meist nur den Namen der ZIP-Datei).
 */
function entpacke(daten: Uint8Array, ordner: string, tiefe: number, ziel: { name: string; ordner: string; daten: Uint8Array }[], uebersprungen: string[]) {
  const eintraege = Object.entries(unzipSync(daten)).map(([pfad, bytes]) => ({ pfad: repariereName(pfad), bytes })).filter((e) => !e.pfad.endsWith('/') && !versteckt(e.pfad) && e.bytes.length > 0)
  const erste = new Set(eintraege.map((e) => (e.pfad.includes('/') ? e.pfad.split('/')[0] : '')))
  const kuerzen = erste.size === 1 && !erste.has('')
  for (const { pfad, bytes } of eintraege) {
    const teile = pfad.split('/'), name = teile.pop() as string
    if (kuerzen) teile.shift()
    const unter = [ordner, ...teile].filter(Boolean).join('/')
    if (endung(name) === 'zip' && tiefe < 3) {
      try { entpacke(bytes, [unter, name.replace(/\.zip$/i, '')].filter(Boolean).join('/'), tiefe + 1, ziel, uebersprungen); continue } catch { /* nicht lesbar: als Datei übernehmen */ }
    }
    if (bytes.length > LIMITS.dateiBytes) { uebersprungen.push(`${name} (größer als 50 MB)`); continue }
    ziel.push({ name, ordner: unter, daten: bytes })
  }
}

function felderVon(name: string, daten: Uint8Array): number {
  if (endung(name) !== 'docx') return 0
  try {
    const xml = unzipSync(daten, { filter: (f) => f.name === 'word/document.xml' })['word/document.xml']
    return xml ? zaehleFormularFelder(strFromU8(xml)).gesamt : 0
  } catch { return 0 }
}

/** Liest das Paket: Dateien mit Einordnung und die Eckdaten aus den Vergabetexten (PDF). */
export async function lesePaket(zip: File): Promise<Paket> {
  const roh: { name: string; ordner: string; daten: Uint8Array }[] = []
  const uebersprungen: string[] = []
  entpacke(new Uint8Array(await zip.arrayBuffer()), '', 0, roh, uebersprungen)
  const dateien: PaketDatei[] = roh.slice(0, LIMITS.dateien).map((d) => {
    const felder = felderVon(d.name, d.daten)
    return { name: d.name, ordner: d.ordner, groesse: d.daten.length, felder, daten: d.daten, ...ordneEin(d.name, d.ordner, felder) }
  })
  if (roh.length > LIMITS.dateien) uebersprungen.push(`${roh.length - LIMITS.dateien} weitere Dateien (höchstens ${LIMITS.dateien} je Ausschreibung)`)
  dateien.sort((a, b) => (a.ordner === b.ordner ? a.name.localeCompare(b.name, 'de', { numeric: true }) : a.ordner.localeCompare(b.ordner, 'de', { numeric: true })))

  // Eckdaten aus den Vergabetexten (höchstens vier PDFs, je die ersten Seiten)
  const texte: string[] = []
  const { leseEingangsPdf } = await import('@/lib/eingangsrechnung-pdf')
  for (const d of dateien.filter((x) => x.kategorie === 'vergabe' && endung(x.name) === 'pdf').slice(0, 4)) {
    try { texte.push((await leseEingangsPdf(new File([d.daten as BlobPart], d.name, { type: 'application/pdf' }))).text) } catch { /* nicht lesbar: Eckdaten bleiben leer */ }
  }
  return { dateien, eckdaten: leseEckdaten(texte), uebersprungen }
}

export const MIME: Record<string, string> = {
  pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', xml: 'application/xml', txt: 'text/plain',
}
export const mimeVon = (name: string): string => MIME[endung(name)] || 'application/octet-stream'
