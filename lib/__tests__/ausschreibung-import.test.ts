import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { lesePaket, repariereName } from '../ausschreibung-import'

const docx = (xml: string) => zipSync({ 'word/document.xml': strToU8(xml), '[Content_Types].xml': strToU8('<Types/>') })

describe('Ausschreibungspaket lesen', () => {
  it('entpackt enthaltene ZIP-Dateien, lässt einzelne Hauptordner weg und ordnet ein', async () => {
    const plaene = zipSync({ '02 Plaene/': new Uint8Array(0), '02 Plaene/K-1 Grundriss EG.pdf': strToU8('%PDF-plan'), '02 Plaene/K-2 Schnitt A.pdf': strToU8('%PDF-plan2') })
    const zip = zipSync({
      'Paket/00 Auftragsbekanntmachung.pdf': strToU8('%PDF-kein echtes pdf'),
      'Paket/213 Angebotsschreiben.docx': docx('<w:ffData><w:textInput/></w:ffData><w:ffData><w:checkBox/></w:ffData>'),
      'Paket/Hinweise.docx': docx('<w:p/>'),
      'Paket/LV Los 02.X83': strToU8('<GAEB/>'),
      'Paket/02 Plaene.zip': plaene,
      'Paket/__MACOSX/._x': strToU8('x'), 'Paket/.DS_Store': strToU8('x'), 'Paket/leer.txt': new Uint8Array(0),
    })
    const p = await lesePaket(new File([zip as BlobPart], 'Paket.zip'))
    const kurz = p.dateien.map((d) => `${d.ordner}|${d.name}|${d.kategorie}|${d.behandlung}|${d.felder}`)
    expect(kurz).toEqual([
      '|00 Auftragsbekanntmachung.pdf|vergabe|lesen|0',
      '|213 Angebotsschreiben.docx|formular|ausfuellen|2',
      '|Hinweise.docx|sonstiges|lesen|0',
      '|LV Los 02.X83|gaeb|gaeb|0',
      '02 Plaene|K-1 Grundriss EG.pdf|plan|lesen|0',
      '02 Plaene|K-2 Schnitt A.pdf|plan|lesen|0',
    ])
    expect(p.dateien.find((d) => d.name.startsWith('213'))).toMatchObject({ abgabe: 'pflicht', separat: true })
    expect(p.uebersprungen).toEqual([])
    // kein lesbares PDF: Eckdaten bleiben leer, der Import geht trotzdem
    expect(p.eckdaten.vergabenummer).toBe('')
  })
  it('Umlaute aus alten ZIP-Programmen werden zurückübersetzt, richtige Namen bleiben', () => {
    expect(repariereName('02 Kalkulationspl\u0084ne/Straáe.pdf')).toBe('02 Kalkulationspläne/Straße.pdf')
    expect(repariereName('Pläne/Straße á.pdf')).toBe('Pläne/Straße á.pdf')
  })
})
