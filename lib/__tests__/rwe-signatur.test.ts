import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { unterschreibeAnforderung } from '../rwe-signatur'

// 1x1 PNG (schwarz)
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHJ3gFQAAAABJRU5ErkJggg==', 'base64'))

describe('RWE Unterschrift', () => {
  it('liefert eine gültige PDF mit gleicher Seitenzahl und größerer Datei', async () => {
    const d = await PDFDocument.create(); d.addPage([595, 842])
    const roh = await d.save()
    const aus = await unterschreibeAnforderung(roh, PNG, { fuerAnX: 264, fuerAnY: 138, datumX: 264, datumY: 92 }, '10.12.2026')
    const neu = await PDFDocument.load(aus)
    expect(neu.getPageCount()).toBe(1)
    expect(aus.length).toBeGreaterThan(roh.length)
  })
})
