import { describe, expect, it } from 'vitest'
import { geplanteFreigabe, lagerDringlichkeit, lagerHinweis, leseLagerFreigabe, sortiereLagerEintraege, tageBis } from '../ladeliste-lager'
import { filtereAutosaveData } from '../aufmass-autosave-regeln'

const T = '2026-12-12T10:00:00.000Z'
const f = (aufbauAm: string | null) => ({ anLagerAm: T, aufbauAm })
describe('Ladeliste ans Lager', () => {
  it('liest nur gültige Einträge', () => {
    expect(leseLagerFreigabe(null)).toBeNull()
    expect(leseLagerFreigabe({ anLagerAm: 'x' })).toBeNull()
    expect(leseLagerFreigabe({ anLagerAm: T, aufbauAm: '2026-02-30' })).toEqual({ anLagerAm: T, aufbauAm: null })
    expect(leseLagerFreigabe({ anLagerAm: T, aufbauAm: '2026-12-15' })).toEqual(f('2026-12-15'))
  })
  it('rechnet die Tage bis zum Aufbau und die Dringlichkeit mit zwei Tagen Vorlauf', () => {
    expect(tageBis('2026-12-15', '2026-12-12')).toBe(3)
    expect(lagerDringlichkeit(f('2026-12-15'), '2026-12-12')).toBe('spaeter')
    expect(lagerDringlichkeit(f('2026-12-14'), '2026-12-12')).toBe('faellig')
    expect(lagerDringlichkeit(f('2026-12-12'), '2026-12-12')).toBe('faellig')
    expect(lagerDringlichkeit(f('2026-12-11'), '2026-12-12')).toBe('ueberfaellig')
    expect(lagerDringlichkeit(f(null), '2026-12-12')).toBe('ohneTermin')
    expect(lagerDringlichkeit(f('2026-12-16'), '2026-12-12', 5)).toBe('faellig')
  })
  it('Hinweistexte', () => {
    expect(lagerHinweis(f('2026-12-13'), '2026-12-12')).toBe('Aufbau 13.12.2026 (morgen) – jetzt verladen')
    expect(lagerHinweis(f('2026-12-20'), '2026-12-12')).toBe('Aufbau 20.12.2026 (in 8 Tagen)')
    expect(lagerHinweis(f('2026-12-10'), '2026-12-12')).toBe('Aufbau 10.12.2026 (vor 2 Tagen)')
    expect(lagerHinweis(f(null), '2026-12-12')).toBe('Aufbautermin offen')
  })
  it('sortiert: überfällig, fällig, später, ohne Termin', () => {
    const l = [{ id: 'a', name: 'A', freigabe: f(null) }, { id: 'b', name: 'B', freigabe: f('2026-12-30') }, { id: 'c', name: 'C', freigabe: f('2026-12-13') }, { id: 'd', name: 'D', freigabe: f('2026-12-01') }]
    expect(sortiereLagerEintraege(l, '2026-12-12').map((x) => x.id)).toEqual(['d', 'c', 'b', 'a'])
  })
  it('geplanteFreigabe prüft das Datum; der Autosave-Filter lässt nur Gültiges und null durch', () => {
    expect('fehler' in geplanteFreigabe('morgen', T)).toBe(true)
    expect(geplanteFreigabe('', T)).toEqual({ anLagerAm: T, aufbauAm: null })
    expect(filtereAutosaveData({ ladelisteLager: f('2026-12-15') }).ladelisteLager).toEqual(f('2026-12-15'))
    expect(filtereAutosaveData({ ladelisteLager: null }).ladelisteLager).toBeNull()
    expect('ladelisteLager' in filtereAutosaveData({ ladelisteLager: { x: 1 } })).toBe(false)
  })
})
