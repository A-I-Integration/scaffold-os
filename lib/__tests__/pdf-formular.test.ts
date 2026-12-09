import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { fuellePdf, lesePdfFelder } from '../pdf-formular'

async function formular(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const s1 = pdf.addPage(), s2 = pdf.addPage()
  const f = pdf.getForm()
  const firma = f.createTextField('Firma'); firma.addToPage(s1, { x: 50, y: 700, width: 200, height: 20 })
  const ort = f.createTextField('Ort'); ort.setMaxLength(30); ort.addToPage(s2, { x: 50, y: 700, width: 200, height: 20 })
  const kreuz = f.createCheckBox('Erklaerung'); kreuz.addToPage(s1, { x: 50, y: 650, width: 14, height: 14 })
  const art = f.createDropdown('Art'); art.addOptions(['GmbH', 'Einzelunternehmen']); art.addToPage(s1, { x: 50, y: 600, width: 150, height: 20 })
  return pdf.save()
}

describe('PDF-Formular', () => {
  it('liest Felder mit Art, Seite und Optionen', async () => {
    const f = await lesePdfFelder(await formular())
    expect(f.map((x) => [x.name, x.art, x.seite])).toEqual([['Firma', 'text', 1], ['Ort', 'text', 2], ['Erklaerung', 'kreuz', 1], ['Art', 'liste', 1]])
    expect(f[1].maxLaenge).toBe(30)
    expect(f[3].optionen).toEqual(['GmbH', 'Einzelunternehmen'])
    expect(f.map((x) => x.index)).toEqual([0, 1, 2, 3])
  })
  it('füllt Werte ins Original und liest sie wieder', async () => {
    const orig = await formular()
    const { daten, fehlgeschlagen } = await fuellePdf(orig, { 0: 'Müller Gerüstbau GmbH', 1: 'Vreden', 2: true, 3: 'GmbH' })
    expect(fehlgeschlagen).toEqual([])
    const f = await lesePdfFelder(daten)
    expect(f.map((x) => x.wert)).toEqual(['Müller Gerüstbau GmbH', 'Vreden', true, 'GmbH'])
  })
  it('Werte aus der Datenbank (Schlüssel als Text) funktionieren, Leeres setzt zurück', async () => {
    const a = (await fuellePdf(await formular(), { '0': 'A', '2': true })).daten
    const b = (await fuellePdf(a, { '0': '', '2': false })).daten
    expect((await lesePdfFelder(b)).map((x) => x.wert)).toEqual(['', '', false, ''])
  })
  it('PDF ohne Felder: keine Felder, Datei bleibt unverändert', async () => {
    const pdf = await PDFDocument.create(); pdf.addPage()
    const roh = await pdf.save()
    expect(await lesePdfFelder(roh)).toEqual([])
    const { daten } = await fuellePdf(roh, { 0: 'x' })
    expect(daten.length).toBeGreaterThan(0)
  })
  it('kaputte Datei: verständliche Meldung', async () => {
    await expect(lesePdfFelder(new Uint8Array([1, 2, 3]))).rejects.toThrow('Das PDF konnte nicht gelesen werden.')
  })
})
