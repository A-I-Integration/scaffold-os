import { describe, it, expect } from 'vitest'
import { GERUEST_SYSTEME, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'
import { angeboteneKatalogSerien } from '@/lib/data/katalog-serien'
import { herstellerGruppen, herstellerSchluessel, herstellerSchluesselVonSystem } from '@/lib/calculations/geruest-hersteller'

describe('Hersteller zuerst, dann System (Aufmaß Schritt 3)', () => {
  const gruppen = herstellerGruppen()

  it('MJ Gerüst und Layher stehen vorn', () => {
    expect(gruppen[0].schluessel).toBe('mj gerüst')
    expect(gruppen[1].schluessel).toBe('layher')
  })

  it('jeder Hersteller kommt nur einmal vor (RUX und Rux sind derselbe)', () => {
    const keys = gruppen.map((g) => g.schluessel)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.filter((k) => k === 'rux')).toHaveLength(1)
  })

  it('kein System geht verloren: alle Systeme und alle angebotenen Katalog-Serien sind einer Gruppe zugeordnet', () => {
    const ids = gruppen.flatMap((g) => g.systeme.map((s) => s.id))
    for (const s of GERUEST_SYSTEME) expect(ids).toContain(s.id)
    for (const k of angeboteneKatalogSerien()) expect(ids).toContain(k.id)
    expect(ids.length).toBe(GERUEST_SYSTEME.length + angeboteneKatalogSerien().length)
  })

  it('unter MJ Gerüst stehen OPTIMA, OPTIMA TOP, MJ-Plus und Uni-Connect', () => {
    const mj = gruppen.find((g) => g.schluessel === 'mj gerüst')!
    const namen = mj.systeme.map((s) => s.name)
    expect(namen).toEqual(expect.arrayContaining(['OPTIMA', 'OPTIMA TOP', 'MJ-Plus', 'Uni-Connect']))
  })

  it('das Standardsystem (MJ Uni-Connect) bleibt auswählbar', () => {
    expect(herstellerSchluesselVonSystem(STANDARD_SYSTEM_ID)).toBe('mj gerüst')
  })

  it('ältere Projekte: Systemkennung führt auf den richtigen Hersteller', () => {
    expect(herstellerSchluesselVonSystem('layher-allround')).toBe('layher')
    expect(herstellerSchluesselVonSystem('plettac-ass')).toBe('plettac')
    expect(herstellerSchluesselVonSystem('katalog:rux-framescaff')).toBe('rux') // von einem CAD-System ersetzt, aber noch lesbar
  })

  it('leer, eigenes System und Unbekanntes führen auf keinen Hersteller', () => {
    expect(herstellerSchluesselVonSystem('')).toBeNull()
    expect(herstellerSchluesselVonSystem(undefined)).toBeNull()
    expect(herstellerSchluesselVonSystem('custom')).toBeNull()
    expect(herstellerSchluesselVonSystem('gibt-es-nicht')).toBeNull()
  })

  it('Schlüssel ignoriert Groß-/Kleinschreibung und Leerzeichen', () => {
    expect(herstellerSchluessel(' RUX ')).toBe('rux')
  })
})
