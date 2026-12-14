import { describe, it, expect } from 'vitest'
import { planeFahrzeugAbgleich, kennzeichenSchluessel, dispoName } from '@/lib/disposition/fahrzeug-abgleich'

const q = (o: Record<string, unknown>) => ({ id: 'q', kennzeichen: 'BOR-AB 123', bezeichnung: 'LKW 18 t Mercedes Atego mit Kran', art: 'lkw', aktiv: true, kategorie: 'fahrzeug', ...o }) as never

describe('Fuhrpark-Abgleich Fahrzeugverwaltung → Disposition', () => {
  it('Kennzeichen werden unabhängig von Leerzeichen, Bindestrichen und Schreibweise verglichen', () => {
    expect(kennzeichenSchluessel('bor-ab 123')).toBe(kennzeichenSchluessel('BOR AB123'))
  })
  it('fehlende Fahrzeuge werden mit dem vollen Namen aus der Fahrzeugverwaltung angelegt', () => {
    const p = planeFahrzeugAbgleich([q({})], [])
    expect(p.neu).toEqual([{ name: 'LKW 18 t Mercedes Atego mit Kran', license_plate: 'BOR-AB 123', is_active: true }])
  })
  it('ohne Bezeichnung dient die Art als Name', () => {
    expect(dispoName(q({ bezeichnung: '' }))).toBe('LKW')
  })
  it('vorhandene Fahrzeuge bekommen den vollen Namen und den Aktiv-Status, sonst bleibt alles', () => {
    const d = [{ id: 'v1', name: 'LKW 1', license_plate: 'BOR AB123', is_active: true }]
    expect(planeFahrzeugAbgleich([q({})], d).aendern).toEqual([{ id: 'v1', felder: { name: 'LKW 18 t Mercedes Atego mit Kran' } }])
    expect(planeFahrzeugAbgleich([q({ aktiv: false })], [{ ...d[0], name: 'LKW 18 t Mercedes Atego mit Kran' }]).aendern).toEqual([{ id: 'v1', felder: { is_active: false } }])
    expect(planeFahrzeugAbgleich([q({})], [{ ...d[0], name: 'LKW 18 t Mercedes Atego mit Kran' }])).toEqual({ neu: [], aendern: [] })
  })
  it('Geräte, Material und Doppelte werden nicht als Fahrzeug angelegt; Dispo-Fahrzeuge ohne Gegenstück bleiben unberührt', () => {
    const p = planeFahrzeugAbgleich([q({ kategorie: 'geraet' }), q({ id: 'a' }), q({ id: 'b' })], [{ id: 'v9', name: 'Alt', license_plate: 'XX 1', is_active: true }])
    expect(p.neu).toHaveLength(1)
    expect(p.aendern).toEqual([])
  })
})
