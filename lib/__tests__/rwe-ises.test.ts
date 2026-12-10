import { describe, it, expect } from 'vitest'
import fs from 'fs'
import { leseIses, pruefeIses, deZahl } from '../rwe-ises'
import type { PdfText } from '../rwe-anforderung'

// Lage der Textteile aus dem echten iSES-Beleg 3000258909 (nur die für das Lesen nötigen Teile)
const T = (str: string, x: number, y: number): PdfText => ({ str, x, y })
const BELEG: PdfText[] = [
  T('iSES', 480, 497), T('09.12.2026', 599, 470), T('Datum', 486, 470), T('3000258909', 599, 459), T('SES Nr.', 486, 459),
  T('3902314', 599, 427), T('Lieferanten Nr.', 486, 427), T('L490017003 / 19.11.2025', 599, 416), T('Bestellposition/Datum', 486, 416),
  T('Gerüstbau O&M Germany 2026+2027', 599, 405), T('Kurztext Bestellung', 486, 405), T('02.12.2026 - 08.12.2026', 599, 394), T('Zeitraum', 486, 394),
  T('1171/Betrieb Bernkastel', 599, 383), T('Werk / Werkname', 486, 383), T('Status', 57, 362), T('Zur 1. Freigabe anstehend', 170, 362),
  T('Nettowert', 57, 351), T('Userid', 486, 351), T('P010660', 599, 351), T('1.449,00 EUR', 170, 351), T('LEHMEN', 57, 317),
  T('Leistungsnr.', 95, 297), T('Wert', 775, 297), T('Pos.', 75, 297), T('Einzelpreis', 679, 297), T('ME', 625, 297), T('Menge', 597, 297), T('Kontierung', 510, 297), T('Leistungstext', 159, 297),
  T('3108451000', 95, 284), T('10', 83, 284), T('1.152,00', 761, 284), T('48,00', 701, 284), T('STD', 625, 284), T('24', 613, 284), T('20114783', 510, 284), T('LV-Mischstundensatz -BW', 162, 284),
  T('3108451058', 95, 271), T('20', 83, 271), T('297,00', 768, 271), T('99,00', 701, 271), T('ST', 625, 271), T('3', 619, 271), T('20114783', 510, 271), T('LV-Mischstds.-An/Abreis-P VI -BW', 162, 271),
]
const LISTE = [
  { leistungsnr: '8451000', ises_nr: '3108451000', einzelpreis: 48 },
  { leistungsnr: '8451058', ises_nr: '3108451058', einzelpreis: 99 },
]

describe('iSES-Beleg lesen', () => {
  it('liest Kopf und Positionen', () => {
    const b = leseIses([BELEG])
    expect(b).toMatchObject({ erkannt: true, sesNr: '3000258909', datum: '2026-12-09', lieferantenNr: '3902314', bestellposition: 'L490017003', bestelldatum: '2025-11-19', zeitraumVon: '2026-12-02', zeitraumBis: '2026-12-08', werk: '1171/Betrieb Bernkastel', status: 'Zur 1. Freigabe anstehend', nettowert: 1449 })
    expect(b.positionen).toEqual([
      { pos: 10, leistungsnr: '3108451000', leistungstext: 'LV-Mischstundensatz -BW', kontierung: '20114783', menge: 24, einheit: 'STD', einzelpreis: 48, wert: 1152 },
      { pos: 20, leistungsnr: '3108451058', leistungstext: 'LV-Mischstds.-An/Abreis-P VI -BW', kontierung: '20114783', menge: 3, einheit: 'ST', einzelpreis: 99, wert: 297 },
    ])
  })
  it('meldet nur den fehlenden Status als Auffälligkeit, wenn alles andere passt', () => {
    const h = pruefeIses(leseIses([BELEG]), LISTE)
    expect(h).toHaveLength(1); expect(h[0]).toMatch(/noch nicht freigegeben/)
  })
  it('erkennt Preisabweichung, Summenfehler und unbekannte Leistung', () => {
    const b = leseIses([BELEG]); b.positionen[0].einzelpreis = 50; b.nettowert = 1500
    const h = pruefeIses(b, [LISTE[0]]).join(' | ')
    expect(h).toMatch(/weicht von der Rahmenpreisliste/); expect(h).toMatch(/ergeben 1\.?\d*,?\d* €|ergeben/); expect(h).toMatch(/nicht in der Rahmenpreisliste/); expect(h).toMatch(/Menge × Einzelpreis/)
  })
  it('lehnt fremde PDFs ab', () => {
    const b = leseIses([[T('Anforderung Gerüstbauarbeiten', 84, 770)]])
    expect(b.erkannt).toBe(false); expect(pruefeIses(b, [])[0]).toMatch(/kein iSES-Beleg/)
  })
  it('liest Zahlen im deutschen Format', () => { expect(deZahl('1.152,00')).toBe(1152); expect(deZahl('1.449,00 EUR')).toBe(1449); expect(deZahl('abc')).toBeNull() })
  it.skipIf(!fs.existsSync('/mnt/user-data/uploads/f3e165f0-LAB_RWE.pdf'))('liest den echten Beleg aus der Datei', async () => {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const d = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync('/mnt/user-data/uploads/f3e165f0-LAB_RWE.pdf')) }).promise
    const c = await (await d.getPage(1)).getTextContent()
    const b = leseIses([c.items.map((i: any) => ({ str: i.str, x: i.transform[4], y: i.transform[5] }))])
    expect(b.sesNr).toBe('3000258909'); expect(b.positionen.map((p) => p.wert)).toEqual([1152, 297]); expect(b.nettowert).toBe(1449)
  })
})
