import { describe, it, expect } from 'vitest'
import { filtereDateien } from '../dateien-drop'

const d = (name: string, type: string) => ({ name, type })
describe('Drag and Drop: erlaubte Dateien', () => {
  const dateien = [d('a.pdf', 'application/pdf'), d('b.PNG', 'image/png'), d('c.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), d('d.jpg', '')]
  it('lässt PDF, JPG, PNG zu und lehnt andere ab (MIME oder Endung)', () => {
    const r = filtereDateien(dateien, 'application/pdf,image/jpeg,image/png,.jpg')
    expect(r.angenommen).toEqual([0, 1, 3])
    expect(r.abgelehnt).toEqual(['c.docx'])
  })
  it('Endungen und Gruppen wie beim Dateifeld', () => {
    expect(filtereDateien(dateien, '.docx,.pdf,.txt').angenommen).toEqual([0, 2])
    expect(filtereDateien(dateien, 'image/*').angenommen).toEqual([1])
  })
  it('ohne accept ist alles erlaubt', () => { expect(filtereDateien(dateien).angenommen).toEqual([0, 1, 2, 3]) })
  it('ohne mehrere zählt nur die erste erlaubte Datei, der Rest wird gemeldet', () => {
    const r = filtereDateien(dateien, 'application/pdf,image/png', false)
    expect(r.angenommen).toEqual([0]); expect(r.abgelehnt).toEqual(['c.docx', 'd.jpg', 'b.PNG'])
  })
})
