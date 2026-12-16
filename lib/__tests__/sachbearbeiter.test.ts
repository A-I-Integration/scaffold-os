import { describe, it, expect } from 'vitest'
import { ZEILE_KFM, ZEILE_PL, leseZeile, setzeZeile, anzeigeName } from '@/lib/sachbearbeiter'

describe('Sachbearbeiter-Zeilen', () => {
  it('setzt die Zeile in leeren Text', () => {
    expect(setzeZeile('', ZEILE_KFM, 'Petra Spanier')).toBe('Kfm. Sachbearbeiter: Petra Spanier')
  })
  it('ersetzt statt zu verdoppeln und lässt andere Zeilen stehen', () => {
    const t = setzeZeile('Tel. 06502/994220\nKfm. Sachbearbeiter: Alt', ZEILE_KFM, 'Neu')
    expect(t.split('\n')).toEqual(['Kfm. Sachbearbeiter: Neu', 'Tel. 06502/994220'])
  })
  it('Reihenfolge: kfm. Sachbearbeiter vor Projektleiter, egal wie gewählt', () => {
    const a = setzeZeile(setzeZeile('', ZEILE_PL, 'Max'), ZEILE_KFM, 'Petra')
    const b = setzeZeile(setzeZeile('', ZEILE_KFM, 'Petra'), ZEILE_PL, 'Max')
    expect(a).toBe('Kfm. Sachbearbeiter: Petra\nProjektleiter: Max')
    expect(b).toBe(a)
  })
  it('leer wählen entfernt nur diese Zeile', () => {
    const t = setzeZeile('Kfm. Sachbearbeiter: Petra\nProjektleiter: Max', ZEILE_PL, '')
    expect(t).toBe('Kfm. Sachbearbeiter: Petra')
    expect(setzeZeile(t, ZEILE_KFM, '')).toBe('')
  })
  it('liest die Zeile wieder aus', () => {
    expect(leseZeile('Projektleiter: Max Muster\nX', ZEILE_PL)).toBe('Max Muster')
    expect(leseZeile('nichts', ZEILE_PL)).toBe('')
  })
  it('Anzeigename: Kartei vor Profil vor E-Mail', () => {
    expect(anzeigeName({ first_name: 'Petra', last_name: 'Spanier', full_name: 'P.S.', email: 'x@y.de' })).toBe('Petra Spanier')
    expect(anzeigeName({ full_name: 'Jeanette Spanier-Stark', email: 'j@y.de' })).toBe('Jeanette Spanier-Stark')
    expect(anzeigeName({ email: 'info@y.de' })).toBe('info')
  })
})

describe('Belegvorlage mit kleiner Schreibweise und leeren Beschriftungen', () => {
  it('ersetzt „kfm. Sachbearbeiter:“ (klein, leer) statt eine zweite Zeile anzuhängen; leere Projektleiter-Zeile fällt weg', async () => {
    const { setzeZeile, leseZeile, ZEILE_KFM, ZEILE_PL } = await import('@/lib/sachbearbeiter')
    const vorlage = 'kfm. Sachbearbeiter:\nProjektleiter:'
    const a = setzeZeile(vorlage, ZEILE_KFM, 'Petra Spanier')
    expect(a).toBe('Kfm. Sachbearbeiter: Petra Spanier')
    const b = setzeZeile(a, ZEILE_PL, 'Jeanette Spanier-Stark & Sebastian Bichler')
    expect(b).toBe('Kfm. Sachbearbeiter: Petra Spanier\nProjektleiter: Jeanette Spanier-Stark & Sebastian Bichler')
    expect(leseZeile('kfm. sachbearbeiter:   Petra', ZEILE_KFM)).toBe('Petra')
  })
})

import { einzelNamen } from '../sachbearbeiter'
describe('einzelNamen', () => {
  it('trennt mehrere Namen einer Vorlagenzeile, sonst leer', () => {
    expect(einzelNamen('Jeanette Spanier-Stark & Sebastian Bichler')).toEqual(['Jeanette Spanier-Stark', 'Sebastian Bichler'])
    expect(einzelNamen('Anna Muster und Bernd Beispiel')).toEqual(['Anna Muster', 'Bernd Beispiel'])
    expect(einzelNamen('Jeanette Spanier-Stark')).toEqual([])
    expect(einzelNamen('')).toEqual([])
  })
})

import { teileMehrfachNamen } from '../sachbearbeiter'
describe('teileMehrfachNamen', () => {
  it('macht aus einem Sammelnamen einzelne Einträge, ohne Doppelte', () => {
    const r = teileMehrfachNamen([
      { id: 'a', name: 'Jeanette Spanier-Stark & Sebastian Bichler' },
      { id: 'b', name: 'Petra Spanier' },
      { id: 'c', name: 'Sebastian Bichler' },
    ])
    expect(r.map((x) => x.name).sort()).toEqual(['Jeanette Spanier-Stark', 'Petra Spanier', 'Sebastian Bichler'])
    expect(r.find((x) => x.name === 'Sebastian Bichler')?.id).toBe('c')
    expect(r.find((x) => x.name === 'Jeanette Spanier-Stark')?.id).toBe('a~0')
  })
})

import { ohneSammelzeilen } from '../sachbearbeiter'
describe('ohneSammelzeilen', () => {
  it('entfernt nur Zeilen mit mehreren Personen', () => {
    expect(ohneSammelzeilen('Kfm. Sachbearbeiter: Petra Spanier\nProjektleiter: Jeanette Spanier-Stark & Sebastian Bichler\nTel. 123')).toBe('Kfm. Sachbearbeiter: Petra Spanier\nTel. 123')
    expect(ohneSammelzeilen('Projektleiter: Jeanette Spanier-Stark')).toBe('Projektleiter: Jeanette Spanier-Stark')
    expect(ohneSammelzeilen('Projektleiter:')).toBe('Projektleiter:')
  })
})
