import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { folgeNachfuehren, naechsterKanal, LAENGEN_NULL, KANAL_REIHENFOLGE } from '../verlauf-folge'
import { verlaufNeu, verlaufSetze, verlaufZurueck } from '../verlauf'

const page = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')

describe('CAD-Verlauf: Laden beginnt neu, Bereichsänderungen sind rückgängig machbar', () => {
  it('ein neuer Stand setzt den Verlauf zurück: Rückgängig bleibt beim geladenen Stand (nicht leeres Gebäude)', () => {
    const v = verlaufSetze(verlaufNeu({ l: 0 }), { l: 5 }, 1000) // so lief es vorher: leeres Gebäude bleibt im Verlauf
    expect(verlaufZurueck(v).aktuell).toEqual({ l: 0 })
    const n = verlaufNeu({ l: 5 }) // so jetzt
    expect(verlaufZurueck(n).aktuell).toEqual({ l: 5 })
  })
  it('alle Lade-Wege nutzen ladeBuildingNeu (Projektdatei/Konto/Version, letzter Stand, Aufmaß-Übernahme, Neu)', () => {
    expect(page).toContain('const ladeBuildingNeu = useCallback((b: BuildingParams) => { setVerlauf(verlaufNeu(b)) }, [])')
    expect(page.split('ladeBuildingNeu(').length - 1).toBeGreaterThanOrEqual(4)
    expect(page).toContain('ladeBuildingNeu(a.building); setGemerkterStand(null)')
    expect(page).toContain('ladeBuildingNeu(d.building)')
    expect(page).toContain('ladeBuildingNeu(LEERES_GEBAEUDE)')
  })
  it('Kanal „bereiche“ (Aufstocken, Stück entfernen, Felder anhängen) liegt in der Reihenfolge vor den Gebäudedaten', () => {
    expect(KANAL_REIHENFOLGE).toEqual(['manuell', 'ueber', 'entfernt', 'bereiche', 'gebaeude'])
    expect(LAENGEN_NULL.bereiche).toBe(0)
    const f = folgeNachfuehren([], LAENGEN_NULL, { ...LAENGEN_NULL, gebaeude: 1 })
    const f2 = folgeNachfuehren(f, { ...LAENGEN_NULL, gebaeude: 1 }, { ...LAENGEN_NULL, gebaeude: 1, bereiche: 1 })
    expect(naechsterKanal(f2, { ...LAENGEN_NULL, gebaeude: 1, bereiche: 1 })).toBe('bereiche')
    expect(page).toContain("else if (k === 'bereiche') setBereichsVerlauf(verlaufZurueck)")
  })
  it('Band-Dialoge schließen einander; Alles zeigen holt Bauteilarten zurück; Band-Zahl wie Dock', () => {
    expect(page).toContain("zeichnerOeffnenRef.current?.(false); setGebaeudeModus(modus)")
    expect(page).toContain("setGebaeudeModus(null); zeichnerOeffnenRef.current?.()")
    expect(page).toContain('setVisibleTypes((prev) => Object.fromEntries(Object.keys(prev).map((k) => [k, true])))')
    expect(page).toContain('warnungenAnzahl={regelZahlFuerBand}')
  })
})
