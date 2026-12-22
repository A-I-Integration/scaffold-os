import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { readFileSync } from 'node:fs'
import { haengeMietbedingungenAn, istMietbedingungUeberschrift } from '../dokument-layout-pdf'
import { normalisiereLayout, STANDARD_LAYOUT } from '../dokument-layout'

describe('Mietbedingungen im Mietangebot', () => {
  it('erkennt nummerierte Überschriften, aber keine Sätze', () => {
    expect(istMietbedingungUeberschrift('3. Rückgabe des Mietmaterials')).toBe(true)
    expect(istMietbedingungUeberschrift('13. Mietende und Abmeldung')).toBe(true)
    expect(istMietbedingungUeberschrift('1. Der Mieter ist verpflichtet, das Material sachgemäß zu behandeln.')).toBe(false)
    expect(istMietbedingungUeberschrift('Eine Nichtbenutzung beendet die Mietzeit nicht.')).toBe(false)
  })
  it('hängt keine Seite an, wenn kein Text da ist', () => {
    const doc = new jsPDF(); expect(haengeMietbedingungenAn(doc, '  ', '#1e3a8a')).toBeNull(); expect(doc.getNumberOfPages()).toBe(1)
  })
  it('hängt den Text auf neue Seiten an, auch bei langem Text', () => {
    const doc = new jsPDF()
    const text = Array.from({ length: 14 }, (_, i) => `${i + 1}. Punkt ${i + 1}\n${'Der Mieter verpflichtet sich zur pfleglichen Behandlung des Materials. '.repeat(12)}\n`).join('\n')
    expect(haengeMietbedingungenAn(doc, text, '#1e3a8a')).toBe(2)
    expect(doc.getNumberOfPages()).toBeGreaterThan(2)
  })
  it('Layout speichert den Text und kürzt ihn; ohne Angabe bleibt er leer', () => {
    expect(STANDARD_LAYOUT.mietbedingungen.text).toBe('')
    expect(normalisiereLayout({}).mietbedingungen.text).toBe('')
    expect(normalisiereLayout({ mietbedingungen: { text: 'x'.repeat(30000) } }).mietbedingungen.text.length).toBe(20000)
  })
  it('Mietangebot hängt die Bedingungen an, Einstellungen haben das Feld', () => {
    expect(readFileSync('lib/mietangebot-pdf.ts', 'utf8')).toContain('haengeMietbedingungenAn(doc, layout.layout.mietbedingungen.text')
    expect(readFileSync('app/einstellungen/dokumente/page.tsx', 'utf8')).toContain("set('mietbedingungen'")
  })
})
