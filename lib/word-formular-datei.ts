// Word-Datei (docx) öffnen und mit ausgefüllten Feldern wieder schreiben. Läuft im Browser und im Test (fflate).
import { unzipSync, zipSync, strFromU8, strToU8, type Zippable } from 'fflate'
import { fuelleFormular, leseFormular, type FeldWerte, type Formular } from '@/lib/word-formular'

const HAUPT = 'word/document.xml'

/** Liest die Formularfelder einer Word-Datei. Wirft, wenn es keine lesbare docx-Datei ist. */
export function leseDocx(daten: Uint8Array): Formular {
  const xml = unzipSync(daten, { filter: (f) => f.name === HAUPT })[HAUPT]
  if (!xml) throw new Error('Das ist keine lesbare Word-Datei (docx).')
  return leseFormular(strFromU8(xml))
}

/** Gibt die Word-Datei mit den eingetragenen Werten zurück. Alle anderen Teile der Datei bleiben unverändert. */
export function fuelleDocx(daten: Uint8Array, werte: FeldWerte): Uint8Array {
  const teile = unzipSync(daten)
  if (!teile[HAUPT]) throw new Error('Das ist keine lesbare Word-Datei (docx).')
  const neu: Zippable = {}
  for (const [name, inhalt] of Object.entries(teile)) neu[name] = name === HAUPT ? strToU8(fuelleFormular(strFromU8(inhalt), werte)) : inhalt
  return zipSync(neu, { level: 6 })
}
