import { describe, it, expect } from 'vitest'
import { lueckeBeiGleichenFeldern } from '@/lib/calculations/feld-luecke'
import { calculateScaffoldMaterial } from '@/lib/calculations/scaffold-engine'
import { baueScaffoldInput } from '@/lib/aufmass-scaffold-input'

const rechne = (laenge: string) => calculateScaffoldMaterial(baueScaffoldInput({}, { laenge, hoehe: '8' }, { system: 'mj-uniconnect', feldlange: '2.5' }, {}) as never)
const menge = (r: ReturnType<typeof rechne>, art: string) => r.materialList.find((m) => m.articleNumber === art)?.quantity ?? 0

describe('Aufmaß: kleine Restlücke statt aufgerundetem Feld (Konsolen und Rohre)', () => {
  it('Regel: Lücke bis 0,5 m ein Feld weniger, sonst wie bisher aufrunden', () => {
    expect(lueckeBeiGleichenFeldern(10.2, 2.5)).toEqual({ felder: 4, lueckeM: 0.2 })
    expect(lueckeBeiGleichenFeldern(3.88, 3.5)).toEqual({ felder: 1, lueckeM: 0.38 })
    expect(lueckeBeiGleichenFeldern(9.5, 3)).toEqual({ felder: 3, lueckeM: 0.5 })
    expect(lueckeBeiGleichenFeldern(9.6, 3)).toBeNull()
    expect(lueckeBeiGleichenFeldern(10, 2.5)).toBeNull()
    expect(lueckeBeiGleichenFeldern(2.3, 2.5)).toBeNull()
  })
  it('Wand 10,2 m bei 2,5-m-Feldern: 4 Felder, Konsolen und Rohr in der Materialliste, Hinweis', () => {
    const r = rechne('10.2')
    const glatt = rechne('10')
    expect(menge(r, 'KO-001')).toBeGreaterThan(0)
    expect(menge(r, 'GR-001')).toBeGreaterThan(0)
    expect(r.materialList.find((m) => m.articleNumber === 'GR-001')?.unitPrice).toBe(0)
    expect(r.warnings.some((w) => w.includes('Lücke an der Ecke') && w.includes('Konsolen und Rohren'))).toBe(true)
    // gleiche Felderzahl wie die glatte 10-m-Wand, kein Feld mehr
    const rahmen = (x: ReturnType<typeof rechne>) => x.materialList.filter((m) => m.articleNumber.startsWith('RA')).reduce((a, m) => a + m.quantity, 0)
    expect(rahmen(r)).toBe(rahmen(glatt))
  })
  it('Wand ohne Lücke bleibt unverändert: keine Rohr-Position, keine Warnung', () => {
    const r = rechne('10')
    expect(menge(r, 'GR-001')).toBe(0)
    expect(r.warnings.some((w) => w.includes('Lücke an der Ecke'))).toBe(false)
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
describe('Alle Feldzahl-Rechnungen im Aufmaß nutzen dieselbe Lückenregel', () => {
  for (const datei of ['components/aufmaß/DigitalTwin.tsx', 'app/stueckliste/page.tsx']) {
    it(datei, () => {
      const q = readFileSync(join(process.cwd(), datei), 'utf8')
      expect(q).toContain("from '@/lib/calculations/feld-luecke'")
      expect(q).toContain('lueckeBeiGleichenFeldern(')
    })
  }
})
