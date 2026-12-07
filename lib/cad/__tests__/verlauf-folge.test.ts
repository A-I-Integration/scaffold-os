import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { folgeNachfuehren, naechsterKanal, LAENGEN_NULL, type KanalLaengen, type VerlaufKanal } from '../verlauf-folge'

const L = (x: Partial<KanalLaengen>): KanalLaengen => ({ ...LAENGEN_NULL, ...x })

describe('Reihenfolge der Schritte über mehrere Verläufe', () => {
  it('der gemeldete Fall: Gebäude geändert, dann Bauteil gelöscht – Rückgängig holt das Bauteil zurück, nicht das Gebäude', () => {
    let folge: VerlaufKanal[] = []
    let l = LAENGEN_NULL
    const schritt = (neu: KanalLaengen) => { folge = folgeNachfuehren(folge, l, neu); l = neu }
    schritt(L({ gebaeude: 1 })) // Gebäudedaten geändert
    schritt(L({ gebaeude: 1, entfernt: 1 })) // Bauteil gelöscht
    expect(naechsterKanal(folge, l)).toBe('entfernt')
    schritt(L({ gebaeude: 1, entfernt: 0 })) // Rückgängig ausgeführt
    expect(naechsterKanal(folge, l)).toBe('gebaeude')
    schritt(L({ gebaeude: 0 }))
    expect(naechsterKanal(folge, l)).toBeNull()
  })

  it('gemischte Folge wird in umgekehrter Reihenfolge zurückgenommen', () => {
    let folge: VerlaufKanal[] = []
    let l = LAENGEN_NULL
    const schritt = (neu: KanalLaengen) => { folge = folgeNachfuehren(folge, l, neu); l = neu }
    schritt(L({ manuell: 1 }))
    schritt(L({ manuell: 1, ueber: 1 }))
    schritt(L({ manuell: 2, ueber: 1 }))
    schritt(L({ manuell: 2, ueber: 1, entfernt: 1 }))
    const reihen: (VerlaufKanal | null)[] = []
    for (let i = 0; i < 5; i++) {
      const k = naechsterKanal(folge, l)
      reihen.push(k)
      if (k) schritt({ ...l, [k]: l[k] - 1 })
    }
    expect(reihen).toEqual(['entfernt', 'manuell', 'ueber', 'manuell', null])
  })

  it('neuer Stand leert einen Verlauf: seine Einträge fallen aus der Folge', () => {
    const folge = folgeNachfuehren(['manuell', 'entfernt', 'manuell', 'gebaeude'], L({ manuell: 2, entfernt: 1, gebaeude: 1 }), L({ entfernt: 1, gebaeude: 1 }))
    expect(folge).toEqual(['entfernt', 'gebaeude'])
  })

  it('ohne passende Folge gilt die feste Ersatzreihenfolge', () => {
    expect(naechsterKanal([], L({ gebaeude: 2, ueber: 1 }))).toBe('ueber')
    expect(naechsterKanal(['manuell'], L({ gebaeude: 1 }))).toBe('gebaeude')
    expect(naechsterKanal([], L({ gebaeude: 1, manuell: 1 }), ['gebaeude', 'ueber', 'entfernt', 'manuell'])).toBe('gebaeude')
  })

  it('CAD-Seite: entfernte Bauteile haben einen eigenen Verlauf und Rückgängig richtet sich nach der Folge', () => {
    const t = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')
    expect(t).toContain('verlaufNeu<string[][]>([])')
    expect(t).toContain("naechsterKanal(folgeRef.current.zurueck")
    expect(t).toContain("naechsterKanal(folgeRef.current.vor")
    expect(t).not.toContain('const [removedGroups, setRemovedGroups] = useState<string[][]>([])')
  })
})
