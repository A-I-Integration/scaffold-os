import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/auth', () => ({ pruefeRolle: vi.fn(), serverErrorResponse: vi.fn() }))
import { belegName } from '../route'

describe('belegName', () => {
  it('erlaubt Mail-Dateien, PDF und Bilder', () => {
    expect(belegName('Auftrag Müller.EML')).toEqual({ name: 'Auftrag Müller.eml', endung: 'eml' })
    expect(belegName('C:\\x\\mail.msg')?.name).toBe('mail.msg')
    expect(belegName('scan.pdf')?.endung).toBe('pdf')
  })
  it('lehnt andere Endungen und Namen ohne Endung ab', () => {
    expect(belegName('programm.exe')).toBeNull()
    expect(belegName('datei')).toBeNull()
    expect(belegName('../../x.html')).toBeNull()
  })
})
