import { describe, it, expect } from 'vitest'
import { sucheVermittlerUndKunden } from '../vermittler-suche'
import type { Vermittler } from '../vermittler'

const v = (id: string, name: string): Vermittler => ({ id, art: 'architekt', name, ansprechpartner: null, email: null, phone: null, street: null, zip: null, city: 'Trier', notiz: null })

describe('Suche Architekt / Kunde', () => {
  it('findet gespeicherte Architekten und Kunden, ohne Umlaut-Probleme', () => {
    const r = sucheVermittlerUndKunden([v('1', 'Architekturbüro Müller')], [{ id: 'k1', name: 'Büro Mueller & Partner' }, { id: 'k2', name: 'Schmidt GmbH' }], 'mueller')
    expect(r.vermittler).toHaveLength(0)
    const r2 = sucheVermittlerUndKunden([v('1', 'Architekturbüro Müller')], [{ id: 'k1', name: 'Büro Müller & Partner' }], 'müller')
    expect(r2.vermittler.map((x) => x.id)).toEqual(['1']); expect(r2.kunden.map((x) => x.id)).toEqual(['k1'])
  })
  it('Kunde mit gleichem Namen wie ein vorhandener Architekt wird nicht doppelt vorgeschlagen; leere Suche gibt nichts', () => {
    const r = sucheVermittlerUndKunden([v('1', 'Planbüro Weber')], [{ id: 'k1', name: 'Planbüro Weber' }], 'weber')
    expect(r.vermittler).toHaveLength(1); expect(r.kunden).toHaveLength(0)
    expect(sucheVermittlerUndKunden([v('1', 'X')], [], '  ')).toEqual({ vermittler: [], kunden: [] })
  })
})
