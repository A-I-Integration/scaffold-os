import { describe, it, expect } from 'vitest'
import { ruecklaufBaustellen } from '../lager-baustellen'
describe('ruecklaufBaustellen', () => {
  it('gruppiert je Baustelle, summiert, sortiert, ignoriert leere und fremde Zeilen', () => {
    const r = ruecklaufBaustellen([
      { project_id: 'b', project: { name: 'Zeta' }, quantity: 5 },
      { project_id: 'a', project: { name: 'Alpha' }, quantity: 3 },
      { project_id: 'a', project: { name: 'Alpha' }, quantity: 7 },
      { project_id: 'a', project: { name: 'Alpha' }, quantity: 0 },
      { project_id: null, project: null, quantity: 9 },
    ])
    expect(r).toEqual([{ id: 'a', name: 'Alpha', positionen: 2, stueck: 10 }, { id: 'b', name: 'Zeta', positionen: 1, stueck: 5 }])
  })
  it('leer → leer', () => expect(ruecklaufBaustellen([])).toEqual([]))
})
