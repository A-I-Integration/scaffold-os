import { describe, it, expect } from 'vitest'
import { istPdfMedium, pruefeUnterlage } from '@/lib/media-client'

const mb = 1024 * 1024
describe('Baustellen-Unterlagen: Bilder und PDF', () => {
  it('nimmt Bilder bis 10 MB an', () => {
    expect(pruefeUnterlage({ name: 'a.jpg', type: 'image/jpeg', size: 5 * mb }, true)).toBe('')
    expect(pruefeUnterlage({ name: 'a.jpg', type: 'image/jpeg', size: 11 * mb }, true)).toBe('Datei zu groß (max. 10 MB)')
  })
  it('nimmt PDF bis 15 MB an, auch wenn der Browser keinen Typ meldet', () => {
    expect(pruefeUnterlage({ name: 'Plan.pdf', type: 'application/pdf', size: 12 * mb }, true)).toBe('')
    expect(pruefeUnterlage({ name: 'Plan.PDF', type: '', size: 1 * mb }, true)).toBe('')
    expect(pruefeUnterlage({ name: 'Plan.pdf', type: 'application/pdf', size: 16 * mb }, true)).toBe('Datei zu groß (max. 15 MB)')
  })
  it('ohne Freigabe bleiben PDF-Dateien abgelehnt (z. B. Foto zu einem Pin)', () => {
    expect(pruefeUnterlage({ name: 'Plan.pdf', type: 'application/pdf', size: 1 * mb })).toBe('Nur Bilder erlaubt')
  })
  it('lehnt andere Dateien ab', () => {
    expect(pruefeUnterlage({ name: 'a.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 1 * mb }, true)).toBe('Nur Bilder und PDF-Dateien erlaubt')
  })
  it('erkennt gespeicherte PDF-Dateien', () => {
    expect(istPdfMedium({ file_type: 'application/pdf', file_name: 'x' })).toBe(true)
    expect(istPdfMedium({ file_type: 'image/png', file_name: 'x.pdf' })).toBe(false)
  })
})
