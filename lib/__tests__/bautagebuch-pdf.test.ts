import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { erzeugeBautagebuch, umbrechen, type BautagebuchPdfDaten } from '@/lib/bautagebuch-pdf'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const basis: BautagebuchPdfDaten = {
  projektName: 'Haus Müller', baustelle: 'Rue de la Gare 1, Luxembourg', kundeName: 'Lux Bau S.A.', firma: { company_name: 'Muster Gerüstbau GmbH' },
  eintraege: [
    { datum: '2026-12-28', wetter: 'Regen', temperatur: 4.5, anwesende: ['Max Muster', 'Eva Beispiel'], taetigkeiten: 'Fassadengerüst Nordseite aufgebaut.\nVerankerung geprüft.', besonderheiten: 'Lieferung verspätet.', behinderungen: 'Regen ab 14 Uhr', fotos: [PNG, PNG] },
    { datum: '2026-12-30', wetter: null, temperatur: null, anwesende: [], taetigkeiten: 'Belag ergänzt.' },
  ],
}
let pdftotextDa = true
try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }) } catch { pdftotextDa = false }
const text = (pdf: Uint8Array) => { const d = mkdtempSync(join(tmpdir(), 'bt-')); const f = join(d, 'a.pdf'); writeFileSync(f, pdf); return execFileSync('pdftotext', ['-layout', f, '-']).toString() }

describe('Bautagebuch-PDF', () => {
  it('erzeugt ein gültiges PDF', async () => {
    const pdf = await erzeugeBautagebuch(basis)
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-')
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(1)
  })
  it.skipIf(!pdftotextDa)('zeigt Kopf, Tage, Wetter, Anwesende und Texte', async () => {
    const t = text(await erzeugeBautagebuch(basis))
    for (const s of ['BAUTAGEBUCH', 'Haus Müller', 'Lux Bau S.A.', '28.12.2026', '30.12.2026', 'Regen', '4,5 °C', 'Max Muster, Eva Beispiel', 'Fassadengerüst Nordseite', 'Lieferung verspätet', 'Regen ab 14 Uhr', 'Fotos', 'Name, Unterschrift Bauleitung']) expect(t).toContain(s)
  })
  it('ohne Einträge gibt es trotzdem ein PDF mit Hinweis', async () => {
    const pdf = await erzeugeBautagebuch({ ...basis, eintraege: [] })
    expect(pdf.length).toBeGreaterThan(1000)
    if (pdftotextDa) expect(text(pdf)).toContain('keine Einträge')
  })
  it('viele Einträge laufen auf weitere Seiten, ohne abzubrechen', async () => {
    const viele = Array.from({ length: 40 }, (_, i) => ({ datum: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`, anwesende: ['A'], taetigkeiten: 'Arbeit '.repeat(60) }))
    const pdf = await erzeugeBautagebuch({ ...basis, eintraege: viele })
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(3)
  })
  it('umbrechen trennt sehr lange Wörter hart', () => {
    const f = { widthOfTextAtSize: (t: string, s: number) => t.length * s * 0.5 }
    const z = umbrechen('a'.repeat(200), f, 10, 100)
    expect(z.length).toBeGreaterThan(1)
    expect(z.every((x) => f.widthOfTextAtSize(x, 10) <= 100)).toBe(true)
    expect(z.join('')).toBe('a'.repeat(200))
  })
})
