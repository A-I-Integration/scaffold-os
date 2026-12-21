import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const q = readFileSync(join(process.cwd(), 'components/kunden/MaterialvermietungTab.tsx'), 'utf8')

describe('Speichern-Knopf der Vermietung zeigt den Stand', () => {
  it('wird nach dem Speichern grün und beschriftet „Gespeichert“', () => {
    expect(q).toContain("istGespeichert ? '#15803d' : '#e8590c'")
    expect(q).toContain("istGespeichert ? '✓ Gespeichert' : 'Entwurf speichern'")
  })
  it('der gespeicherte Stand wird erst nach erfolgreichem Speichern gemerkt', () => {
    const i = q.indexOf('async function speichern()')
    const ende = q.indexOf('async function verwerfen()')
    const f = q.slice(i, ende)
    expect(f.indexOf('if (!r.success)')).toBeLessThan(f.indexOf('setGespeicherterStand('))
  })
  it('jede Änderung am Formular macht den Knopf wieder orange (Vergleich über den gesamten Stand)', () => {
    expect(q).toContain('gespeicherterStand === aktuellerStand')
    for (const feld of ['beginn', 'ende:', 'ortId', 'uebergabe', 'ziel:', 'bemerkung', 'ustSatz', 'positionen: bereinigePositionen(positionen)']) {
      expect(q.slice(q.indexOf('const aktuellerStand'), q.indexOf('const istGespeichert'))).toContain(feld)
    }
  })
  it('bei einer neuen Vermietung wird der Stand zurückgesetzt, beim Neuladen nach dem Speichern aber nicht', () => {
    expect((q.match(/setGespeicherterStand\(null\)/g) || []).length).toBe(1)
    expect(q).toContain("setBeginn(heute()); setBeginnWarOffen(false); setEnde(''); setWochenText(''); setGespeicherterStand(null);")
  })
})
