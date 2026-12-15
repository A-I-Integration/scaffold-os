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
