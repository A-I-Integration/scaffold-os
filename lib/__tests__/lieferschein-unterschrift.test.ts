import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { pruefeUnterschrift, MAX_UNTERSCHRIFT_ZEICHEN } from '../lieferschein-unterschrift'

const png = 'data:image/png;base64,' + 'A'.repeat(400)
describe('Unterschrift am Lieferschein', () => {
  it('nimmt Name und PNG an und bereinigt den Namen', () => {
    const r = pruefeUnterschrift('  Petra   Spanier ', png)
    expect(r).toEqual({ ok: true, name: 'Petra Spanier', dataUrl: png })
  })
  it('verlangt einen Namen', () => { expect(pruefeUnterschrift('', png).ok).toBe(false); expect(pruefeUnterschrift('A', png).ok).toBe(false) })
  it('verlangt eine echte Unterschrift', () => {
    expect(pruefeUnterschrift('Petra', '').ok).toBe(false)
    expect(pruefeUnterschrift('Petra', 'data:image/png;base64,AAA').ok).toBe(false)
  })
  it('lehnt andere Formate und zu große Bilder ab', () => {
    expect(pruefeUnterschrift('Petra', 'data:image/svg+xml;base64,' + 'A'.repeat(400)).ok).toBe(false)
    expect(pruefeUnterschrift('Petra', 'data:image/png;base64,' + 'A'.repeat(MAX_UNTERSCHRIFT_ZEICHEN)).ok).toBe(false)
  })
})

describe('Lieferschein-Verdrahtung', () => {
  const q = (p: string) => readFileSync(p, 'utf8')
  it('API: Unterschrift nur einmal, auch für Mitarbeiter und Lager', () => {
    const t = q('app/api/delivery-notes/route.ts')
    expect(t).toContain("'mitarbeiter', 'lager'")
    expect(t).toContain('signature_data_url=is.null')
    expect(t).toContain('status: 409')
  })
  it('Mein Bereich hat den Reiter Baustellenmappe', () => {
    const t = q('app/meine-touren/page.tsx')
    expect(t).toContain("label: 'Baustellenmappe'")
    expect(t).toContain('<BaustellenmappeMitarbeiter')
  })
  it('Kundenakte zeigt die Lieferscheine je Baustelle', () => { expect(q('app/kunden/[id]/page.tsx')).toContain('<LieferscheineBereich') })
  it('CAD legt den Aufbauplan in der Mappe ab', () => { expect(q('app/cad/page.tsx')).toContain("kategorie: 'Aufbauplan'") })
})

describe('Unterschriftsfeld', () => {
  it('Zeichenfläche folgt der Feldbreite und die Knöpfe brechen um', () => {
    const t = readFileSync('components/aufmaß/SignaturePad.tsx', 'utf8')
    expect(t).toContain('width: breite')
    expect(t).toContain('flex flex-wrap')
  })
})
