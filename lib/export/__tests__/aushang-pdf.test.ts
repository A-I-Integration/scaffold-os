import { describe, it, expect } from 'vitest'
import QRCode from 'qrcode'
import { erzeugeAushangPdf } from '../aushang-pdf'

describe('Aushang-PDF', () => {
  it('erzeugt ein PDF mit und ohne QR-Code', async () => {
    const basis = { baustelle: 'Ahaus', abschnitt: 'Nordseite', befaehigtePerson: 'Max Muster', freigegebenAm: '05.11.2026, 08:33 Uhr' }
    const ohne = erzeugeAushangPdf(basis)
    expect(new TextDecoder().decode(ohne.slice(0, 5))).toBe('%PDF-')
    const mit = erzeugeAushangPdf({ ...basis, flaechen: 'Vorne, Links', verwendungszweck: 'Dachfanggerüst', qrDataUrl: await QRCode.toDataURL('https://example.test/baustelle/x', { width: 200 }), qrText: 'Unterlagen' })
    expect(mit.length).toBeGreaterThan(ohne.length)
  })
})
