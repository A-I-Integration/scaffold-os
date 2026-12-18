import { GENEHMIGUNG_ARTEN, type GenehmigungsArt } from '@/lib/genehmigungen'
import { anhangName, endungVon, GESPERRTE_ENDUNGEN } from '@/lib/mail-anhaenge'

// Anfrage an eine Firma (z. B. Verkehrstechnik), die eine Genehmigung für die Baustelle beschafft und dafür ein Angebot macht.
// Vorschlag für Betreff und Text; beides bleibt im Dialog änderbar.

/** Alle Dokumente der Anfrage zusammen höchstens so groß (Rohgröße); Versanddienst und Funktionsdauer setzen die Grenze. */
export const MAX_DOKUMENT_BYTES = 15 * 1024 * 1024
export const MAX_DOKUMENTE = 10

const einzeilig = (t: string | null | undefined, max: number) => (t ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function genehmigungBetreff(projektName?: string | null): string {
  const n = einzeilig(projektName, 120)
  return n ? `Anfrage Genehmigung: ${n}` : 'Anfrage Genehmigung'
}

export function genehmigungText(opts: { projektName?: string | null; adresse?: string | null; art: GenehmigungsArt }): string {
  const art = GENEHMIGUNG_ARTEN.find((a) => a.art === opts.art)?.label ?? 'Genehmigung'
  const objekt = einzeilig(opts.projektName, 120)
  const ort = einzeilig(opts.adresse, 160)
  const bezug = objekt ? `für das Bauvorhaben „${objekt}“${ort ? ` (${ort})` : ''}` : ort ? `für das Bauvorhaben in ${ort}` : 'für ein Bauvorhaben'
  return [
    'Guten Tag,',
    '',
    `wir benötigen ${bezug} folgende Genehmigung: ${art}.`,
    'Bitte erstellen Sie uns dafür ein Angebot. Die dazu relevanten Unterlagen finden Sie im Anhang.',
    'Bei Rückfragen melden Sie sich gerne.',
    '',
    'Mit freundlichen Grüßen',
  ].join('\n')
}

/** Prüft die gewählten Dokumente (Anzahl, Typ, Gesamtgröße). Liefert Fehlertext oder null. */
export function pruefeDokumentAnhaenge(liste: { name: string; bytes: number }[]): string | null {
  if (liste.length > MAX_DOKUMENTE) return `Es sind höchstens ${MAX_DOKUMENTE} Dokumente möglich.`
  let summe = 0
  for (const d of liste) {
    const n = anhangName(d.name)
    if (GESPERRTE_ENDUNGEN.includes(endungVon(n))) return `„${n}“ kann nicht angehängt werden (Dateityp aus Sicherheitsgründen gesperrt).`
    if (!(d.bytes > 0)) return `„${n}“ ist leer.`
    summe += d.bytes
  }
  if (summe > MAX_DOKUMENT_BYTES) return `Die Dokumente sind zusammen zu groß (höchstens ${MAX_DOKUMENT_BYTES / 1024 / 1024} MB).`
  return null
}
