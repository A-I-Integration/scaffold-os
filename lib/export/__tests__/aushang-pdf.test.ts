import { describe, it, expect } from 'vitest'
import QRCode from 'qrcode'
import { erzeugeAushangPdf } from '../aushang-pdf'

const kopf = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 5))

describe('Aushang-PDF', () => {
  it('erzeugt ein PDF mit und ohne QR-Code', async () => {
    const basis = { baustelle: 'Ahaus', abschnitt: 'Nordseite', befaehigtePerson: 'Max Muster', freigegebenAm: '05.11.2026, 08:33 Uhr' }
    const ohne = erzeugeAushangPdf(basis)
    expect(kopf(ohne)).toBe('%PDF-')
    const mit = erzeugeAushangPdf({ ...basis, flaechen: 'Vorne, Links', verwendungszweck: 'Dachfanggerüst', qrDataUrl: await QRCode.toDataURL('https://example.test/baustelle/x', { width: 200 }), qrText: 'Unterlagen' })
    expect(mit.length).toBeGreaterThan(ohne.length)
  })
  it('erzeugt auch Aushänge für Sperre, Umbau, Abbau und Aufbau', () => {
    for (const status of ['gesperrt', 'in_umbau', 'im_abbau', 'in_aufbau'] as const) {
      const pdf = erzeugeAushangPdf({ status, baustelle: 'Ahaus', abschnitt: 'Nordseite', befaehigtePerson: 'Disposition', freigegebenAm: '05.11.2026, 08:33 Uhr' })
      expect(kopf(pdf)).toBe('%PDF-')
    }
  })
})
