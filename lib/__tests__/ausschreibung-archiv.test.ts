import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { istArchiviert } from '../ausschreibung'

describe('Ausschreibungen: Archiv für „Auftrag nicht erhalten“', () => {
  it('nur „nicht erhalten“ gilt als archiviert', () => {
    expect(istArchiviert('nicht_erhalten')).toBe(true)
    for (const s of ['in_bearbeitung', 'abgegeben', 'beauftragt', 'verworfen', '', null, undefined]) expect(istArchiviert(s)).toBe(false)
  })
  it('Liste blendet Archiviertes standardmäßig aus und hat einen Umschalter; Löschen bleibt', () => {
    const q = readFileSync('app/ausschreibungen/page.tsx', 'utf8')
    expect(q).toContain('archivZeigen || !istArchiviert(a.status)')
    expect(q).toContain('data-testid="as-archiv-umschalten"')
    expect(q).toContain('data-testid="as-loeschen"')
    expect(q).toContain("Archiv anzeigen (")
  })
})
